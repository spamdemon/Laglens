; Installer hooks, wired up in tauri.conf.json (bundle > windows > nsis > installerHooks).

; Kakusei was called LagLens before v0.2.1. A different name means a different
; install folder, so without this an update would leave the old LagLens
; installed next to Kakusei, with its own Start menu entry and Apps list entry.
; Remove it quietly and give Kakusei the shortcuts LagLens had. Its data (the
; change history in %LOCALAPPDATA%\LagLens\changes.json) is NOT deleted: the
; uninstaller only removes empty folders, and Kakusei moves the file over when
; it next starts.
!macro NSIS_HOOK_POSTINSTALL
  Push $0
  Push $1
  Push $2
  ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\LagLens" "InstallLocation"
  ${If} $0 != ""
    ; Stored with quotes around it.
    ${WordReplace} $0 '"' "" "+" $0
    ${If} $0 != $INSTDIR
    ${AndIf} ${FileExists} "$0\uninstall.exe"
      StrCpy $2 0
      ${If} ${FileExists} "$DESKTOP\LagLens.lnk"
        StrCpy $2 1
      ${EndIf}

      ; /S = silent. _?= runs it in place and waits for it to finish.
      ExecWait '"$0\uninstall.exe" /S _?=$0' $1
      ; A one-off uninstaller run with _?= can't delete itself.
      Delete "$0\uninstall.exe"
      RMDir "$0"
      DeleteRegKey HKCU "Software\${MANUFACTURER}\LagLens"

      ; The updater installs in update mode, which skips creating shortcuts
      ; because it expects them to exist already. They don't under the new
      ; name, and LagLens's were just removed, so create Kakusei's here.
      ${If} $NoShortcutMode <> 1
        CreateShortcut "$SMPROGRAMS\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
        !ifmacrodef SetLnkAppUserModelId
          !insertmacro SetLnkAppUserModelId "$SMPROGRAMS\${PRODUCTNAME}.lnk"
        !endif
        ${If} $2 = 1
          CreateShortcut "$DESKTOP\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
          !ifmacrodef SetLnkAppUserModelId
            !insertmacro SetLnkAppUserModelId "$DESKTOP\${PRODUCTNAME}.lnk"
          !endif
        ${EndIf}
      ${EndIf}
    ${EndIf}
  ${EndIf}
  Pop $2
  Pop $1
  Pop $0
!macroend
