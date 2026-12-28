# Contratos — Recordare

Lo que comparten las piezas. Si algo de aquí no alcanza, se avisa; no se cambia por cuenta propia.

## Reglas generales

- JavaScript moderno, módulos ES, sin TypeScript, sin framework, sin empaquetador. Dependencias nuevas: ninguna sin permiso.
- Nombres, comentarios y textos visibles en **español** (tuteo, frases cortas, sin jerga). Comentario solo para lo que el código no dice.
- **Nunca** se modifica, mueve, renombra ni borra un archivo del usuario.
- Nada sale a internet: ni fuentes, ni mapas, ni telemetría.
- En la interfaz: nunca `alert()`, `confirm()` ni `prompt()`. Nunca `innerHTML` con datos (nombres de archivo, rutas): `textContent`.
- La página corre con CSP estricta: sin scripts ni estilos en línea en el HTML; `element.style.x = …` desde JS sí vale.
- Biblioteca objetivo: 100 000 archivos. Rutas de Windows (`C:\…`, `\\servidor\…`) y de Linux (pruebas).

## Dueños de archivos

| Dueño | Archivos |
|---|---|
| Orquestador | `package.json`, `scripts/`, `src/main/*.js`, `src/preload/`, `src/shared/`, `src/renderer/index.html`, `src/renderer/app.js`, `src/renderer/estilo/`, `docs/` |
| 02 núcleo | `src/main/nucleo/**`, `test/nucleo/**` |
| 03 presentación | `src/renderer/presentacion/**`, `test/presentacion/**` |
| 04 paneles | `src/renderer/paneles/**`, `test/paneles/**` |

Dos tareas nunca comparten un archivo. No hacer commits: los hace el orquestador.

## Elemento (una foto o un video, como lo ve la interfaz)

```js
{ id: 123, tipo: 'foto' | 'video',
  url: 'medio://archivo/123',      // la sirve el proceso principal; admite rangos para video
  nombre: 'IMG_2031.jpg', carpeta: 'Playa 2024',   // solo el nombre de la carpeta, no la ruta
  tomada: '2024-08-10T15:22:00' | null,            // hora local, sin zona; null si no viene del EXIF ni del nombre
  ancho: 4032 | null, alto: 3024 | null,           // ya con la rotación EXIF aplicada
  favorita: false, vistas: 0, ultimaVista: '2026-12-28T16:00:00.000Z' | null,
  nueva: false }                                   // apareció en una carpeta ya conocida y es la primera vez que se muestra
```

## Continuidad — la presentación nunca se detiene por un archivo

Es requisito del dueño: en otras apps un archivo corrupto cortaba todo.

| Motivo | Qué es | Qué pasa |
|---|---|---|
| `danado` | no se puede decodificar: truncado, 0 bytes, contenido que no corresponde | se aparta de inmediato |
| `formato` | sano, pero el equipo no lo puede abrir (códec) | se aparta de inmediato |
| `tiempo` | no terminó de cargar a tiempo | se aparta al tercer fallo; antes, solo se salta |
| `sin-acceso` | disco desconectado, sin permiso, archivo de la nube sin conexión, ya no está | **nunca** se aparta: se salta y no se vuelve a ofrecer por 10 minutos |

- Apartado = no sale en `siguientes()` y aparece en `problematicos()`. No cuenta como pendiente de la vuelta.
- Si el archivo cambia (tamaño o fecha) en un escaneo, deja de estar apartado.
- En pantalla: la foto actual se queda hasta que la siguiente esté decodificada. Sin mensajes, sin pantalla negra, sin saltos.
- Ninguna excepción en un archivo (EXIF raro, nombre extraño, HEIC roto) puede salir del núcleo ni detener un escaneo.

## Núcleo — `src/main/nucleo/index.js`

```js
export async function crearNucleo({ rutaBd, carpetaCache, azar = Math.random, ahora = () => new Date(), maximoSegundos })
// maximoSegundos: () => lo que se muestra de cada video (0 = entero), para no convertir de más. Las copias van en «cache-videos», junto a carpetaCache.
// devuelve:
{
  escanear(carpetas, { alProgreso }) -> Promise<{ total, nuevas, cambiadas, quitadas, errores, cancelado, ms }>
     // carpetas: [{ ruta, subcarpetas }]. alProgreso({ encontradas, carpeta }) como mucho 5 veces por segundo.
     // Una segunda llamada cancela la anterior. Carpeta inaccesible (disco desconectado): sus archivos NO se dan por quitados.
  siguientes(n, { orden, tipos, repetir, evitar }) -> Elemento[]   // evitar: ids ya en cola en la interfaz
  preparar(id) -> Promise<Elemento | { id, saltar: true } | null>
      // lee EXIF (fecha, medidas) y convierte HEIC, TIFF y RAW a la caché; null = no se puede abrir (ya quedó anotado)
      // saltar = ahora no se ofrece (se está haciendo su copia con FFmpeg, o es el video de una Live Photo): ni fallo ni vista
      // la URL de un video convertido es medio://archivo/<id>?c=<copia>, para que Chromium no use lo que guardó del original
  archivoServible(id) -> { ruta, mime } | null     // el original, o el JPEG de la caché si era HEIC
  registrarVista({ id, sesion, duracionMs, completa, plantilla }) -> Elemento | null
  marcar(id, { favorita, oculta }) -> Elemento | null
  reportarProblema(id, { motivo, detalle }) -> void      // ver «Continuidad»; preparar() también lo usa por dentro
  problematicos(limite) -> [{ ...Elemento, motivo, detalle, desde, intentos }]   // solo los apartados
  reintentar(ids | 'todos') -> number                    // los devuelve a la presentación
  rutaDe(id) -> string | null
  estadisticas({ tipos }) -> { total, fotos, videos, vistas, nuncaVistas, favoritas, ocultas, problematicos, convirtiendo,
                      vuelta: { numero, mostradas, pendientes }, sincronizada: { en, nuevas } | null, porDia: [{ dia: '2026-12-28', vistas }] /* 30 días */ }
  recientes(limite) -> [{ ...Elemento, vistaEn }]
  ocultas(limite) -> Elemento[]
  reiniciarVuelta(), borrarHistorial()
  listarMusica(carpeta) -> Promise<[{ id, nombre }]>   // con subcarpetas; id opaco
  archivoMusica(id) -> { ruta, mime } | null
  cerrar()
}
```

## Puente — `window.recordare` (lo expone el preload; todo devuelve Promise salvo `al…`)

```js
ajustes.leer() · ajustes.guardar(cambioParcial) -> ajustes completos · ajustes.alCambiar(cb)
carpetas.elegir({ titulo, multiple }) -> string[]              // [] si cancela
carpetas.sugeridas() -> [{ nombre, ruta }]                      // Imágenes, Videos, Música… las que existan
biblioteca.escanear() · biblioteca.alProgreso(cb)               // cb({ activo, encontradas, carpeta, resumen? })
biblioteca.estadisticas() · .recientes(n) · .ocultas(n) · .marcar(id, cambio) · .abrirUbicacion(id)
biblioteca.reiniciarVuelta() · .borrarHistorial()
presentacion.siguientes(n, evitar) -> Elemento[] · .preparar(id) · .vista({ id, duracionMs, completa, plantilla })
presentacion.problema({ id, motivo, detalle })
biblioteca.problematicos(n) · .reintentar(ids | 'todos')
// recientes, ocultas y problematicos agregan a cada elemento `miniatura: 'medio://miniatura/<id>'` (JPEG chico; 404 si no se puede)
musica.lista() -> [{ id, nombre, url: 'medio://musica/<id>' }]
ventana.estado() -> { completa, maximizada } · .completa(valor?) · .minimizar() · .cerrar() · .alCambiar(cb)
app.info() -> { version } · app.abrir('duotics' | 'proyecto' | 'descargas')   // únicos enlaces; se abren en el navegador
```
Todos los `al…(cb)` devuelven una función para dejar de escuchar.

## Interfaz — quién monta qué (`src/renderer/app.js`)

```js
// presentacion/index.js
export function crearPresentacion(raiz, { puente, ajustes, alConfigurar, alSinContenido })
// -> { iniciar(), pausar(), reanudar(), aplicarAjustes(ajustes), destruir() }
// paneles/index.js
export function abrirAsistente(raiz, { puente, ajustes }) -> Promise<ajustes>          // primera vez; no se puede cerrar sin terminar
export function abrirAjustes(raiz, { puente, ajustes, seccion }) -> Promise<void>       // se resuelve al cerrar; guarda al vuelo
//   seccion: carpetas | presentacion | orden | video | pantalla | bitacora (o una de sus vistas: recientes | problematicos | ocultas)
// Al cambiar `carpetas` en ajustes escanea main.js; el asistente llama a escanear() al terminar.
```

Módulos compartidos de la interfaz: `estilo/vidrio.css` (fichas de diseño y clases) y `src/shared/ajustes-base.js`.
