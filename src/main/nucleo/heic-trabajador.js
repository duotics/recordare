// Hilo aparte: decodificar un HEIC tarda y consume memoria; aquí no congela la app y se puede matar.
import fs from 'node:fs';
import { parentPort } from 'node:worker_threads';
import exifr from 'exifr';
import libheif from 'libheif-js/wasm-bundle.js';
import { codificarJpeg, reducir } from './jpeg.js';

async function convertir({ origen, destino, lado }) {
  let datos;
  try { datos = fs.readFileSync(origen); } catch { return { fallo: 'sin-acceso' }; }
  let exif = null;
  try { exif = await exifr.parse(datos, { translateValues: false, reviveValues: false }); } catch { /* sin EXIF */ }
  let imagenes = [];
  let pixeles;
  try {
    imagenes = new libheif.HeifDecoder().decode(datos);
    const imagen = imagenes.find((i) => i.is_primary()) ?? imagenes[0];
    if (!imagen) return { fallo: 'danado' };
    const ancho = imagen.get_width(), alto = imagen.get_height();
    pixeles = await new Promise((ok) => imagen.display({ data: new Uint8ClampedArray(ancho * alto * 4).fill(255), width: ancho, height: alto }, ok));
    if (!pixeles) return { fallo: 'danado' };
  } catch {
    return { fallo: 'danado' };
  } finally {
    for (const i of imagenes) i.free();
  }
  // libheif ya entrega la imagen girada: la orientación EXIF no se vuelve a aplicar.
  const r = reducir(pixeles.data, pixeles.width, pixeles.height, lado);
  const jpeg = codificarJpeg(r.rgba, r.ancho, r.alto, 90);
  try {
    fs.writeFileSync(`${destino}.tmp`, jpeg);
    fs.renameSync(`${destino}.tmp`, destino);
  } catch { return { fallo: 'sin-acceso' }; }
  return { ancho: r.ancho, alto: r.alto, bytes: jpeg.length, fecha: exif?.DateTimeOriginal ?? exif?.CreateDate ?? null };
}

parentPort.on('message', async (trabajo) => {
  let salida;
  try { salida = await convertir(trabajo); } catch { salida = { fallo: 'formato' }; }
  parentPort.postMessage(salida);
});
