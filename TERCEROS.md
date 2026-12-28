# Software de terceros

Recordare es MIT (ver `LICENSE`). Incluye estas piezas, cada una con su propia licencia.

## FFmpeg — LGPL versión 3

Para convertir los videos y las TIFF que la app no puede abrir sola. Va como programa aparte, en `resources/ffmpeg/`, y se puede reemplazar por otra compilación.

- Versión: `n8.1.3-1018-g945159fc5b`, compilación `win64-lgpl-shared` (sin componentes GPL).
- Licencia: GNU LGPL v3 (`resources/ffmpeg/LICENSE.txt`).
- Código fuente exacto: <https://github.com/FFmpeg/FFmpeg/tree/945159fc5ba05803b630b64bfe62ace6d50b85ad>
- Cómo se compiló, y las bibliotecas que incluye: <https://github.com/BtbN/FFmpeg-Builds/tree/autobuild-2026-11-30-12-45>
- Binario de origen: `ffmpeg-n8.1.3-1018-g945159fc5b-win64-lgpl-shared-8.1.zip` de esa publicación, SHA-256 `ee25bbe9f737686b2184ff119cada3f3db3371e73d9a5839c63feaee84537d4e`. De él solo se toman `ffmpeg.exe`, `ffprobe.exe`, las DLL y la licencia, sin modificarlos (`scripts/ffmpeg.mjs`).
- Copia de ese binario y de su código fuente, por si dejan de estar allí: <https://github.com/duotics/recordare/releases/tag/ffmpeg-8.1.3>

FFmpeg es una marca de Fabrice Bellard. Recordare no está afiliado al proyecto FFmpeg.

## libheif-js 1.23.7 — LGPL versión 3

Para abrir las fotos HEIC (iPhone). Contiene libheif 1.23.7 y libde265 compilados a WebAssembly.

- Paquete: <https://github.com/catdad-experiments/libheif-js>
- Código fuente de las bibliotecas: <https://github.com/strukturag/libheif> y <https://github.com/strukturag/libde265>
- Licencia: GNU LGPL v3 (`node_modules/libheif-js/LICENSE`, incluida en la app).

## exifr 7.1.3 — MIT

Lee la fecha y la orientación de las fotos. Copyright (c) 2020 Mike Kovařík, Mutiny.cz. <https://github.com/MikeKovarik/exifr>

## Electron 45.8.2 — MIT

Copyright (c) Electron contributors y GitHub Inc. <https://github.com/electron/electron>. Electron incluye Chromium y Node.js; sus licencias completas están junto al programa instalado, en `LICENSE.electron.txt` y `LICENSES.chromium.html`.
