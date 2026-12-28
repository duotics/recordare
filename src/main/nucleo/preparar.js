// Deja un archivo listo para mostrarse: comprueba que se pueda abrir, lee EXIF y medidas, convierte HEIC y TIFF a la caché,
// saca la vista previa de los RAW y, en los videos, decide si hace falta una copia (videos.js).
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import exifr from 'exifr';
import { RAW, extension, identificar, medidas, mimeDe } from './archivos.js';
import { crearCache } from './cache.js';
import { estaCompleta } from './completa.js';
import { fechaDeExif, fechaDeNombre, fechaProvisional } from './fechas.js';
import { argumentosFoto, correr } from './ffmpeg.js';
import { crearConversorHeic } from './heic.js';
import { vistaPrevia } from './raw.js';

const CABECERA = 512 * 1024;
const LADO_MAXIMO = 3840;
const SUFIJO = '.evc.jpg';
// Extensiones de cámara que también usan otras cosas (TypeScript, módulos de Go…).
const AMBIGUAS = new Set(['mts', 'mod', 'tod', 'dv']);
// Chromium no las abre: lo que se sirve es siempre la copia de la caché.
const SOLO_COPIA = ['heic', 'heif', 'tif', 'tiff', ...RAW];

export function crearPreparacion({ almacen, carpetaCache, ahora, limiteMs, topeCacheBytes, guionHeic, herramientas, videos, problema, cerrado }) {
  const { q } = almacen;
  const conversor = crearConversorHeic({ limiteMs, guion: guionHeic });
  const cache = crearCache({ carpeta: carpetaCache, sufijo: SUFIJO, tope: topeCacheBytes, ahora });
  const enCurso = new Map();
  const hijos = new Set();
  let colaTiff = Promise.resolve();

  const rutaCache = cache.ruta;
  const fila = (id) => q('SELECT * FROM archivos WHERE id = ?').get(id);

  function conLimite(promesa) {
    let reloj;
    const limite = new Promise((_, mal) => { reloj = setTimeout(() => mal(Object.assign(new Error('Tardó demasiado'), { motivo: 'tiempo' })), limiteMs); });
    return Promise.race([promesa, limite]).finally(() => clearTimeout(reloj));
  }

  async function leerCabecera(ruta) {
    const f = await fs.promises.open(ruta, 'r');
    try {
      const b = Buffer.alloc(CABECERA);
      const { bytesRead } = await f.read(b, 0, CABECERA, 0);
      return b.subarray(0, bytesRead);
    } finally {
      await f.close();
    }
  }

  async function convertirTiff(origen, destino) {
    if (!herramientas) return { fallo: 'formato', detalle: 'No hay con qué abrir este TIFF' };
    let exif = null;
    try { exif = await exifr.parse(await leerCabecera(origen), { translateValues: false, reviveValues: false }); } catch { /* sin EXIF */ }
    const temporal = `${destino}.tmp`;
    let propio;
    const r = await correr(herramientas, argumentosFoto({ origen, destino: temporal, orientacion: exif?.Orientation, lado: LADO_MAXIMO }),
      { atascoMs: limiteMs, alIniciar: (h) => { propio = h; hijos.add(h); } });
    hijos.delete(propio);
    const jpeg = r.codigo === 0 ? await fs.promises.readFile(temporal).catch(() => null) : null;
    const m = jpeg && medidas(jpeg, 'image/jpeg');
    if (!m) {
      await fs.promises.rm(temporal, { force: true });
      if (r.atascado) return { fallo: 'tiempo' };
      return /not implemented|unsupported|not supported/i.test(r.errores) ? { fallo: 'formato' } : { fallo: 'danado' };
    }
    await fs.promises.rename(temporal, destino);
    return { ...m, bytes: jpeg.length, fecha: exif?.DateTimeOriginal ?? exif?.CreateDate ?? null };
  }

  async function sacarPrevia(origen, destino) {
    let previa = null, exif = null;
    try { previa = await conLimite(vistaPrevia(origen)); } catch (e) {
      if (e.motivo || e.code) return { fallo: e.motivo ?? 'sin-acceso' };
    }
    if (!previa) return { fallo: 'formato', detalle: 'El RAW no trae una vista previa grande' };
    try { exif = await exifr.parse(await leerCabecera(origen), { translateValues: false, reviveValues: false }); } catch { /* sin EXIF */ }
    await fs.promises.writeFile(`${destino}.tmp`, previa.jpeg);
    await fs.promises.rename(`${destino}.tmp`, destino);
    return { ancho: previa.ancho, alto: previa.alto, bytes: previa.jpeg.length, fecha: exif?.DateTimeOriginal ?? exif?.CreateDate ?? null };
  }

  async function convertirFoto(f, mime) {
    const nombre = createHash('sha1').update(`${f.clave}|${f.tamano}|${f.mtime}`).digest('hex').slice(0, 24) + SUFIJO;
    const destino = rutaCache(nombre);
    if (f.convertido === nombre && fs.existsSync(destino)) {
      await cache.tocar(nombre);
      return { nombre, ancho: f.ancho, alto: f.alto, fecha: null };
    }
    // La copia anterior ya no existe: se olvida, para que un fallo al rehacerla se juzgue como del original.
    if (f.convertido) q('UPDATE archivos SET convertido = NULL WHERE id = ?').run(f.id);
    await fs.promises.mkdir(carpetaCache, { recursive: true });
    let r;
    if (mime === 'image/heic') r = await conversor.convertir({ origen: f.ruta, destino, lado: LADO_MAXIMO });
    else if (RAW.includes(extension(f.nombre))) r = await sacarPrevia(f.ruta, destino);
    else { // una TIFF a la vez, como las HEIC
      const tarea = colaTiff.then(() => (cerrado() ? { fallo: 'sin-acceso' } : convertirTiff(f.ruta, destino)));
      colaTiff = tarea.catch(() => {});
      r = await tarea;
    }
    if (r.fallo) return r;
    await cache.tocar(nombre);
    await cache.podar(nombre, r.bytes);
    return { nombre, ancho: r.ancho, alto: r.alto, fecha: r.fecha };
  }

  async function datosDeImagen(cabecera, mime) {
    let exif = null;
    try {
      exif = await exifr.parse(cabecera, { translateValues: false, reviveValues: false, xmp: false, icc: false, iptc: false, jfif: false });
    } catch { /* sin EXIF o con uno raro */ }
    let m = medidas(cabecera, mime);
    if (m && exif?.Orientation >= 5 && exif.Orientation <= 8) m = { ancho: m.alto, alto: m.ancho };
    return { ancho: m?.ancho || null, alto: m?.alto || null, fecha: exif?.DateTimeOriginal ?? exif?.CreateDate ?? null };
  }

  async function hacer(id) {
    let f = fila(id);
    if (!f) return null;
    const fallar = async (motivo, detalle) => { if (!cerrado()) await problema(id, { motivo, detalle }); return null; };

    let st, cabecera;
    try {
      st = await conLimite(fs.promises.stat(f.ruta));
      if (!st.isFile()) return fallar('sin-acceso', 'Ya no es un archivo');
      if (st.size === 0) cabecera = Buffer.alloc(0);
      else cabecera = await conLimite(leerCabecera(f.ruta));
    } catch (e) {
      return fallar(e.motivo ?? 'sin-acceso', e.code ?? e.message);
    }
    if (cerrado()) return null;

    const tamano = st.size, mtime = Math.floor(st.mtimeMs);
    if (tamano !== f.tamano || mtime !== f.mtime) {
      q(`UPDATE archivos SET tamano = ?, mtime = ?, tomada = ?, fechada = ?, ancho = NULL, alto = NULL, mime = NULL, convertido = NULL,
         apartado = NULL, detalle = NULL, desde = NULL, intentos = 0 WHERE id = ?`)
        .run(tamano, mtime, fechaProvisional(f.nombre, mtime, ahora()), fechaDeNombre(f.nombre, ahora()) ? 1 : 0, id);
      f = fila(id);
    }
    if (tamano === 0) return fallar('danado', 'El archivo está vacío');
    const mime = identificar(cabecera, f.nombre);
    if (!mime && AMBIGUAS.has(extension(f.nombre))) { // no es un video roto: es otra cosa con esa extensión
      q('UPDATE archivos SET vivo = 1 WHERE id = ?').run(id);
      return { id, saltar: true };
    }
    if (!mime) return fallar('danado', 'El contenido no corresponde a una foto ni a un video');

    let datos = { ancho: null, alto: null, fecha: null };
    let convertido = null;
    if (mime === 'image/heic' || mime === 'image/tiff') {
      const r = await convertirFoto(f, mime);
      if (cerrado()) return null;
      if (r.fallo) return fallar(r.fallo, r.detalle ?? `No se pudo convertir la foto ${extension(f.nombre).toUpperCase()}`);
      convertido = r.nombre;
      datos = r;
    } else if (mime.startsWith('image/')) {
      let completa;
      try { completa = await conLimite(estaCompleta({ ruta: f.ruta, cabecera, tamano, mime })); } catch (e) { return fallar(e.motivo ?? 'sin-acceso', e.code ?? e.message); }
      if (!completa) return fallar('danado', 'La foto está cortada: le falta el final');
      datos = await datosDeImagen(cabecera, mime);
      if (cerrado()) return null;
    } else if (videos) {
      const r = await videos.preparar(f);
      if (cerrado() || !r) return null;
      if (r.saltar) return { id, saltar: true };
      convertido = r.convertido;
      datos = { ancho: r.ancho, alto: r.alto, fecha: null };
    }
    const deExif = fechaDeExif(datos.fecha, ahora());
    q('UPDATE archivos SET mime = ?, convertido = ?, ancho = ?, alto = ?, tomada = ?, fechada = ?, espera = NULL WHERE id = ?')
      .run(mime, convertido, datos.ancho, datos.alto, deExif ?? f.tomada, deExif ? 1 : f.fechada, id);
    return fila(id);
  }

  return {
    /** Fila actualizada o null. Nunca lanza. */
    preparar(id) {
      if (!enCurso.has(id)) {
        enCurso.set(id, hacer(id)
          .catch(async (e) => { if (!cerrado()) await problema(id, { motivo: 'tiempo', detalle: String(e?.message ?? e) }); return null; })
          .finally(() => enCurso.delete(id)));
      }
      return enCurso.get(id);
    },
    servible(f) {
      if (f.tipo === 'video') {
        const copia = videos?.servible(f);
        if (copia !== undefined) return copia;
      } else if (f.convertido) {
        const ruta = rutaCache(f.convertido);
        return fs.existsSync(ruta) ? { ruta, mime: 'image/jpeg' } : null;
      } else if (SOLO_COPIA.includes(extension(f.nombre)) && (!f.mime || ['image/heic', 'image/tiff'].includes(f.mime))) return null;
      // El formato real manda sobre la extensión, salvo en video (el contenedor se anuncia por extensión).
      return { ruta: f.ruta, mime: f.mime?.startsWith('image/') ? f.mime : mimeDe(f.nombre) };
    },
    cerrar() {
      conversor.cerrar();
      for (const h of hijos) h.kill('SIGKILL');
    },
  };
}
