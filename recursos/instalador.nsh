; La versión 0.1.0 se llamaba Evocario: su entrada de «Abrir al encender» apuntaría a un programa que ya no está.
!macro customInstall
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "dev.duotics.evocario"
!macroend

; Al desinstalar (no al actualizar) se quita la entrada propia.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "dev.duotics.recordare"
  ${endIf}
!macroend
