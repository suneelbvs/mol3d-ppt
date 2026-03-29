@echo off
REM
REM Mol3D Viewer — Windows Build Script
REM Builds the installer .exe (or .zip fallback).
REM
REM Prerequisites (one-time setup):
REM   1. Install Miniconda: https://docs.conda.io/en/latest/miniconda.html
REM   2. conda create -n mol3d python=3.11 -y
REM      conda activate mol3d
REM      pip install fastapi uvicorn[standard] cryptography starlette pyinstaller
REM   3. Install Node.js LTS: https://nodejs.org
REM   4. (Optional) Install Inno Setup 6: https://jrsoftware.org/isdl.php
REM
REM Usage: Run from project root:  packaging\windows\build.bat
REM

setlocal EnableDelayedExpansion

set "SCRIPT_DIR=%~dp0"
set "PROJECT_DIR=%SCRIPT_DIR%..\.."
set "RELEASE_DIR=%PROJECT_DIR%\release\windows"

echo ============================================
echo   Mol3D Viewer — Windows Build
echo ============================================
echo.

REM ── Step 1: Frontend build ──────────────────────────────────

echo ── Step 1/4: Building frontend (webpack)...
cd /d "%PROJECT_DIR%"
call npm run build
if errorlevel 1 (
    echo ERROR: Frontend build failed.
    exit /b 1
)
echo    OK: Frontend built
echo.

REM ── Step 2: Python server bundling ──────────────────────────

echo ── Step 2/4: Bundling Python server (PyInstaller)...
cd /d "%SCRIPT_DIR%"

REM Try conda environment, fall back to system Python
where conda >nul 2>&1
if %errorlevel%==0 (
    conda run -n mol3d pyinstaller mol3d_windows.spec --clean -y --distpath "%RELEASE_DIR%\pyinstaller_dist" --workpath "%RELEASE_DIR%\pyinstaller_build"
) else (
    pyinstaller mol3d_windows.spec --clean -y --distpath "%RELEASE_DIR%\pyinstaller_dist" --workpath "%RELEASE_DIR%\pyinstaller_build"
)

if errorlevel 1 (
    echo ERROR: PyInstaller bundling failed.
    exit /b 1
)
echo    OK: Server bundled
echo.

REM ── Step 3: Assemble installer folder ───────────────────────

echo ── Step 3/4: Assembling installer folder...

set "SETUP_DIR=%RELEASE_DIR%\Mol3DSetup"
if exist "%SETUP_DIR%" rmdir /s /q "%SETUP_DIR%"
mkdir "%SETUP_DIR%"

REM Copy server bundle
xcopy /s /e /i /q "%RELEASE_DIR%\pyinstaller_dist\mol3d-server" "%SETUP_DIR%\mol3d-server"

REM Copy manifest
copy "%PROJECT_DIR%\manifest.xml" "%SETUP_DIR%\manifest.xml"

REM Copy installer batch
copy "%SCRIPT_DIR%\install.bat" "%SETUP_DIR%\Install Mol3D Viewer.bat"

echo    OK: Installer folder assembled
echo.

REM ── Step 4: Create .exe installer (Inno Setup) or .zip ─────

echo ── Step 4/4: Creating installer...

set "ISCC="
if exist "C:\Program Files (x86)\Inno Setup 6\ISCC.exe" (
    set "ISCC=C:\Program Files (x86)\Inno Setup 6\ISCC.exe"
)
if exist "C:\Program Files\Inno Setup 6\ISCC.exe" (
    set "ISCC=C:\Program Files\Inno Setup 6\ISCC.exe"
)

if defined ISCC (
    echo    Using Inno Setup...
    "%ISCC%" "%SCRIPT_DIR%\mol3d_setup.iss" /DSourceDir="%SETUP_DIR%" /DOutputDir="%RELEASE_DIR%"
    echo    OK: Created Mol3DSetup.exe
) else (
    echo    Inno Setup not found. Creating .zip instead...
    powershell -Command "Compress-Archive -Path '%SETUP_DIR%\*' -DestinationPath '%RELEASE_DIR%\Mol3DSetup.zip' -Force"
    echo    OK: Created Mol3DSetup.zip
    echo    NOTE: Install Inno Setup 6 for .exe installer.
)

echo.
echo ============================================
echo   BUILD COMPLETE
echo ============================================
echo   Output: %RELEASE_DIR%
echo ============================================

endlocal
