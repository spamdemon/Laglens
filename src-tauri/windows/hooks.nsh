; Installer hooks, wired up in tauri.conf.json (bundle > windows > nsis > installerHooks).

; Kakusei was called LagLens before v0.2.1. A different name means a different
; install folder, so without this an update would leave the old LagLens
; installed next to Kakusei, with its own Start menu entry and Apps list entry.
; Remove it quietly and give Kakusei the shortcuts LagLens had. Its data (the
; change history in %LOCALAPPDATA%\LagLens\changes.json) is NOT deleted: the
; uninstaller only removes empty folders, and Kakusei moves the file over when
; it next starts.

; A named variable, not $0-$9: Tauri's SetLnkAppUserModelId overwrites those.
Var LagLensHadDesktopShortcut

!macro NSIS_HOOK_POSTINSTALL
  ; Saved and restored because SetLnkAppUserModelId uses $0-$5.
  Push $0
  Push $1
  Push $2
  Push $3
  Push $4
  Push $5
  ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\LagLens" "InstallLocation"
  ${If} $0 != ""
    ; Stored with quotes around it.
    ${WordReplace} $0 '"' "" "+" $0
    ${If} $0 != $INSTDIR
    ${AndIf} ${FileExists} "$0\uninstall.exe"
      StrCpy $LagLensHadDesktopShortcut 0
      ${If} ${FileExists} "$DESKTOP\LagLens.lnk"
        StrCpy $LagLensHadDesktopShortcut 1
      ${EndIf}

      ; /S = silent. _?= runs it in place and waits for it to finish.
      ExecWait '"$0\uninstall.exe" /S _?=$0' $1
      ; A one-off uninstaller run with _?= can't delete itself.
      Delete "$0\uninstall.exe"
      ; The uninstaller silently skips laglens.exe if it is locked: LagLens can
      ; still be closing (its updater starts this installer as it exits) or
      ; antivirus can be scanning it. Keep trying for 5 seconds, then let
      ; Windows remove it at the next restart.
      StrCpy $2 0
      ${While} ${FileExists} "$0\laglens.exe"
        Delete "$0\laglens.exe"
        IntOp $2 $2 + 1
        ${If} $2 >= 20
          Delete /REBOOTOK "$0\laglens.exe"
          ${ExitWhile}
        ${EndIf}
        ${If} ${FileExists} "$0\laglens.exe"
          Sleep 250
        ${EndIf}
      ${EndWhile}
      RMDir "$0"
      DeleteRegKey HKCU "Software\${MANUFACTURER}\LagLens"

      ; The updater installs in update mode, which skips creating shortcuts
      ; because it expects them to exist already. They don't under the new
      ; name, and LagLens's were just removed, so create Kakusei's here.
      ${If} $NoShortcutMode <> 1
        CreateShortcut "$SMPROGRAMS\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
        ${If} $LagLensHadDesktopShortcut = 1
          CreateShortcut "$DESKTOP\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
        ${EndIf}
        ; Taskbar identity, as Tauri sets on its own shortcuts.
        !ifmacrodef SetLnkAppUserModelId
          !insertmacro SetLnkAppUserModelId "$SMPROGRAMS\${PRODUCTNAME}.lnk"
          ${If} $LagLensHadDesktopShortcut = 1
            !insertmacro SetLnkAppUserModelId "$DESKTOP\${PRODUCTNAME}.lnk"
          ${EndIf}
        !endif
      ${EndIf}
    ${EndIf}
  ${EndIf}
  Pop $5
  Pop $4
  Pop $3
  Pop $2
  Pop $1
  Pop $0
!macroend

; Uninstalling (not updating) removes the My devices background check-in,
; which would otherwise point at a Kakusei that's gone. With "Delete the
; application data" ticked it also removes everything Kakusei kept: its own
; folder (%LOCALAPPDATA%\Kakusei: Journal, Books, Calendar, settings, saved
; keys, the change log and the Clean up holding folder) and the LagLens-era
; one. Tauri removes the window's own folders (named after the app id).
; Family controls' rules live in Program Files and are turned off in the app.
!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $UpdateMode <> 1
    Push $0
    nsExec::Exec '"$SYSDIR\schtasks.exe" /Delete /F /TN "Kakusei device check-in"'
    Pop $0
    Pop $0
    ${If} $DeleteAppDataCheckboxState = 1
      SetShellVarContext current
      RmDir /r "$LOCALAPPDATA\Kakusei"
      RmDir /r "$LOCALAPPDATA\LagLens"
    ${EndIf}
  ${EndIf}
!macroend
