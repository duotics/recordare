// Qué se hace con cada video: tal cual, una copia convertida, o no ofrecerlo (parte de una Live Photo).
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { crearCache } from './cache.js';
import { crearConversion } from './conversion.js';
import { extension } from './archivos.js';
import { ESPERA_SIN_ACCESO } from './escaneo.js';
import { recetaDe, sondear } from './ffmpeg.js';

const SUFIJO = '.evc.mp4';
const LIVE_SEGUNDOS = 6;
const IDENTIFICADOR = 'com.apple.quicktime.content.identifier';

export function crearVideos({ almacen, herramientas, carpeta, ahora, limiteMs, topeBytes, atascoMs, espacioLibre, maximoSegundos, apartar, reportar, cerrado }) {
  const { q } = almacen;
  const cache = crearCache({ carpeta, sufijo: SUFIJO, tope: topeBytes, ahora });
  const sondeos = new Set();
  const fila = (id) => q('SELECT * FROM archivos WHERE id = ?').get(id);
  // La cola vive en memoria: lo que quedó a medias al cerrar se vuelve a pedir.
  q('UPDATE archivos SET convirtiendo = 0 WHERE convirtiendo = 1').run();
  const conversion = crearConversion({ herramientas, cache, topeBytes, atascoMs, espacioLibre, alTerminar });

  const maximo = () => { const n = Number(maximoSegundos?.()); return Number.isFinite(n) && n > 0 ? Math.ceil(n) : 0; };
  const nombreDe = (f, receta, tope) => `${createHash('sha1').update(`${f.clave}|${f.tamano}|${f.mtime}|${receta}`).digest('hex').slice(0, 24)}-${tope}${SUFIJO}`;
  /** La copia ya hecha que sirve para el tiempo que se va a mostrar: la entera o una igual de larga o más. */
  function copiaDe(f, receta) {
    const quiere = maximo();
    const anotada = f.convertido && Number(f.convertido.split('-')[1]?.split('.')[0]);
    if (anotada !== null && f.convertido === nombreDe(f, receta, anotada) && (anotada === 0 || (quiere > 0 && anotada >= quiere))
      && fs.existsSync(cache.ruta(f.convertido))) return f.convertido;
    return [quiere, 0].map((t) => nombreDe(f, receta, t)).find((n) => fs.existsSync(cache.ruta(n)));
  }

  function alTerminar(trabajo, r) {
    const f = fila(trabajo.id);
    if (!f) return;
    q('UPDATE archivos SET convirtiendo = 0 WHERE id = ?').run(f.id);
    if (f.tamano !== trabajo.tamano || f.mtime !== trabajo.mtime) return; // cambió mientras tanto: se verá de nuevo
    const despues = () => q('UPDATE archivos SET espera = ? WHERE id = ?').run(ahora().getTime() + ESPERA_SIN_ACCESO, f.id);
    if (r.nombre) {
      q('UPDATE archivos SET convertido = ?, ancho = ?, alto = ?, intentos = 0 WHERE id = ?').run(r.nombre, r.ancho, r.alto, f.id);
    } else if (r.fallo === 'espacio') despues(); // el disco lleno no es culpa del archivo
    else if (r.fallo === 'sin-acceso') reportar(f.id, { motivo: 'sin-acceso', detalle: r.detalle });
    else if (r.fallo === 'tiempo') { despues(); apartar(f.id, { motivo: 'tiempo', detalle: r.detalle }); }
    else if (r.fallo === 'formato' || r.fallo === 'danado') apartar(f.id, { motivo: r.fallo, detalle: r.detalle });
  }

  function encolar(f, receta) {
    q('UPDATE archivos SET receta = ?, convertido = NULL, convirtiendo = 1 WHERE id = ?').run(receta, f.id);
    conversion.encolar({ id: f.id, origen: f.ruta, tamano: f.tamano, mtime: f.mtime, nombre: nombreDe(f, receta, maximo()), receta, maximo: maximo() });
  }

  /** La Live Photo del iPhone: un .mov corto, con su identificador, junto a una foto del mismo nombre. */
  function esLive(f, info) {
    if (!['mov', 'mp4'].includes(extension(f.nombre)) || !info.etiquetas[IDENTIFICADOR] || info.duracion > LIVE_SEGUNDOS) return false;
    const base = `${path.parse(f.nombre).name}.`.toLowerCase();
    return q("SELECT nombre FROM archivos WHERE dir = ? AND tipo = 'foto' AND presente = 1").all(f.dir)
      .some((x) => x.nombre.toLowerCase().startsWith(base) && !x.nombre.slice(base.length).includes('.'));
  }

  return {
    /** -> { saltar: true } si ahora no se ofrece; si no, { convertido, ancho, alto }; null si se apartó. */
    async preparar(f) {
      const sinCambios = { convertido: null, ancho: f.ancho, alto: f.alto };
      if (f.apartado) return null;
      if (f.convirtiendo) return { saltar: true };
      if (f.receta) {
        const nombre = copiaDe(f, f.receta);
        if (nombre) {
          if (nombre !== f.convertido) q('UPDATE archivos SET convertido = ? WHERE id = ?').run(nombre, f.id);
          await cache.tocar(nombre);
          return { ...sinCambios, convertido: nombre };
        }
        encolar(f, f.receta);
        return { saltar: true };
      }
      let propio;
      const info = await sondear(herramientas, f.ruta, { limiteMs, alIniciar: (h) => { propio = h; sondeos.add(h); } });
      sondeos.delete(propio);
      if (cerrado()) return null;
      if (!info || info.agotado) return sinCambios; // que lo intente la interfaz; si falla, se convierte
      if (!info.video && !info.audio.length) return sinCambios; // no se entiende: igual que sin sondeo
      if (!info.video) {
        await apartar(f.id, { motivo: 'formato', detalle: 'El archivo solo tiene sonido' });
        return null;
      }
      if (esLive(f, info)) {
        q('UPDATE archivos SET vivo = 1 WHERE id = ?').run(f.id);
        return { saltar: true };
      }
      const receta = recetaDe(info);
      if (!receta) return sinCambios;
      const nombre = copiaDe(f, receta);
      if (nombre) {
        q('UPDATE archivos SET receta = ? WHERE id = ?').run(receta, f.id);
        await cache.tocar(nombre);
        return { ...sinCambios, convertido: nombre };
      }
      encolar(f, receta);
      return { saltar: true };
    },

    /** La interfaz no pudo con él. true = queda en manos de FFmpeg; false = ya se intentó todo. */
    rehacer(f) {
      if (f.convirtiendo) return true;
      if (f.receta === 'video') return false;
      encolar(f, 'video');
      return true;
    },

    /** Lo que se le da a la interfaz; null si toca la copia y ya no está. */
    servible(f) {
      if (!f.convertido) return f.receta ? null : undefined;
      const ruta = cache.ruta(f.convertido);
      return fs.existsSync(ruta) ? { ruta, mime: 'video/mp4' } : null;
    },

    falta: (f) => Boolean(f.convertido) && !fs.existsSync(cache.ruta(f.convertido)),

    cerrar() {
      conversion.cerrar();
      for (const h of sondeos) h.kill('SIGKILL');
    },
  };
}
