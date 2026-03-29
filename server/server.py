"""
Mol3D Viewer — Lightweight static file server.

Serves the webpack dist/ output for the PowerPoint add-in.
No backend API needed — 3Dmol.js runs entirely in the browser.

Uses a persistent self-signed HTTPS certificate stored in ~/.mol3d/
and adds it to the macOS/Windows trust store on first run.
"""

import os
import sys
import subprocess
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request


app = FastAPI(title="Mol3D Viewer Server", version="1.0.0")

# CORS: allow all origins (PowerPoint WebView requests)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class NoCacheMiddleware(BaseHTTPMiddleware):
    """Prevent Office WebView from caching JS/HTML/CSS aggressively."""

    async def dispatch(self, request: Request, call_next):
        response = await call_next(request)
        if request.url.path.endswith((".js", ".html", ".json", ".css")):
            response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
            response.headers["Pragma"] = "no-cache"
        return response


app.add_middleware(NoCacheMiddleware)


@app.get("/health")
def health_check():
    return {"status": "ok", "app": "Mol3D Viewer"}


def get_dist_path():
    """Resolve the dist/ directory, handling PyInstaller bundles."""
    if getattr(sys, "frozen", False):
        # Running as PyInstaller bundle
        base = sys._MEIPASS
    else:
        # Running from source
        base = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    return os.path.join(base, "dist")


# Mount dist/ as static files at root — must come AFTER API routes
dist_path = get_dist_path()
if os.path.isdir(dist_path):
    app.mount("/", StaticFiles(directory=dist_path, html=True), name="static")
else:
    print(f"WARNING: dist/ directory not found at {dist_path}")


def get_cert_dir():
    """Return persistent cert directory at ~/.mol3d/certs/"""
    cert_dir = os.path.join(os.path.expanduser("~"), ".mol3d", "certs")
    os.makedirs(cert_dir, exist_ok=True)
    return cert_dir


def generate_self_signed_cert():
    """
    Generate a persistent self-signed SSL certificate using the openssl CLI.
    Stores certs in ~/.mol3d/certs/ and reuses them across launches.
    On first generation, adds the cert to macOS Keychain as trusted.
    Returns (cert_path, key_path) or (None, None) on failure.
    """
    cert_dir = get_cert_dir()
    cert_path = os.path.join(cert_dir, "localhost.crt")
    key_path = os.path.join(cert_dir, "localhost.key")

    # Reuse existing cert if it exists
    if os.path.exists(cert_path) and os.path.exists(key_path):
        print(f"Using existing SSL certificate from {cert_dir}")
        return cert_path, key_path

    # Generate new cert
    try:
        print("Generating self-signed SSL certificate for localhost...")
        subprocess.run(
            [
                "openssl", "req", "-x509", "-newkey", "rsa:2048",
                "-keyout", key_path,
                "-out", cert_path,
                "-days", "3650",
                "-nodes",
                "-subj", "/CN=localhost",
                "-addext", "subjectAltName=DNS:localhost,IP:127.0.0.1",
            ],
            check=True,
            capture_output=True,
            timeout=10,
        )

        if not (os.path.exists(cert_path) and os.path.exists(key_path)):
            return None, None

        # Trust the certificate in macOS Keychain
        trust_certificate_macos(cert_path)

        return cert_path, key_path

    except (subprocess.CalledProcessError, FileNotFoundError, subprocess.TimeoutExpired) as e:
        print(f"SSL cert generation failed: {e}")
        return None, None


def trust_certificate_macos(cert_path):
    """Add the self-signed certificate to the macOS login Keychain as trusted."""
    import platform
    if platform.system() != "Darwin":
        return

    try:
        print("Adding certificate to macOS Keychain (you may be prompted for your password)...")
        subprocess.run(
            [
                "security", "add-trusted-cert",
                "-r", "trustRoot",
                "-k", os.path.expanduser("~/Library/Keychains/login.keychain-db"),
                cert_path,
            ],
            check=True,
            capture_output=True,
            timeout=30,
        )
        print("Certificate trusted in Keychain.")
    except subprocess.CalledProcessError:
        # If login.keychain-db doesn't work, try without specifying keychain
        try:
            subprocess.run(
                [
                    "security", "add-trusted-cert",
                    "-r", "trustRoot",
                    cert_path,
                ],
                check=True,
                capture_output=True,
                timeout=30,
            )
            print("Certificate trusted in Keychain.")
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as e:
            print(f"Could not auto-trust certificate: {e}")
            print("You may need to manually trust it in Keychain Access.")
    except (FileNotFoundError, subprocess.TimeoutExpired) as e:
        print(f"Could not auto-trust certificate: {e}")
