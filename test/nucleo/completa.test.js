// Fotos cortadas: ni mostrarlas a medias, ni apartar por error una sana.
import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path'; import { test } from 'node:test';
import { estaCompleta } from '../../src/main/nucleo/completa.js'; import { banco, jpegCon } from './apoyo.js';
const CABECERA = 512 * 1024;
const conMiniatura = (jpeg, relleno = 0) => { // APP1 con un JPEG chico dentro (trae su propio cierre)
  const dentro = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), jpegCon(), Buffer.alloc(relleno)]); const largo = Buffer.alloc(2); largo.writeUInt16BE(dentro.length + 2);
  return Buffer.concat([jpeg.subarray(0, 2), Buffer.from([0xff, 0xe1]), largo, dentro, jpeg.subarray(2)]);
};
const png = (cola) => Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), Buffer.alloc(3000, 7), cola]);
const webp = (declarado, real) => { const b = Buffer.alloc(real, 1); b.write('RIFF', 0, 'latin1'); b.writeUInt32LE(declarado - 8, 4); b.write('WEBP', 8, 'latin1'); return b; };

test('distingue las fotos enteras de las cortadas', async (t) => {
  const b = banco(t); const grande = jpegCon({ ancho: 900, alto: 700 });
  const casos = {
    enteras: { normal: grande, 'con miniatura': conMiniatura(grande), 'con datos extra al final (video de Samsung)': Buffer.concat([grande, Buffer.alloc(300_000, 3)]), 'cabecera más larga que lo leído': Buffer.concat([grande.subarray(0, 2), ...Array.from({ length: 9 }, () => { const s = Buffer.alloc(65_002, 5); s[0] = 0xff; s[1] = 0xe2; s.writeUInt16BE(65_000, 2); return s; }), grande.subarray(2)]) },
    cortadas: { 'a la mitad': grande.subarray(0, grande.length >> 1), 'sin los dos últimos bytes': grande.subarray(0, -2), 'cortada, con miniatura entera': conMiniatura(grande).subarray(0, 1500), 'solo cabecera': grande.subarray(0, 200) },
  };
  for (const [tipo, lista] of Object.entries(casos)) for (const [nombre, datos] of Object.entries(lista)) {
    const ruta = path.join(b.dir, 'x.jpg'); fs.writeFileSync(ruta, datos);
    assert.equal(Boolean(await estaCompleta({ ruta, cabecera: datos.subarray(0, CABECERA), tamano: datos.length, mime: 'image/jpeg' })), tipo === 'enteras', `${tipo}: ${nombre}`);
  }
  for (const [mime, datos, bien] of [['image/png', png(Buffer.from('IEND\xae\x42\x60\x82', 'latin1')), true], ['image/png', png(Buffer.alloc(0)), false], ['image/webp', webp(5000, 5000), true], ['image/webp', webp(5000, 3000), false], ['image/webp', webp(5001, 5000), true], ['image/gif', Buffer.from('GIF89a'), true]]) {
    const ruta = path.join(b.dir, 'y'); fs.writeFileSync(ruta, datos);
    assert.equal(Boolean(await estaCompleta({ ruta, cabecera: datos.subarray(0, CABECERA), tamano: datos.length, mime })), bien, mime);
  }
});
