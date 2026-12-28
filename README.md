<p align="center"><img src="recursos/icono.png" width="112" alt=""></p>
<h1 align="center">Recordare</h1>
<p align="center">Un marco digital para Windows que recuerda lo que ya te mostró.<br>Salen todas tus fotos, no siempre las mismas.</p>
<p align="center"><a href="https://github.com/duotics/recordare/releases/latest"><b>Descargar para Windows</b></a> · gratis · sin cuentas · sin internet</p>

<p align="center"><img src="docs/imagenes/presentacion.jpg" width="820" alt="Una foto a pantalla completa con los controles de vidrio y la fecha"></p>

Lo abres y tus fotos y videos aparecen a pantalla completa, con música si quieres. La diferencia está en la memoria: lleva la cuenta de lo que ya salió, aunque cierres la app, y no repite una foto hasta que pasaron todas.

## Instalar

1. Descarga `Recordare-Setup-<versión>.exe` de la [última versión](https://github.com/duotics/recordare/releases/latest).
2. Ábrelo. Windows puede avisar que el editor es desconocido, porque el instalador no está firmado: **Más información → Ejecutar de todas formas**.
3. Elige tus carpetas. La próxima vez se abre directo en la presentación.

Para Windows 10 y 11 de 64 bits. Para cambiar algo después, mueve el ratón y mantén pulsado «Mantén presionado para configurar».

## Qué hace

- **Todas por igual.** Al azar, sin repetir ninguna hasta que salgan todas; tus favoritas, dos veces por vuelta. También: primero las no vistas, en orden de fecha y «un día como hoy».
- **Se mantiene al día.** Busca fotos nuevas al abrir y cada pocos minutos. Las recién llegadas salen pronto y llevan una insignia. Se puede apagar y sincronizar a mano.
- **Nada la detiene.** Un archivo dañado se salta, se anota en una lista y no vuelve a salir.
- **Se ve bien siempre.** Plantillas (cine, vitral, polaroid, dúo, mosaico…) y fondos para las fotos verticales o pequeñas.
- **Bitácora.** Cuánto has visto, qué falta, tus favoritas y las que no quieres ver más.

<p align="center"><img src="docs/imagenes/plantillas.jpg" width="820" alt="Cuatro plantillas: vitral, polaroid, mosaico y dúo"></p>

## Formatos

| | Se abren |
|---|---|
| **Fotos** | JPG, PNG, WebP, GIF, BMP, AVIF, TIFF y HEIC/HEIF (iPhone) |
| **RAW** | DNG (incluido ProRAW de iPhone), CR2, NEF y ARW, con la vista previa que guarda la cámara |
| **Videos** | MP4, MOV, MKV y WebM; los de iPhone en HEVC, 4K y Dolby Vision; AVI, WMV, MPG, MTS, FLV, 3GP y ProRes |
| **Música** | MP3, M4A, AAC, FLAC, OGG, OPUS y WAV |

No hay que instalar códecs. Lo que Windows no abre por sí solo se convierte una vez, en segundo plano, a una copia que vive en la carpeta de datos de la app (hasta 5 GB; se borran las que hace más que no se usan). Ese video aparece cuando su copia está lista.

## Tu privacidad

Todo queda en tu equipo: sin cuentas, sin estadísticas y sin conexión a internet. Recordare nunca modifica, mueve ni borra tus archivos. Los enlaces de los ajustes se abren en tu navegador, y solo si los pulsas.

## Desarrollo

Electron, JavaScript sin framework y SQLite. Requiere Node 22.13 o superior.

```bash
npm ci
npm test                      # pruebas del núcleo y de la interfaz
npm run win                   # desde WSL: abre la app en Windows
npm run win:instalador        # genera dist/Recordare-Setup-<versión>.exe
```

Cómo se reparten las piezas: [`docs/contratos.md`](docs/contratos.md). Los cambios de cada versión: [`CHANGELOG.md`](CHANGELOG.md).

¿Encontraste un fallo o un archivo que no se ve? [Cuéntanos](https://github.com/duotics/recordare/issues).

## Licencia

[MIT](LICENSE). Los componentes de terceros conservan la suya: [`TERCEROS.md`](TERCEROS.md).

Desarrollado por [DUOTICS](https://duotics.dev), en Cuenca, Ecuador.
