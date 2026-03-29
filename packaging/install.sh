#!/bin/bash
#
# Mol3D Viewer — macOS Installer
# No admin password required. Installs to ~/Applications/.
#
# Usage: Double-click "Install Mol3D Viewer.command" in the DMG
#

set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
APP_NAME="Mol3D Viewer"
APP_BUNDLE="$APP_NAME.app"
INSTALL_DIR="$HOME/Applications"

echo ""
echo "============================================"
echo "  Mol3D Viewer — Installer"
echo "  3D Protein/Ligand Visualization"
echo "  for Microsoft PowerPoint"
echo "============================================"
echo ""

# ── 1. Copy app to ~/Applications ────────────────────────────

echo "Installing $APP_NAME..."
mkdir -p "$INSTALL_DIR"

# Remove old version if exists
if [ -d "$INSTALL_DIR/$APP_BUNDLE" ]; then
    echo "  Removing previous version..."
    rm -rf "$INSTALL_DIR/$APP_BUNDLE"
fi

cp -R "$SCRIPT_DIR/$APP_BUNDLE" "$INSTALL_DIR/$APP_BUNDLE"
echo "  ✓ Copied to $INSTALL_DIR/$APP_BUNDLE"

# ── 2. Make launcher executable & remove quarantine ───────────

chmod +x "$INSTALL_DIR/$APP_BUNDLE/Contents/MacOS/$APP_NAME"
chmod +x "$INSTALL_DIR/$APP_BUNDLE/Contents/Resources/mol3d-server/mol3d-server"

# Remove macOS Gatekeeper quarantine flag (allows unsigned app to run)
xattr -rd com.apple.quarantine "$INSTALL_DIR/$APP_BUNDLE" 2>/dev/null || true
echo "  ✓ Set permissions"

# ── 3. Register PowerPoint add-in ────────────────────────────

MANIFEST_SRC="$INSTALL_DIR/$APP_BUNDLE/Contents/Resources/manifest.xml"
MANIFEST_CONTENT_SRC="$INSTALL_DIR/$APP_BUNDLE/Contents/Resources/manifest-content.xml"
REGISTERED=false

# PowerPoint (Mac App Store version)
MAS_DIR="$HOME/Library/Containers/com.microsoft.Powerpoint"
if [ -d "$MAS_DIR" ]; then
    MAS_WEF="$MAS_DIR/Data/Documents/wef"
    mkdir -p "$MAS_WEF"
    cp "$MANIFEST_SRC" "$MAS_WEF/Mol3D.xml"
    cp "$MANIFEST_CONTENT_SRC" "$MAS_WEF/Mol3DContent.xml"
    echo "  ✓ Registered add-ins for PowerPoint (Mac App Store)"
    REGISTERED=true
fi

# PowerPoint (standalone / Microsoft 365 version)
STANDALONE_DIR="$HOME/Library/Group Containers/UBF8T346G9.Office"
if [ -d "$STANDALONE_DIR" ]; then
    STANDALONE_WEF="$STANDALONE_DIR/User Content/Add-Ins"
    mkdir -p "$STANDALONE_WEF"
    cp "$MANIFEST_SRC" "$STANDALONE_WEF/Mol3D.xml"
    cp "$MANIFEST_CONTENT_SRC" "$STANDALONE_WEF/Mol3DContent.xml"
    echo "  ✓ Registered add-ins for PowerPoint (Microsoft 365)"
    REGISTERED=true
fi

if [ "$REGISTERED" = false ]; then
    echo ""
    echo "  ⚠ PowerPoint not detected. The add-in will be"
    echo "    registered automatically when you first launch"
    echo "    Mol3D Viewer after installing PowerPoint."
fi

# ── 4. Done ───────────────────────────────────────────────────

echo ""
echo "============================================"
echo "  INSTALLATION COMPLETE"
echo "============================================"
echo ""
echo "  To use: Launch '$APP_NAME' from"
echo "  ~/Applications (or Spotlight)."
echo ""
echo "  It will start the server and open"
echo "  PowerPoint with the Mol3D panel."
echo ""

# Prompt to launch
read -p "  Launch $APP_NAME now? [Y/n] " response
response=${response:-Y}
if [[ "$response" =~ ^[Yy]$ ]]; then
    echo ""
    echo "  Launching..."
    open "$INSTALL_DIR/$APP_BUNDLE"
fi

echo ""
