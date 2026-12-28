# CLAUDE.md — Recordare

Marco digital para Windows que recuerda lo ya mostrado. Electron 45, JavaScript (módulos ES), sin framework ni empaquetador.

- **Contratos entre piezas:** `docs/contratos.md`. Léelo antes de tocar nada.
- **Requisito central:** un archivo dañado nunca detiene la presentación (sección «Continuidad»).
- **Nunca** se modifica, mueve ni borra un archivo del usuario. Nada sale a internet.
- El código vive en WSL y se ejecuta en Windows: `npm run win` lo copia a `%LOCALAPPDATA%\recordare-dev` y lo abre.

| Orden | Hace |
|---|---|
| `npm test` | Pruebas (núcleo e interfaz con Chromium sin ventana) |
| `npm run win` | Abre la app en Windows desde el código |
| `npm run win:pruebas` | Las pruebas del núcleo, en Windows (NTFS) |
| `npm run win:captura` | La abre oculta, con biblioteca de prueba, y guarda capturas |
| `npm run win:instalador` | Genera el instalador en `dist/` |
| `python3 scripts/muestras.py <carpeta>` | Biblioteca sintética con archivos dañados a propósito |
