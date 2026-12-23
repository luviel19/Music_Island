; Резервный способ собрать полный установщик из готовой папки Windows x64.
; ISCC.exe /DPayload="C:\path\to\win-unpacked" scripts\windows-setup.iss
#ifndef Payload
  #define Payload "..\dist\win-unpacked"
#endif
#define PlayerExe "Music Island.exe"
#define Build GetStringFileInfo(Payload + "\" + PlayerExe, "FileVersion")
#define FileVersion GetVersionNumbersString(Payload + "\" + PlayerExe)
#define AppGuid "52074583-c53a-5bd4-8106-9f3e0b4314ee"
#if !FileExists(Payload + "\resources\app.asar")
  #error Music Island app.asar is missing
#endif

[Setup]
AppId=com.luviel.musicisland
AppName=Music Island
AppVersion={#Build}
AppPublisher=luviel19
AppPublisherURL=https://github.com/luviel19/Music_Island
VersionInfoVersion={#FileVersion}
VersionInfoTextVersion={#Build}
VersionInfoProductVersion={#FileVersion}
VersionInfoProductTextVersion={#Build}
VersionInfoDescription=Music Island Setup
DefaultDirName={code:InstallFolder}
UsePreviousAppDir=no
DisableDirPage=yes
DisableProgramGroupPage=yes
DisableWelcomePage=yes
DisableReadyPage=no
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
SetupIconFile=..\assets\icon.ico
UninstallDisplayIcon={app}\{#PlayerExe}
Uninstallable=not ExistingNSIS
SetupMutex=MusicIslandSetup-{#AppGuid}
OutputDir=..\dist
OutputBaseFilename=Music-Island-Setup-{#Build}
Compression=lzma2/normal
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes
CloseApplicationsFilter=Music Island.exe,app.asar,SpotifyHost.exe,hysteria.exe,AudioWatch.exe
RestartApplications=no
AllowCancelDuringInstall=yes

[Languages]
Name: "ru"; MessagesFile: "compiler:Languages\Russian.isl"

[Messages]
ReadyLabel1=Установщик готов установить Music Island {#Build}. После нажатия «Установить» плеер закроется автоматически, и музыка прервётся. Настройки и аккаунты сохранятся.

[Files]
Source: "{#Payload}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{userprograms}\Music Island"; Filename: "{app}\{#PlayerExe}"; WorkingDir: "{app}"; AppUserModelID: "com.luviel.musicisland"; Check: not ExistingNSIS
Name: "{userdesktop}\Music Island"; Filename: "{app}\{#PlayerExe}"; WorkingDir: "{app}"; AppUserModelID: "com.luviel.musicisland"; Check: not ExistingNSIS

[Run]
Filename: "{app}\{#PlayerExe}"; WorkingDir: "{app}"; Description: "Запустить Music Island"; Flags: postinstall nowait skipifsilent

[Code]
const
  LegacyKey = 'Software\Microsoft\Windows\CurrentVersion\Uninstall\{#AppGuid}';

function InstallFolder(Param: String): String;
var
  Previous: String;
begin
  Result := ExpandConstant('{localappdata}\Programs\Music Island');
  if RegQueryStringValue(HKCU, 'Software\{#AppGuid}', 'InstallLocation', Previous) then
    if FileExists(AddBackslash(Previous) + '{#PlayerExe}') and
       FileExists(AddBackslash(Previous) + 'Uninstall Music Island.exe') then
      Result := Previous;
end;

function ExistingNSIS: Boolean;
begin
  Result := FileExists(ExpandConstant('{app}\Uninstall Music Island.exe'));
end;

{ Только процессы текущей установки. Сначала просим плеер штатно выйти,
  затем при необходимости закрываем старые версии, которые остаются в трее. }
const
  QuitForUpdate = $8000 + $0D49;
  TH32CS_SNAPPROCESS = 2;
  PROCESS_QUERY_LIMITED_INFORMATION = $1000;
  PROCESS_TERMINATE = 1;
  SYNCHRONIZE_ACCESS = $100000;

type
  TProcessEntry = record
    Size, Usage, PID: DWORD;
    Heap: DWORD_PTR;
    ModuleID, Threads, ParentPID, Priority, Flags: DWORD;
    ExeName: array[0..259] of Char;
  end;

function CreateToolhelp32Snapshot(Flags, PID: DWORD): THandle;
  external 'CreateToolhelp32Snapshot@kernel32.dll stdcall';
function Process32First(H: THandle; var Info: TProcessEntry): Boolean;
  external 'Process32FirstW@kernel32.dll stdcall';
function Process32Next(H: THandle; var Info: TProcessEntry): Boolean;
  external 'Process32NextW@kernel32.dll stdcall';
function OpenProcess(Access: DWORD; Inherit: Boolean; PID: DWORD): THandle;
  external 'OpenProcess@kernel32.dll stdcall';
function QueryImage(H: THandle; Flags: DWORD; Path: String; var Len: DWORD): Boolean;
  external 'QueryFullProcessImageNameW@kernel32.dll stdcall';
function CloseHandle(H: THandle): Boolean;
  external 'CloseHandle@kernel32.dll stdcall';
function TerminateProcess(H: THandle; ExitCode: DWORD): Boolean;
  external 'TerminateProcess@kernel32.dll stdcall';
function WaitForSingleObject(H: THandle; Timeout: DWORD): DWORD;
  external 'WaitForSingleObject@kernel32.dll stdcall';
function FindWindowEx(Parent, After: HWND; ClassName: String; Title: Integer): HWND;
  external 'FindWindowExW@user32.dll stdcall';
function WindowProcess(Wnd: HWND; var PID: DWORD): DWORD;
  external 'GetWindowThreadProcessId@user32.dll stdcall';

procedure AskPlayerToQuit(PID: DWORD);
var
  Wnd: HWND;
  Owner: DWORD;
begin
  Wnd := FindWindowEx(0, 0, 'Chrome_WidgetWin_1', 0);
  while Wnd <> 0 do begin
    if (WindowProcess(Wnd, Owner) <> 0) and (Owner = PID) then begin
      Log('Music Island: requested normal shutdown');
      PostMessage(Wnd, QuitForUpdate, 0, 0);
    end;
    Wnd := FindWindowEx(0, Wnd, 'Chrome_WidgetWin_1', 0);
  end;
end;

function CheckPlayer(const Folder: String; StopRemaining: Boolean): Boolean;
var
  Snapshot, H: THandle;
  Info: TProcessEntry;
  Access, Len: DWORD;
  Name, Target, Image: String;
  I: Integer;
begin
  Result := True;
  Snapshot := CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
  if Snapshot = THandle(-1) then Exit; { Остаётся штатная проверка блокировок Inno Setup. }
  try
    Info.Size := SizeOf(Info);
    if not Process32First(Snapshot, Info) then Exit;
    repeat
      Name := '';
      for I := 0 to 259 do begin
        if Info.ExeName[I] = #0 then Break;
        Name := Name + Info.ExeName[I];
      end;
      if CompareText(Name, '{#PlayerExe}') = 0 then Target := Folder + '{#PlayerExe}'
      else if CompareText(Name, 'SpotifyHost.exe') = 0 then Target := Folder + 'resources\bin\spotify-host\SpotifyHost.exe'
      else if CompareText(Name, 'hysteria.exe') = 0 then Target := Folder + 'resources\bin\hysteria.exe'
      else Continue;
      Access := PROCESS_QUERY_LIMITED_INFORMATION or SYNCHRONIZE_ACCESS;
      if StopRemaining then Access := Access or PROCESS_TERMINATE;
      H := OpenProcess(Access, False, Info.PID);
      if H = 0 then Continue;
      try
        Len := 32768;
        SetLength(Image, Len);
        if not QueryImage(H, 0, Image, Len) then Continue;
        SetLength(Image, Len);
        if CompareText(Image, Target) <> 0 then Continue;
        if StopRemaining then begin
          Log('Music Island: stopping remaining ' + Name);
          TerminateProcess(H, 0);
          if WaitForSingleObject(H, 3000) <> 0 then Result := False;
        end else begin
          Result := False;
          if CompareText(Name, '{#PlayerExe}') = 0 then AskPlayerToQuit(Info.PID);
        end;
      finally
        CloseHandle(H);
      end;
    until not Process32Next(Snapshot, Info);
  finally
    CloseHandle(Snapshot);
  end;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Folder: String;
  I: Integer;
begin
  Result := '';
  for I := 1 to ParamCount do
    if CompareText(ParamStr(I), '/NOCLOSEAPPLICATIONS') = 0 then Exit;
  Folder := AddBackslash(ExpandConstant('{app}'));
  if not FileExists(Folder + '{#PlayerExe}') or not FileExists(Folder + 'resources\app.asar') then Exit;
  if CheckPlayer(Folder, False) then Exit;
  Sleep(2000);
  if not CheckPlayer(Folder, True) then
    Result := 'Не удалось закрыть Music Island. Завершите плеер через значок в трее и повторите установку.';
end;

procedure CurStepChanged(Step: TSetupStep);
var
  Uninstaller: String;
begin
  if Step <> ssPostInstall then Exit;
  { При обновлении через NSIS оставляем прежние ярлыки и единственную запись удаления. }
  if ExistingNSIS and RegQueryStringValue(HKCU, LegacyKey, 'UninstallString', Uninstaller) then
    if Pos(Lowercase('"' + ExpandConstant('{app}\Uninstall Music Island.exe') + '"'), Lowercase(Uninstaller)) = 1 then
    begin
      RegWriteStringValue(HKCU, LegacyKey, 'DisplayVersion', '{#Build}');
      RegWriteStringValue(HKCU, LegacyKey, 'DisplayName', 'Music Island {#Build}');
    end;
end;