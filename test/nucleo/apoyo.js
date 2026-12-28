// Banco de las pruebas del núcleo: carpeta temporal, reloj y azar controlados, archivos sintéticos.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { crearNucleo } from '../../src/main/nucleo/index.js';
import { codificarJpeg } from '../../src/main/nucleo/jpeg.js';

export function azarCon(semilla) {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Los primeros bytes de un JPEG: basta para escanear y para que la firma sea válida. */
export const FIRMA_JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70]);

/** JPEG de verdad, con fecha y orientación EXIF opcionales. */
export function jpegCon({ ancho = 16, alto = 8, fecha, orientacion } = {}) {
  const jpeg = codificarJpeg(new Uint8ClampedArray(ancho * alto * 4).fill(180), ancho, alto);
  if (!fecha && !orientacion) return jpeg;
  const t = Buffer.alloc(100);
  t.write('II*\0', 0, 'latin1');
  t.writeUInt32LE(8, 4);
  const entrada = (en, marca, tipo, cuantos, valor) => { t.writeUInt16LE(marca, en); t.writeUInt16LE(tipo, en + 2); t.writeUInt32LE(cuantos, en + 4); t.writeUInt32LE(valor, en + 8); };
  t.writeUInt16LE(2, 8);
  entrada(10, 0x0112, 3, 1, orientacion ?? 1);
  entrada(22, 0x8769, 4, 1, 38);
  t.writeUInt16LE(1, 38);
  entrada(40, 0x9003, 2, 20, 56);
  t.write(`${fecha ?? '0000:00:00 00:00:00'}\0`, 56, 'latin1');
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1, 0, 108]), Buffer.from('Exif\0\0', 'latin1'), t]);
  return Buffer.concat([jpeg.subarray(0, 2), app1, jpeg.subarray(2)]);
}

export function banco(t, { semilla = 1, hoy = new Date(2026, 11, 28, 12, 0, 0) } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'recordare-nucleo-'));
  const fotos = path.join(dir, 'fotos');
  fs.mkdirSync(fotos);
  const reloj = { ahora: hoy };
  const abiertos = [];
  t.after(async () => {
    for (const n of abiertos) n.cerrar();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const b = {
    dir, fotos, reloj,
    rutaBd: path.join(dir, 'datos', 'bitacora.db'),
    carpetaCache: path.join(dir, 'datos', 'cache'),
    carpetas: [{ ruta: fotos, subcarpetas: true }],
    crear(rel, contenido = FIRMA_JPG) {
      const ruta = path.join(fotos, rel);
      fs.mkdirSync(path.dirname(ruta), { recursive: true });
      fs.writeFileSync(ruta, contenido);
      return ruta;
    },
    async abrir(extra = {}) {
      const n = await crearNucleo({ rutaBd: b.rutaBd, carpetaCache: b.carpetaCache, azar: azarCon(semilla++), ahora: () => new Date(reloj.ahora), ...extra });
      abiertos.push(n);
      return n;
    },
    /** Abre y escanea de una vez. */
    async listo(extra) {
      const n = await b.abrir(extra);
      await n.escanear(b.carpetas, {});
      return n;
    },
  };
  return b;
}

export const PEDIDO = { orden: 'aleatorio', tipos: { fotos: true, videos: true }, repetir: true, evitar: [] };

export const ver = (n, e) => n.registrarVista({ id: e.id, sesion: 's', duracionMs: 1000, completa: true, plantilla: 'cine' });

/** Como la interfaz: pide de a varios, muestra uno y vuelve a pedir evitando los que ya tiene en cola. */
export function mostrar(n, cuantos, opciones = {}, cola = []) {
  const vistos = [];
  while (vistos.length < cuantos) {
    cola.push(...n.siguientes(4 - cola.length, { ...PEDIDO, ...opciones, evitar: cola.map((e) => e.id) }));
    if (!cola.length) break;
    const e = cola.shift();
    ver(n, e);
    vistos.push(e);
  }
  return vistos;
}

/** Todo lo que se puede ofrecer ahora mismo. */
export const disponibles = (n, opciones = {}) => n.siguientes(1000, { ...PEDIDO, ...opciones });
