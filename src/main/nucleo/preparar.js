// Deja un archivo listo para mostrarse: comprueba que se pueda abrir, lee EXIF y medidas, y convierte HEIC a la caché.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import exifr from 'exifr';
import { extension, identificar, medidas, mimeDe } from './archivos.js';
import { estaCompleta } from './completa.js';
import { fechaDeExif, fechaDeNombre, fechaProvisional } from './fechas.js';
import { crearConversorHeic } from './heic.js';

const CABECERA = 512 * 1024;
const LADO_MAXIMO = 3840;
const SUFIJO = '.evc.jpg';

export function crearPreparacion({ almacen, carpetaCache, ahora, limiteMs, topeCacheBytes, guionHeic, problema, cerrado }) {
  const { q } = almacen;
  const conversor = crearConversorHeic({ limiteMs, guion: guionHeic });
  const enCurso = new Map();
  let ocupado = null; // bytes en caché; se calcula al primer uso

  const rutaCache = (nombre) => path.join(carpetaCache, nombre);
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

  async function podar(recien, bytes) {
    const listar = async () => {
      const nombres = (await fs.promises.readdir(carpetaCache)).filter((n) => n.endsWith(SUFIJO));
      const todos = await Promise.all(nombres.map(async (n) => {
        try { const s = await fs.promises.stat(rutaCache(n)); return { n, tamano: s.size, uso: s.mtimeMs }; } catch { return null; }
      }));
      return todos.filter(Boolean);
    };
    ocupado = ocupado === null ? (await listar()).reduce((s, f) => s + f.tamano, 0) : ocupado + bytes;
    if (ocupado <= topeCacheBytes) return;
    const archivos = (await listar()).sort((a, b) => a.uso - b.uso);
    ocupado = archivos.reduce((s, f) => s + f.tamano, 0);
    for (const f of archivos) {
      if (ocupado <= topeCacheBytes) break;
      if (f.n === recien) continue;
      try { await fs.promises.unlink(rutaCache(f.n)); ocupado -= f.tamano; } catch { /* en uso: otra vez será */ }
    }
  }

  async function tocar(ruta) {
    const t = ahora();
    try { await fs.promises.utimes(ruta, t, t); } catch { /* solo afecta al orden de poda */ }
  }

  async function convertirHeic(f) {
    const nombre = createHash('sha1').update(`${f.clave}|${f.tamano}|${f.mtime}`).digest('hex').slice(0, 24) + SUFIJO;
    const destino = rutaCache(nombre);
    if (f.convertido === nombre && fs.existsSync(destino)) {
      await tocar(destino);
      return { nombre, ancho: f.ancho, alto: f.alto, fecha: null };
    }
    // La copia anterior ya no existe: se olvida, para que un fallo al rehacerla se juzgue como del original.
    if (f.convertido) q('UPDATE archivos SET convertido = NULL WHERE id = ?').run(f.id);
    await fs.promises.mkdir(carpetaCache, { recursive: true });
    const r = await conversor.convertir({ origen: f.ruta, destino, lado: LADO_MAXIMO });
    if (r.fallo) return r;
    await tocar(destino);
    await podar(nombre, r.bytes);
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
    if (!mime) return fallar('danado', 'El contenido no corresponde a una foto ni a un video');

    let datos = { ancho: null, alto: null, fecha: null };
    let convertido = null;
    if (mime === 'image/heic') {
      const r = await convertirHeic(f);
      if (cerrado()) return null;
      if (r.fallo) return fallar(r.fallo, 'No se pudo convertir la foto HEIC');
      convertido = r.nombre;
      datos = r;
    } else if (mime.startsWith('image/')) {
      let completa;
      try { completa = await conLimite(estaCompleta({ ruta: f.ruta, cabecera, tamano, mime })); } catch (e) { return fallar(e.motivo ?? 'sin-acceso', e.code ?? e.message); }
      if (!completa) return fallar('danado', 'La foto está cortada: le falta el final');
      datos = await datosDeImagen(cabecera, mime);
      if (cerrado()) return null;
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
      if (f.convertido) {
        const ruta = rutaCache(f.convertido);
        return fs.existsSync(ruta) ? { ruta, mime: 'image/jpeg' } : null;
      }
      const esHeic = ['heic', 'heif'].includes(extension(f.nombre));
      if (esHeic && (!f.mime || f.mime === 'image/heic')) return null;
      // El formato real manda sobre la extensión, salvo en video (el contenedor se anuncia por extensión).
      return { ruta: f.ruta, mime: f.mime?.startsWith('image/') ? f.mime : mimeDe(f.nombre) };
    },
    cerrar: () => conversor.cerrar(),
  };
}
