@echo off
REM
REM Mol3D Viewer — Windows Installer
REM Installs the server and registers the PowerPoint add-in.
REM No admin required (installs to %LOCALAPPDATA%).
REM

setlocal EnableDelayedExpansion

set "SCRIPT_DIR=%~dp0"
set "APP_NAME=Mol3D Viewer"
set "INSTALL_DIR=%LOCALAPPDATA%\Mol3D"
set "PORT=3000"

echo.
echo ============================================
echo   Mol3D Viewer — Installer
echo   3D Protein/Ligand Visualization
echo   for Microsoft PowerPoint
echo ============================================
echo.

REM ── 1. Copy server files ────────────────────────────────────

echo Installing %APP_NAME%...

if not exist "%INSTALL_DIR%" mkdir "%INSTALL_DIR%"
if not exist "%INSTALL_DIR%\logs" mkdir "%INSTALL_DIR%\logs"

REM Copy server bundle
if exist "%INSTALL_DIR%\mol3d-server" rmdir /s /q "%INSTALL_DIR%\mol3d-server"
xcopy /s /e /i /q "%SCRIPT_DIR%mol3d-server" "%INSTALL_DIR%\mol3d-server"

REM Copy manifest
copy /y "%SCRIPT_DIR%manifest.xml" "%INSTALL_DIR%\manifest.xml" >nul

echo    OK: Files installed to %INSTALL_DIR%

REM ── 2. Register PowerPoint add-in ──────────────────────────

echo Registering PowerPoint add-in...

REM Office 16.0 WEF directory (Microsoft 365 / Office 2016+)
set "WEF_DIR=%LOCALAPPDATA%\Microsoft\Office\16.0\Wef"
if not exist "%WEF_DIR%" mkdir "%WEF_DIR%"
copy /y "%INSTALL_DIR%\manifest.xml" "%WEF_DIR%\Mol3D.xml" >nul
echo    OK: Registered in Office 16.0 WEF

REM Also try XLSTART equivalent for PowerPoint
set "WEF_DIR2=%APPDATA%\Microsoft\PowerPoint\XLSTART"
if not exist "%WEF_DIR2%" mkdir "%WEF_DIR2%"
copy /y "%INSTALL_DIR%\manifest.xml" "%WEF_DIR2%\Mol3D.xml" >nul 2>nul

echo    OK: Add-in registered

REM ── 3. Add to Windows startup (auto-start server) ──────────

echo Configuring auto-start...
reg add "HKCU\Software\Microsoft\Windows\CurrentVersion\Run" ^
    /v "Mol3DServer" ^
    /t REG_SZ ^
    /d "\"%INSTALL_DIR%\mol3d-server\mol3d-server.exe\"" ^
    /f >nul 2>nul
echo    OK: Server will start automatically on login

REM ── 4. Start server and open PowerPoint ─────────────────────

echo Starting server...

REM Kill any existing server instance
taskkill /f /im mol3d-server.exe >nul 2>nul

REM Start server in background
start "" /B "%INSTALL_DIR%\mol3d-server\mol3d-server.exe" > "%INSTALL_DIR%\logs\server.log" 2>&1

REM Wait for server (max 20 seconds)
echo Waiting for server...
set /a tries=0
:wait_loop
set /a tries+=1
if !tries! gtr 40 goto server_timeout
timeout /t 1 /nobreak >nul
curl -sk "https://localhost:%PORT%/health" >nul 2>nul
if errorlevel 1 goto wait_loop
echo    OK: Server running on port %PORT%
goto server_ready

:server_timeout
echo    WARNING: Server may not be ready yet. Continuing...

:server_ready

echo Opening PowerPoint...
start "" powerpnt.exe

echo.
echo ============================================
echo   INSTALLATION COMPLETE
echo ============================================
echo.
echo   The Mol3D Viewer panel is available in
echo   PowerPoint under Home tab ^> Mol3D Viewer.
echo.
echo   Server logs: %INSTALL_DIR%\logs\server.log
echo.

pause
endlocal
