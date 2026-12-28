// Baja el FFmpeg que acompaña a la app (LGPL, versión fija), lo verifica y deja en recursos/ffmpeg/ solo lo necesario.
// Uso: node scripts/ffmpeg.mjs   (electron-builder también lo llama antes de empaquetar)
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import zlib from 'node:zlib';

export const FFMPEG = {
  etiqueta: 'autobuild-2026-11-30-12-45',
  nombre: 'ffmpeg-n8.1.3-1018-g945159fc5b-win64-lgpl-shared-8.1.zip',
  sha256: 'ee25bbe9f737686b2184ff119cada3f3db3371e73d9a5839c63feaee84537d4e',
};
// El original y una copia nuestra (con el código fuente al lado): esas compilaciones se borran con el tiempo.
const ORIGENES = [`https://github.com/BtbN/FFmpeg-Builds/releases/download/${FFMPEG.etiqueta}`, 'https://github.com/duotics/recordare/releases/download/ffmpeg-8.1.3'];
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DESTINO = path.join(RAIZ, 'recursos', 'ffmpeg');
const CACHE = path.join(os.homedir(), '.cache', 'recordare-ffmpeg');
// ffplay.exe, la documentación y las bibliotecas de desarrollo no viajan.
const necesario = (ruta) => /\/bin\/(ffmpeg\.exe|ffprobe\.exe|[^/]+\.dll)$/.test(ruta) || /^[^/]+\/LICENSE\.txt$/.test(ruta);

async function huella(ruta) {
  const h = createHash('sha256');
  await pipeline(fs.createReadStream(ruta), h);
  return h.digest('hex');
}

async function descargar() {
  const zip = path.join(CACHE, FFMPEG.nombre);
  if (fs.existsSync(zip) && await huella(zip) === FFMPEG.sha256) return zip;
  fs.mkdirSync(CACHE, { recursive: true });
  let r;
  for (const origen of ORIGENES) {
    console.log(`Bajando ${origen}/${FFMPEG.nombre}`);
    r = await fetch(`${origen}/${FFMPEG.nombre}`).catch((e) => ({ ok: false, status: '', statusText: e.message }));
    if (r.ok) break;
  }
  if (!r.ok) throw new Error(`No se pudo bajar FFmpeg: ${r.status} ${r.statusText}`);
  const parte = `${zip}.parte`;
  await pipeline(Readable.fromWeb(r.body), fs.createWriteStream(parte));
  const obtenida = await huella(parte);
  if (obtenida !== FFMPEG.sha256) {
    fs.rmSync(parte, { force: true });
    throw new Error(`La suma de FFmpeg no coincide: se esperaba ${FFMPEG.sha256} y llegó ${obtenida}`);
  }
  fs.renameSync(parte, zip);
  return zip;
}

/** Lector mínimo de ZIP (sin ZIP64): así no hace falta ninguna herramienta del sistema. */
function extraer(zip, destino) {
  const b = fs.readFileSync(zip);
  const fin = b.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
  if (fin < 0) throw new Error('El ZIP de FFmpeg no se pudo leer');
  let p = b.readUInt32LE(fin + 16);
  const salida = [];
  for (let i = b.readUInt16LE(fin + 10); i > 0; i--) {
    const metodo = b.readUInt16LE(p + 10), comprimido = b.readUInt32LE(p + 20), tamano = b.readUInt32LE(p + 24);
    const [n, extra, comentario] = [28, 30, 32].map((d) => b.readUInt16LE(p + d));
    const local = b.readUInt32LE(p + 42);
    const ruta = b.toString('utf8', p + 46, p + 46 + n);
    p += 46 + n + extra + comentario;
    if (!necesario(ruta)) continue;
    const desde = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28);
    const datos = b.subarray(desde, desde + comprimido);
    const contenido = metodo === 0 ? datos : zlib.inflateRawSync(datos, { maxOutputLength: tamano + 1 });
    if (contenido.length !== tamano) throw new Error(`Se extrajo mal: ${ruta}`);
    const nombre = path.posix.basename(ruta);
    fs.writeFileSync(path.join(destino, nombre), contenido, { mode: 0o755 });
    salida.push(nombre);
  }
  return salida;
}

export async function preparar() {
  const marca = path.join(DESTINO, 'version.txt');
  try {
    const { sha256, archivos } = JSON.parse(fs.readFileSync(marca, 'utf8'));
    if (sha256 === FFMPEG.sha256 && archivos.every((a) => fs.existsSync(path.join(DESTINO, a)))) return DESTINO;
  } catch { /* aún no está */ }
  const zip = await descargar();
  fs.rmSync(DESTINO, { recursive: true, force: true });
  fs.mkdirSync(DESTINO, { recursive: true });
  const archivos = extraer(zip, DESTINO);
  for (const clave of ['ffmpeg.exe', 'ffprobe.exe', 'LICENSE.txt']) {
    if (!archivos.includes(clave)) throw new Error(`Falta ${clave} en el ZIP de FFmpeg`);
  }
  fs.writeFileSync(marca, JSON.stringify({ ...FFMPEG, archivos }, null, 2));
  console.log(`FFmpeg listo en ${path.relative(RAIZ, DESTINO)} (${archivos.length} archivos)`);
  return DESTINO;
}

// electron-builder (beforePack) usa la exportación por defecto.
export default async function antesDeEmpaquetar() { await preparar(); }

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  preparar().catch((e) => { console.error(e.message); process.exit(1); });
}
