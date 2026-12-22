; The Windows installer: dist/CozyShelves-<version>-win64-setup.exe, made by build/package-win.js with makensis from the
; same program folder as the portable ZIP. For the signed-in user only (no administrator rights):
;   %LOCALAPPDATA%\Programs\CozyShelves, start menu, desktop shortcut (a choice), an entry in "Installed apps".
; An update goes over the old version. Uninstalling removes the program; the library's data (%APPDATA%\Cozy Shelves) stays.
;   /DVERSION /DVERSION4 /DSOURCE=<program folder> /DOUTPUT=<file> /DICONFILE /DLICENSEFILE; /S installs silently, /D=<folder> chooses the folder
Unicode true
SetCompressor /SOLID lzma
!include "MUI2.nsh"
!include "FileFunc.nsh"
!include "x64.nsh"

!define NAME "Cozy Shelves"
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\CozyShelves"
Name "${NAME}"
OutFile "${OUTPUT}"
InstallDir "$LOCALAPPDATA\Programs\CozyShelves"
InstallDirRegKey HKCU "${KEY}" "InstallLocation"
RequestExecutionLevel user
ManifestDPIAware true
BrandingText "${NAME} ${VERSION}"
VIProductVersion "${VERSION4}"
VIAddVersionKey "ProductName" "${NAME}"
VIAddVersionKey "FileDescription" "${NAME} Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "CompanyName" "Cozy Shelves contributors"
VIAddVersionKey "LegalCopyright" "© Cozy Shelves contributors, AGPL-3.0-or-later"

!define MUI_ICON "${ICONFILE}"
!define MUI_UNICON "${ICONFILE}"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\CozyShelves.exe"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_LICENSE "${LICENSEFILE}"
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
; the first one is for every other language of Windows
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "German"

LangString DESKTOP ${LANG_ENGLISH} "Desktop shortcut"
LangString DESKTOP ${LANG_GERMAN} "Verknüpfung auf dem Desktop"
LangString RUNNING ${LANG_ENGLISH} "Cozy Shelves is still running. Please close it, then try again."
LangString RUNNING ${LANG_GERMAN} "Cozy Shelves läuft noch. Bitte schließe das Programm und versuche es erneut."
LangString NEED64 ${LANG_ENGLISH} "Cozy Shelves needs a 64-bit Windows."
LangString NEED64 ${LANG_GERMAN} "Cozy Shelves braucht ein 64-Bit-Windows."
LangString NOTEMPTY ${LANG_ENGLISH} "This folder already holds other files. Please choose an empty folder or a new one."
LangString NOTEMPTY ${LANG_GERMAN} "In diesem Ordner liegen schon andere Dateien. Bitte wähle einen leeren oder neuen Ordner."

; a running program holds its .exe: it cannot be opened for writing
!macro CLOSED
  retry:
  IfFileExists "$INSTDIR\CozyShelves.exe" 0 closed
  ClearErrors
  FileOpen $0 "$INSTDIR\CozyShelves.exe" a
  IfErrors 0 shut
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(RUNNING)" /SD IDCANCEL IDRETRY retry
  SetErrorLevel 2
  Abort
  shut:
  FileClose $0
  closed:
!macroend

; the program's own files, as the list written while packaging names them: nothing else in the folder is ever touched
!macro REMOVEFILES
  !include "${FILELIST}"
!macroend

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_OK|MB_ICONSTOP "$(NEED64)" /SD IDOK
    Abort
  ${EndIf}
FunctionEnd

; a folder of something else is never installed into
Function .onVerifyInstDir
  IfFileExists "$INSTDIR\CozyShelves.exe" ok
  ${DirState} "$INSTDIR" $0
  ${If} $0 == 1
    Abort
  ${EndIf}
  ok:
FunctionEnd

Section "${NAME}" MAIN
  SectionIn RO
  IfFileExists "$INSTDIR\CozyShelves.exe" known
  ${DirState} "$INSTDIR" $0
  ${If} $0 == 1
    MessageBox MB_OK|MB_ICONSTOP "$(NOTEMPTY)" /SD IDOK
    SetErrorLevel 3
    Abort
  ${EndIf}
  known:
  !insertmacro CLOSED
  ; an update: the old version's own files go first, with the uninstaller it brought (it keeps the data)
  IfFileExists "$INSTDIR\Uninstall.exe" 0 fresh
  ExecWait '"$INSTDIR\Uninstall.exe" /S /UPDATE _?=$INSTDIR'
  fresh:
  SetOutPath "$INSTDIR"
  File /r "${SOURCE}\*.*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortCut "$SMPROGRAMS\${NAME}.lnk" "$INSTDIR\CozyShelves.exe"
  WriteRegStr HKCU "${KEY}" "DisplayName" "${NAME}"
  WriteRegStr HKCU "${KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${KEY}" "Publisher" "Cozy Shelves contributors"
  WriteRegStr HKCU "${KEY}" "DisplayIcon" "$INSTDIR\CozyShelves.exe"
  WriteRegStr HKCU "${KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${KEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "${KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${KEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKCU "${KEY}" "EstimatedSize" "$0"
SectionEnd

Section "$(DESKTOP)" SHORTCUT
  CreateShortCut "$DESKTOP\${NAME}.lnk" "$INSTDIR\CozyShelves.exe"
SectionEnd

Section "Uninstall"
  !insertmacro CLOSED
  !insertmacro REMOVEFILES
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  ; before an update the shortcuts and the entry stay
  ${GetParameters} $0
  ClearErrors
  ${GetOptions} $0 "/UPDATE" $1
  IfErrors 0 done
  Delete "$SMPROGRAMS\${NAME}.lnk"
  Delete "$DESKTOP\${NAME}.lnk"
  DeleteRegKey HKCU "${KEY}"
  done:
SectionEnd
