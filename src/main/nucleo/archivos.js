// Qué es cada archivo: extensiones, nombres ignorados, claves de ruta y formato según sus primeros bytes.
import path from 'node:path';

export const RAW = ['dng', 'cr2', 'nef', 'arw'];
const FOTOS = ['jpg', 'jpeg', 'jfif', 'png', 'webp', 'gif', 'bmp', 'avif', 'heic', 'heif', 'tif', 'tiff', ...RAW];
// Ni .ts (TypeScript) ni .vob (trozos de un DVD).
const VIDEOS = ['mp4', 'm4v', 'mov', 'webm', 'mkv', 'avi', 'divx', 'wmv', 'asf', 'mpg', 'mpeg', 'm2v', 'mod', 'mts', 'm2ts', 'tod', '3gp', '3g2', 'flv', 'dv', 'ogv'];
const MUSICA = ['mp3', 'm4a', 'aac', 'flac', 'ogg', 'opus', 'wav'];
const MIME = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', jfif: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
  bmp: 'image/bmp', avif: 'image/avif', heic: 'image/heic', heif: 'image/heif',
  // Chromium no abre «video/quicktime», pero sí el mismo contenido anunciado como mp4.
  mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/mp4', webm: 'video/webm', mkv: 'video/webm', '3gp': 'video/mp4', '3g2': 'video/mp4',
  avi: 'video/x-msvideo', divx: 'video/x-msvideo', wmv: 'video/x-ms-wmv', asf: 'video/x-ms-wmv', flv: 'video/x-flv', ogv: 'video/ogg', dv: 'video/dv',
  mpg: 'video/mpeg', mpeg: 'video/mpeg', m2v: 'video/mpeg', mod: 'video/mpeg', mts: 'video/mp2t', m2ts: 'video/mp2t', tod: 'video/mp2t',
  tif: 'image/tiff', tiff: 'image/tiff', dng: 'image/tiff', cr2: 'image/tiff', nef: 'image/tiff', arw: 'image/tiff',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac', ogg: 'audio/ogg', opus: 'audio/ogg', wav: 'audio/wav',
};
const IGNORADOS = new Set(['$recycle.bin', 'system volume information', 'thumbs.db', 'desktop.ini', '@eadir', '.thumbnails']);

export const extension = (nombre) => path.extname(nombre).slice(1).toLowerCase();
export const tipoDe = (nombre) => (FOTOS.includes(extension(nombre)) ? 'foto' : VIDEOS.includes(extension(nombre)) ? 'video' : null);
export const esMusica = (nombre) => MUSICA.includes(extension(nombre));
export const mimeDe = (nombre) => MIME[extension(nombre)] ?? 'application/octet-stream';
export const ignorado = (nombre) => nombre.startsWith('.') || IGNORADOS.has(nombre.toLowerCase());

const sinBarraFinal = (r) => r.replace(/[\\/]+$/, '');
export const crearClave = (plataforma) => (ruta) => {
  const limpia = sinBarraFinal(ruta);
  return plataforma === 'win32' ? limpia.toLowerCase() : limpia;
};
/** Condición SQL «el directorio es esta carpeta o está dentro de ella». */
export function dentroDe(clave, recursiva = true) {
  if (!recursiva) return { sql: 'dir = ?', datos: [clave] };
  const fin = String.fromCharCode(path.sep.charCodeAt(0) + 1);
  return { sql: '(dir = ? OR (dir >= ? AND dir < ?))', datos: [clave, clave + path.sep, clave + fin] };
}

const texto = (b, i, n) => b.toString('latin1', i, i + n);
const HEIF = ['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'hevm', 'hevs', 'mif1', 'msf1'];

/** Formato según los primeros bytes; null si no corresponde a ninguna imagen ni video conocidos. */
export function identificar(b, nombre) {
  if (b.length < 4) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (texto(b, 0, 8) === '\x89PNG\r\n\x1a\n') return 'image/png';
  if (texto(b, 0, 6) === 'GIF87a' || texto(b, 0, 6) === 'GIF89a') return 'image/gif';
  if (texto(b, 0, 4) === 'RIFF') return texto(b, 8, 4) === 'WEBP' ? 'image/webp' : texto(b, 8, 4) === 'AVI ' ? 'video/x-msvideo' : null;
  if (texto(b, 0, 2) === 'BM' && b.length >= 26 && b.readUInt32LE(6) === 0) return 'image/bmp';
  if (texto(b, 0, 4) === 'II*\0' || texto(b, 0, 4) === 'MM\0*') return 'image/tiff';
  const caja = texto(b, 4, 4);
  if (caja === 'ftyp') {
    const fin = Math.min(b.readUInt32BE(0), b.length);
    const marcas = [texto(b, 8, 4)];
    for (let i = 16; i + 4 <= fin; i += 4) marcas.push(texto(b, i, 4));
    if (marcas.includes('avif') || marcas.includes('avis')) return 'image/avif';
    if (HEIF.includes(marcas[0]) && (marcas[0] !== 'msf1' || /\.hei[cf]$/i.test(nombre))) return 'image/heic';
    return mimeDe(nombre).startsWith('video/') ? mimeDe(nombre) : 'video/mp4';
  }
  if (['moov', 'mdat', 'wide', 'free', 'skip', 'pnot'].includes(caja)) return 'video/mp4';
  if (b.readUInt32BE(0) === 0x1a45dfa3) return 'video/webm';
  if (b.readUInt32BE(0) === 0x3026b275) return 'video/x-ms-wmv';
  if (b.readUInt32BE(0) === 0x000001ba || b.readUInt32BE(0) === 0x000001b3) return 'video/mpeg';
  if (texto(b, 0, 3) === 'FLV') return 'video/x-flv';
  if (texto(b, 0, 4) === 'OggS') return 'video/ogg';
  if (b[0] === 0x1f && b[1] === 0x07 && b[2] === 0x00) return 'video/dv';
  // MPEG-TS: un paquete cada 188 bytes; en AVCHD (.mts) cada uno lleva 4 bytes delante.
  if ((b[0] === 0x47 && b[188] === 0x47) || (b[4] === 0x47 && b[196] === 0x47)) return 'video/mp2t';
  return null;
}

/** Ancho y alto leídos de la cabecera (sin rotación EXIF); null si no se encuentran. */
export function medidas(b, mime) {
  try {
    if (mime === 'image/png') return { ancho: b.readUInt32BE(16), alto: b.readUInt32BE(20) };
    if (mime === 'image/gif') return { ancho: b.readUInt16LE(6), alto: b.readUInt16LE(8) };
    if (mime === 'image/bmp') {
      return b.readUInt32LE(14) === 12
        ? { ancho: b.readUInt16LE(18), alto: b.readUInt16LE(20) }
        : { ancho: b.readInt32LE(18), alto: Math.abs(b.readInt32LE(22)) };
    }
    if (mime === 'image/webp') {
      const tipo = texto(b, 12, 4);
      if (tipo === 'VP8 ') return { ancho: b.readUInt16LE(26) & 0x3fff, alto: b.readUInt16LE(28) & 0x3fff };
      if (tipo === 'VP8L') { const n = b.readUInt32LE(21); return { ancho: (n & 0x3fff) + 1, alto: ((n >>> 14) & 0x3fff) + 1 }; }
      if (tipo === 'VP8X') return { ancho: b.readUIntLE(24, 3) + 1, alto: b.readUIntLE(27, 3) + 1 };
    }
    if (mime === 'image/jpeg') {
      for (let i = 2; i + 9 < b.length;) {
        if (b[i] !== 0xff || b[i + 1] === 0xff) { i++; continue; }
        const m = b[i + 1];
        if (m === 0x01 || (m >= 0xd0 && m <= 0xd9)) { i += 2; continue; }
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { ancho: b.readUInt16BE(i + 7), alto: b.readUInt16BE(i + 5) };
        if (m === 0xda) break;
        i += 2 + b.readUInt16BE(i + 2);
      }
    }
    if (mime === 'image/avif') {
      let mejor = null;
      for (let i = b.indexOf('ispe'); i >= 0; i = b.indexOf('ispe', i + 4)) {
        const ancho = b.readUInt32BE(i + 8), alto = b.readUInt32BE(i + 12);
        if (!mejor || ancho * alto > mejor.ancho * mejor.alto) mejor = { ancho, alto };
      }
      return mejor;
    }
  } catch { /* cabecera incompleta */ }
  return null;
}
