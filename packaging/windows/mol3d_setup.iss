; Mol3D Viewer — Inno Setup Configuration
; Creates a professional Windows installer .exe

[Setup]
AppId={{B2C3D4E5-F6A7-8901-BCDE-FA2345678901}
AppName=Mol3D Viewer
AppVersion=1.0.0
AppPublisher=Mol3D
AppPublisherURL=https://localhost:3000
DefaultDirName={localappdata}\Mol3D
DefaultGroupName=Mol3D Viewer
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputBaseFilename=Mol3DSetup
Compression=lzma2/ultra
SolidCompression=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallMode=x64compatible
SetupIconFile=..\..\assets\AppIcon.ico
WizardStyle=modern
DisableWelcomePage=no
LicenseFile=
InfoBeforeFile=

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "autostart"; Description: "Start Mol3D server automatically with Windows"; GroupDescription: "Additional options:"; Flags: checkedonce

[Files]
; Server bundle (recursive)
Source: "{#SourceDir}\mol3d-server\*"; DestDir: "{app}\mol3d-server"; Flags: ignoreversion recursesubdirs createallsubdirs

; Manifest
Source: "{#SourceDir}\manifest.xml"; DestDir: "{app}"; Flags: ignoreversion

[Dirs]
Name: "{app}\logs"

[Icons]
Name: "{group}\Mol3D Viewer"; Filename: "{app}\mol3d-server\mol3d-server.exe"
Name: "{group}\Uninstall Mol3D Viewer"; Filename: "{uninstallexe}"

[Registry]
; Auto-start on login (if selected)
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "Mol3DServer"; ValueData: """{app}\mol3d-server\mol3d-server.exe"""; Tasks: autostart

[Run]
; Register PowerPoint add-in manifest
Filename: "cmd"; Parameters: "/c mkdir ""{localappdata}\Microsoft\Office\16.0\Wef"" 2>nul & copy /y ""{app}\manifest.xml"" ""{localappdata}\Microsoft\Office\16.0\Wef\Mol3D.xml"""; Flags: runhidden

; Start server (hidden, no wait)
Filename: "{app}\mol3d-server\mol3d-server.exe"; Flags: nowait runhidden

; Open PowerPoint
Filename: "powerpnt.exe"; Flags: nowait shellexec skipifnotsilent

[UninstallRun]
; Kill server before uninstall
Filename: "taskkill"; Parameters: "/f /im mol3d-server.exe"; Flags: runhidden

; Remove manifest
Filename: "cmd"; Parameters: "/c del /f ""{localappdata}\Microsoft\Office\16.0\Wef\Mol3D.xml"" 2>nul"; Flags: runhidden

; Remove auto-start registry key
Filename: "reg"; Parameters: "delete ""HKCU\Software\Microsoft\Windows\CurrentVersion\Run"" /v ""Mol3DServer"" /f"; Flags: runhidden

[UninstallDelete]
Type: filesandordirs; Name: "{app}"
