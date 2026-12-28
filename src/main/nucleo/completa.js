// ¿La foto llegó entera? Chromium muestra a medias una imagen cortada (el resto sale gris), así que se comprueba el cierre del archivo.
import fs from 'node:fs';

const COLA = 64 * 1024;
const FIN_JPEG = Buffer.from([0xff, 0xd9]); // dentro de los datos comprimidos nunca aparece: 0xFF va seguido de 0x00
const FIN_PNG = Buffer.from('IEND', 'latin1');

/** Dónde empiezan los datos comprimidos: antes puede haber una miniatura EXIF con su propio cierre. */
function inicioDatosJpeg(b) {
  for (let i = 2; i + 4 <= b.length;) {
    if (b[i] !== 0xff) return -1;
    const m = b[i + 1];
    if (m === 0xff) { i++; continue; }
    if (m === 0xda) return i + 2 + b.readUInt16BE(i + 2);
    i += m === 0x01 || (m >= 0xd0 && m <= 0xd9) ? 2 : 2 + b.readUInt16BE(i + 2);
  }
  return -1;
}

async function contiene(ruta, desde, marca) {
  let resto = Buffer.alloc(0);
  for await (const trozo of fs.createReadStream(ruta, { start: desde, highWaterMark: 1024 * 1024 })) {
    const b = Buffer.concat([resto, trozo]);
    if (b.includes(marca)) return true;
    resto = b.subarray(-(marca.length - 1));
  }
  return false;
}

/** false solo si se sabe que está cortada; ante la duda, true. */
export async function estaCompleta({ ruta, cabecera, tamano, mime }) {
  if (mime === 'image/webp') return cabecera.length < 12 || cabecera.readUInt32LE(4) + 8 <= tamano + 1;
  let desde, marca;
  if (mime === 'image/png') { desde = 8; marca = FIN_PNG; }
  else if (mime === 'image/jpeg') {
    desde = inicioDatosJpeg(cabecera); marca = FIN_JPEG;
    if (desde < 0) return cabecera.length < tamano; // sin datos de imagen: cortada, salvo que la cabecera siga más allá de lo leído
    if (desde >= tamano) return false;
  } else return true;
  const cerca = Math.max(desde, tamano - COLA);
  return (await contiene(ruta, cerca, marca)) || (cerca > desde && contiene(ruta, desde, marca));
}
