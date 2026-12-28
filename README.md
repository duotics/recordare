<p align="center"><img src="recursos/icono.png" width="128" alt=""></p>

# Recordare

Marco digital para Windows. Lo abres y tus fotos y videos aparecen a pantalla completa, con música si quieres.

La diferencia: **recuerda lo que ya te mostró**. Ninguna foto se repite hasta que salieron todas, y la cuenta sigue aunque cierres la app.

> En desarrollo. Proyecto gratuito de innovación de [DUOTICS](https://duotics.dev), con licencia MIT.

## Qué hace

- Varias carpetas a la vez, con subcarpetas: JPG, PNG, WebP, AVIF, GIF, HEIC (iPhone), MP4, MOV, WebM, MKV.
- Cuatro órdenes: todas por igual, primero las no vistas, por fecha y «un día como hoy».
- Plantillas (cine, vitral, polaroid, dúo, mosaico…) y fondos para las fotos verticales o pequeñas.
- Bitácora: cuánto has visto, qué falta y cuáles son tus favoritas.
- Un archivo dañado no detiene nada: se salta, se anota y no vuelve a salir.

## Tu privacidad

Todo queda en tu equipo. Recordare no se conecta a internet y nunca modifica, mueve ni borra tus archivos.

## Desarrollo

Requiere Node 22.13 o superior.

```bash
npm ci
npm test                      # pruebas del núcleo y de la interfaz
npm run win                   # desde WSL: abre la app en Windows
npm run win:instalador        # genera dist/Recordare-Setup-<versión>.exe
```

Cómo se reparten las piezas: [`docs/contratos.md`](docs/contratos.md).
