; La versión 0.1.0 se llamaba Evocario. El asistente propondría su carpeta (y dejaría la app en «Programs\Evocario\Recordare»):
; al olvidar esa ubicación propone la normal, y la versión vieja se desinstala igual, porque su desinstalador dice dónde está.
!macro preInit
  !ifndef BUILD_UNINSTALLER
    ReadRegStr $0 HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation
    ${If} $0 == "$LOCALAPPDATA\Programs\Evocario"
    ${AndIf} ${FileExists} "$0\Evocario.exe" ; solo la 0.1.0: su desinstalador vuelve a esta carpeta por sí solo
      DeleteRegValue HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation
    ${EndIf}
  !endif
!macroend

; Su entrada de «Abrir al encender» apuntaría a un programa que ya no está, y su carpeta puede quedar vacía.
!macro customInstall
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "dev.duotics.evocario"
  RMDir "$LOCALAPPDATA\Programs\Evocario" ; solo si está vacía
!macroend

; Al desinstalar (no al actualizar) se quita la entrada propia.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "dev.duotics.recordare"
  ${endIf}
!macroend
