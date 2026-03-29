#!/bin/bash
#
# Mol3D Viewer — macOS App Launcher
# Starts the local HTTPS server and registers the PowerPoint add-in.
#
# This script becomes: Mol3D Viewer.app/Contents/MacOS/Mol3D Viewer
#

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
RESOURCES_DIR="$SCRIPT_DIR/../Resources"
SERVER_BIN="$RESOURCES_DIR/mol3d-server/mol3d-server"
MANIFEST_SRC="$RESOURCES_DIR/manifest.xml"
MANIFEST_CONTENT_SRC="$RESOURCES_DIR/manifest-content.xml"
LOG_DIR="$HOME/.mol3d"
LOG_FILE="$LOG_DIR/server.log"
PORT=3000

# Create log directory
mkdir -p "$LOG_DIR"

# ── 1. Start server if not already running ────────────────────

if ! lsof -ti:$PORT >/dev/null 2>&1; then
    echo "[Mol3D] Starting server on port $PORT..." >> "$LOG_FILE"
    nohup "$SERVER_BIN" >> "$LOG_FILE" 2>&1 &
    disown
fi

# ── 2. Wait for server to be ready (max 20 seconds) ──────────

echo "[Mol3D] Waiting for server..." >> "$LOG_FILE"
for i in $(seq 1 40); do
    if curl -sk "https://localhost:$PORT/health" >/dev/null 2>&1; then
        echo "[Mol3D] Server ready after $((i/2))s" >> "$LOG_FILE"
        break
    fi
    sleep 0.5
done

# Verify server is actually responding
if ! curl -sk "https://localhost:$PORT/health" >/dev/null 2>&1; then
    echo "[Mol3D] WARNING: Server may not be ready, proceeding anyway..." >> "$LOG_FILE"
fi

# ── 3. Register PowerPoint add-in manifest ────────────────────

# PowerPoint (Mac App Store version)
MAS_WEF="$HOME/Library/Containers/com.microsoft.Powerpoint/Data/Documents/wef"
if [ -d "$HOME/Library/Containers/com.microsoft.Powerpoint" ]; then
    mkdir -p "$MAS_WEF"
    cp "$MANIFEST_SRC" "$MAS_WEF/Mol3D.xml"
    cp "$MANIFEST_CONTENT_SRC" "$MAS_WEF/Mol3DContent.xml"
    echo "[Mol3D] Registered manifests → MAS PowerPoint WEF" >> "$LOG_FILE"
fi

# PowerPoint (standalone / Microsoft 365 version)
STANDALONE_WEF="$HOME/Library/Group Containers/UBF8T346G9.Office/User Content/Add-Ins"
if [ -d "$HOME/Library/Group Containers/UBF8T346G9.Office" ]; then
    mkdir -p "$STANDALONE_WEF"
    cp "$MANIFEST_SRC" "$STANDALONE_WEF/Mol3D.xml"
    cp "$MANIFEST_CONTENT_SRC" "$STANDALONE_WEF/Mol3DContent.xml"
    echo "[Mol3D] Registered manifests → Standalone PowerPoint WEF" >> "$LOG_FILE"
fi

# ── 4. Open PowerPoint ───────────────────────────────────────

echo "[Mol3D] Opening PowerPoint..." >> "$LOG_FILE"
open -a "Microsoft PowerPoint"
