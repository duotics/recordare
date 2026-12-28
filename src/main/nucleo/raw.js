// Los RAW (DNG, ProRAW, CR2, NEF, ARW) llevan dentro una vista previa JPEG: se muestra esa, sin revelar el RAW.
import fs from 'node:fs';

const ENTRADAS = 500;
const DIRECTORIOS = 40;
const PREVIA_MAXIMA = 60 * 1024 * 1024;
export const LADO_MINIMO = 1024; // menos que esto es una miniatura

async function leer(archivo, desde, cuanto) {
  const b = Buffer.alloc(cuanto);
  const { bytesRead } = await archivo.read(b, 0, cuanto, desde);
  return b.subarray(0, bytesRead);
}

/** Medidas de un JPEG que Chromium abre (base o progresivo); null si es otra cosa, p. ej. el JPEG sin pérdida del propio RAW. */
function medidasJpeg(b) {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  for (let i = 2; i + 9 < b.length;) {
    if (b[i] !== 0xff || b[i + 1] === 0xff) { i++; continue; }
    const m = b[i + 1];
    if (m === 0x01 || (m >= 0xd0 && m <= 0xd9)) { i += 2; continue; }
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      return m <= 0xc2 && b[i + 4] === 8 ? { ancho: b.readUInt16BE(i + 7), alto: b.readUInt16BE(i + 5) } : null;
    }
    if (m === 0xda) return null;
    i += 2 + b.readUInt16BE(i + 2);
  }
  return null;
}

/** Cambia el EXIF de la vista previa por uno que solo dice cómo girarla (el suyo no siempre lo trae, o lo trae mal). */
export function orientar(jpeg, orientacion) {
  const trozos = [jpeg.subarray(0, 2)];
  if (orientacion > 1 && orientacion <= 8) {
    const app1 = Buffer.from('ffe100224578696600004d4d002a000000080001011200030000000100000000000000000000', 'hex');
    app1.writeUInt16BE(orientacion, 28);
    trozos.push(app1);
  }
  let i = 2;
  while (i + 4 <= jpeg.length && jpeg[i] === 0xff && jpeg[i + 1] >= 0xe0 && jpeg[i + 1] <= 0xfe) {
    const fin = i + 2 + jpeg.readUInt16BE(i + 2);
    if (!(jpeg[i + 1] === 0xe1 && jpeg.toString('latin1', i + 4, i + 8) === 'Exif')) trozos.push(jpeg.subarray(i, fin));
    i = fin;
  }
  trozos.push(jpeg.subarray(i));
  return Buffer.concat(trozos);
}

/** -> { jpeg, ancho, alto (ya girados) } o null si no trae una vista previa grande. */
export async function vistaPrevia(ruta) {
  const archivo = await fs.promises.open(ruta, 'r');
  try {
    const { size } = await archivo.stat();
    const cabeza = await leer(archivo, 0, 8);
    const marca = cabeza.toString('latin1', 0, 2);
    if (cabeza.length < 8 || (marca !== 'II' && marca !== 'MM')) return null;
    const le = marca === 'II';
    const u16 = (b, i) => (le ? b.readUInt16LE(i) : b.readUInt16BE(i));
    const u32 = (b, i) => (le ? b.readUInt32LE(i) : b.readUInt32BE(i));
    const pendientes = [u32(cabeza, 4)];
    const vistos = new Set();
    const candidatas = [];
    let orientacion = null;

    while (pendientes.length && vistos.size < DIRECTORIOS) {
      const en = pendientes.shift();
      if (!en || en >= size || vistos.has(en)) continue;
      vistos.add(en);
      const cuantas = u16(await leer(archivo, en, 2), 0);
      if (!cuantas || cuantas > ENTRADAS) continue;
      const b = await leer(archivo, en + 2, cuantas * 12 + 4);
      if (b.length < cuantas * 12) continue;
      const campos = new Map();
      for (let i = 0; i < cuantas * 12; i += 12) campos.set(u16(b, i), { tipo: u16(b, i + 2), n: u32(b, i + 4), i });
      const uno = (campo) => { const c = campos.get(campo); return c ? (c.tipo === 3 ? u16(b, c.i + 8) : u32(b, c.i + 8)) : null; };
      orientacion ??= uno(0x0112);
      const sub = campos.get(0x014a);
      if (sub?.n === 1) pendientes.push(u32(b, sub.i + 8));
      else if (sub && sub.n <= DIRECTORIOS) {
        const lista = await leer(archivo, u32(b, sub.i + 8), sub.n * 4);
        for (let i = 0; i + 4 <= lista.length; i += 4) pendientes.push(u32(lista, i));
      }
      if (b.length >= cuantas * 12 + 4) pendientes.push(u32(b, cuantas * 12));
      if (campos.has(0x0201)) candidatas.push([uno(0x0201), uno(0x0202)]);
      // Una sola tira comprimida con JPEG que no sea el mosaico del sensor (32803) ni su versión lineal (34892).
      if ([6, 7].includes(uno(0x0103)) && ![32803, 34892].includes(uno(0x0106)) && campos.get(0x0111)?.n === 1) candidatas.push([uno(0x0111), uno(0x0117)]);
    }

    let mejor = null;
    for (const [desde, largo] of candidatas) {
      if (!desde || !largo || largo > PREVIA_MAXIMA || desde + largo > size) continue;
      const m = medidasJpeg(await leer(archivo, desde, Math.min(largo, 256 * 1024)));
      if (m && (!mejor || m.ancho * m.alto > mejor.ancho * mejor.alto)) mejor = { ...m, desde, largo };
    }
    if (!mejor || Math.max(mejor.ancho, mejor.alto) < LADO_MINIMO) return null;
    const jpeg = await leer(archivo, mejor.desde, mejor.largo);
    const girada = orientacion >= 5 && orientacion <= 8;
    return { jpeg: orientar(jpeg, orientacion ?? 1), ancho: girada ? mejor.alto : mejor.ancho, alto: girada ? mejor.ancho : mejor.alto };
  } finally {
    await archivo.close();
  }
}
