# -*- mode: python ; coding: utf-8 -*-
#
# Mol3D Viewer — PyInstaller spec (Windows)
# Bundles the HTTPS static file server as a standalone .exe.
#

import os
import sys

block_cipher = None
project_dir = os.path.abspath(os.path.join(SPECPATH, "..", ".."))

a = Analysis(
    [os.path.join(project_dir, "server", "server_main.py")],
    pathex=[os.path.join(project_dir, "server")],
    binaries=[],
    datas=[
        # Include webpack build output
        (os.path.join(project_dir, "dist"), "dist"),
        # Include assets (icons)
        (os.path.join(project_dir, "assets"), "assets"),
    ],
    hiddenimports=[
        # FastAPI + Starlette
        "fastapi",
        "fastapi.applications",
        "fastapi.routing",
        "fastapi.middleware",
        "fastapi.middleware.cors",
        "starlette",
        "starlette.applications",
        "starlette.routing",
        "starlette.middleware",
        "starlette.middleware.base",
        "starlette.middleware.cors",
        "starlette.staticfiles",
        "starlette.responses",
        "starlette.requests",
        # Uvicorn
        "uvicorn",
        "uvicorn.config",
        "uvicorn.main",
        "uvicorn.logging",
        "uvicorn.loops",
        "uvicorn.loops.auto",
        "uvicorn.loops.asyncio",
        "uvicorn.protocols",
        "uvicorn.protocols.http",
        "uvicorn.protocols.http.auto",
        "uvicorn.protocols.http.h11_impl",
        "uvicorn.protocols.http.httptools_impl",
        "uvicorn.protocols.websockets",
        "uvicorn.protocols.websockets.auto",
        "uvicorn.lifespan",
        "uvicorn.lifespan.on",
        "uvicorn.lifespan.off",
        # HTTP
        "h11",
        "httptools",
        # Async
        "anyio",
        "anyio._backends",
        "anyio._backends._asyncio",
        "sniffio",
        # Standard library
        "ipaddress",
        "ssl",
        "tempfile",
        "email.mime.multipart",
        "email.mime.text",
    ],
    hookspath=[os.path.join(SPECPATH, "..", "hooks")],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[
        "tkinter",
        "matplotlib",
        "IPython",
        "jupyter",
        "notebook",
        "scipy",
        "numpy",
        "pandas",
        "PIL",
    ],
    win_no_prefer_redirects=False,
    win_private_assemblies=False,
    cipher=block_cipher,
    noarchive=False,
)

pyz = PYZ(a.pure, a.zipped_data, cipher=block_cipher)

# Check for icon file
icon_path = os.path.join(project_dir, "assets", "AppIcon.ico")
icon_arg = icon_path if os.path.exists(icon_path) else None

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name="mol3d-server",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=True,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    icon=icon_arg,
)

coll = COLLECT(
    exe,
    a.binaries,
    a.zipfiles,
    a.datas,
    strip=False,
    upx=False,
    upx_exclude=[],
    name="mol3d-server",
)
