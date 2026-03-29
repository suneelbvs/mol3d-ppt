#!/bin/bash
#
# Mol3D Viewer — macOS Build Script
# Builds the complete .app bundle and DMG installer.
#
# Prerequisites (one-time setup):
#   pip install fastapi uvicorn[standard] cryptography starlette pyinstaller
#   npm install
#
# Usage: cd packaging && bash build.sh
#

set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
RELEASE_DIR="$PROJECT_DIR/release"
APP_NAME="Mol3D Viewer"
APP_BUNDLE="$APP_NAME.app"
INSTALLER_NAME="Mol3DInstaller"

echo "============================================"
echo "  Mol3D Viewer — macOS Build"
echo "============================================"
echo ""
echo "Project: $PROJECT_DIR"
echo ""

# ── Step 1: Frontend build ────────────────────────────────────

echo "── Step 1/4: Building frontend (webpack)..."
cd "$PROJECT_DIR"
npm run build
echo "   ✓ Frontend built → dist/"
echo ""

# ── Step 2: Python server bundling (PyInstaller) ─────────────

echo "── Step 2/4: Bundling Python server (PyInstaller)..."
cd "$SCRIPT_DIR"

# Try conda environment first, then fall back to system Python
if command -v conda &>/dev/null && conda env list | grep -q "mol3d"; then
    PYTHON_CMD="conda run -n mol3d"
elif command -v conda &>/dev/null && conda env list | grep -q "cadd"; then
    PYTHON_CMD="conda run -n cadd"
else
    PYTHON_CMD=""
fi

$PYTHON_CMD pyinstaller mol3d.spec \
    --clean -y \
    --distpath "$RELEASE_DIR/pyinstaller_dist" \
    --workpath "$RELEASE_DIR/pyinstaller_build"

echo "   ✓ Server bundled → release/pyinstaller_dist/mol3d-server/"
echo ""

# ── Step 3: Assemble macOS .app bundle ────────────────────────

echo "── Step 3/4: Assembling macOS .app bundle..."

# Clean previous build
rm -rf "$RELEASE_DIR/$APP_BUNDLE"
rm -rf "$RELEASE_DIR/$INSTALLER_NAME"

# Create .app structure
mkdir -p "$RELEASE_DIR/$APP_BUNDLE/Contents/MacOS"
mkdir -p "$RELEASE_DIR/$APP_BUNDLE/Contents/Resources"

# Copy launcher script as executable
cp "$SCRIPT_DIR/launcher.sh" "$RELEASE_DIR/$APP_BUNDLE/Contents/MacOS/Mol3D Viewer"
chmod +x "$RELEASE_DIR/$APP_BUNDLE/Contents/MacOS/Mol3D Viewer"

# Copy Info.plist
cp "$SCRIPT_DIR/Info.plist" "$RELEASE_DIR/$APP_BUNDLE/Contents/Info.plist"

# Copy PyInstaller bundle into Resources
cp -R "$RELEASE_DIR/pyinstaller_dist/mol3d-server" "$RELEASE_DIR/$APP_BUNDLE/Contents/Resources/mol3d-server"

# Copy manifests into Resources
cp "$PROJECT_DIR/manifest.xml" "$RELEASE_DIR/$APP_BUNDLE/Contents/Resources/manifest.xml"
cp "$PROJECT_DIR/manifest-content.xml" "$RELEASE_DIR/$APP_BUNDLE/Contents/Resources/manifest-content.xml"

# Copy app icon if available
if [ -f "$PROJECT_DIR/assets/AppIcon.icns" ]; then
    cp "$PROJECT_DIR/assets/AppIcon.icns" "$RELEASE_DIR/$APP_BUNDLE/Contents/Resources/AppIcon.icns"
fi

echo "   ✓ App bundle created → release/$APP_BUNDLE"
echo ""

# ── Step 4: Create DMG installer ──────────────────────────────

echo "── Step 4/4: Creating DMG installer..."

# Staging folder for DMG contents
mkdir -p "$RELEASE_DIR/$INSTALLER_NAME"
cp -R "$RELEASE_DIR/$APP_BUNDLE" "$RELEASE_DIR/$INSTALLER_NAME/"
cp "$SCRIPT_DIR/install.sh" "$RELEASE_DIR/$INSTALLER_NAME/install.sh"
chmod +x "$RELEASE_DIR/$INSTALLER_NAME/install.sh"

# Create double-clickable .command wrapper
cat > "$RELEASE_DIR/$INSTALLER_NAME/Install Mol3D Viewer.command" << 'CMDEOF'
#!/bin/bash
cd "$(dirname "$0")"
bash install.sh
CMDEOF
chmod +x "$RELEASE_DIR/$INSTALLER_NAME/Install Mol3D Viewer.command"

# Build DMG
rm -f "$RELEASE_DIR/$INSTALLER_NAME.dmg"
hdiutil create \
    -volname "$INSTALLER_NAME" \
    -srcfolder "$RELEASE_DIR/$INSTALLER_NAME" \
    -ov \
    -format UDZO \
    "$RELEASE_DIR/$INSTALLER_NAME.dmg"

echo "   ✓ DMG created → release/$INSTALLER_NAME.dmg"
echo ""

# ── Done ──────────────────────────────────────────────────────

DMG_SIZE=$(du -sh "$RELEASE_DIR/$INSTALLER_NAME.dmg" | cut -f1)
echo "============================================"
echo "  BUILD COMPLETE"
echo "============================================"
echo "  App:  release/$APP_BUNDLE"
echo "  DMG:  release/$INSTALLER_NAME.dmg ($DMG_SIZE)"
echo ""
echo "  To install: Open the DMG and double-click"
echo "  'Install Mol3D Viewer.command'"
echo "============================================"
