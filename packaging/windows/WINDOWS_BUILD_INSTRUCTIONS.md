# Mol3D Viewer — Windows Build Instructions

## Prerequisites (one-time setup)

### 1. Install Miniconda (64-bit)
Download from: https://docs.conda.io/en/latest/miniconda.html

### 2. Create Python environment
Open Anaconda Prompt:
```
conda create -n mol3d python=3.11 -y
conda activate mol3d
pip install fastapi uvicorn[standard] cryptography starlette python-multipart pyinstaller
```

### 3. Install Node.js (LTS)
Download from: https://nodejs.org

### 4. Install project dependencies
```
cd path\to\ppt_plugin
npm install
```

### 5. (Optional) Install Inno Setup 6
Download from: https://jrsoftware.org/isdl.php
- Creates a professional .exe installer
- Without it, the build script creates a .zip instead

## Building

From the project root directory:
```
packaging\windows\build.bat
```

This will:
1. Build the frontend with webpack
2. Bundle the Python server with PyInstaller
3. Assemble the installer folder
4. Create `Mol3DSetup.exe` (or `.zip` if Inno Setup not installed)

## Output
```
release\windows\
├── Mol3DSetup.exe          # Installer (if Inno Setup available)
├── Mol3DSetup.zip          # Fallback (if no Inno Setup)
├── Mol3DSetup\             # Raw installer contents
├── pyinstaller_dist\       # PyInstaller output
└── pyinstaller_build\      # PyInstaller temp files
```

## Testing without building
You can test the server directly:
```
conda activate mol3d
cd server
python server_main.py
```
Then sideload `manifest.xml` in PowerPoint.
