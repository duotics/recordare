import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { test } from 'node:test';
import { fechaDeNombre } from '../../src/main/nucleo/fechas.js';
import { banco, disponibles, FIRMA_JPG, mostrar, ver, jpegCon } from './apoyo.js';

const nombres = (lista) => lista.map((e) => e.nombre).sort();

test('toma las extensiones admitidas, ignora la basura y no abre ningún archivo', async (t) => {
  const b = banco(t);
  const validos = ['a.jpg', 'b.JPEG', 'c.jfif', 'd.png', 'e.webp', 'f.gif', 'g.bmp', 'h.avif', 'i.heic', 'j.heif', 'k.mp4', 'l.m4v', 'm.mov', 'n.webm', 'o.mkv', 'Sub/p.jpg'];
  for (const n of validos) b.crear(n);
  for (const n of ['x.txt', 'x.pdf', 'sin-extension', '.oculto.jpg', '.thumbnails/t.jpg', '$RECYCLE.BIN/r.jpg', 'System Volume Information/s.jpg',
    '@eaDir/e.jpg', 'Thumbs.db', 'desktop.ini', '._a.jpg']) b.crear(n);
  const n = await b.abrir();
  const espias = [t.mock.method(fs.promises, 'open'), t.mock.method(fs.promises, 'readFile'), t.mock.method(fs, 'openSync'), t.mock.method(fs, 'readFileSync'), t.mock.method(fs, 'createReadStream')];
  const r = await n.escanear(b.carpetas, {});
  assert.deepEqual(espias.map((e) => e.mock.callCount()), [0, 0, 0, 0, 0]);
  t.mock.restoreAll();
  assert.equal(r.total, validos.length);
  assert.equal(r.nuevas, validos.length);
  assert.equal(r.errores, 0);
  assert.equal(r.cancelado, false);
  assert.deepEqual(nombres(disponibles(n)), validos.map((v) => path.basename(v)).sort());
  assert.equal(n.estadisticas({ tipos: { fotos: true, videos: true } }).videos, 5);
});

test('escaneo diferencial: nuevas, cambiadas, quitadas, y lo que vuelve conserva sus vistas', async (t) => {
  const b = banco(t);
  const a = b.crear('a.jpg'); b.crear('b.jpg'); b.crear('Viaje/c.jpg');
  const n = await b.listo();
  for (const e of disponibles(n)) ver(n, e);

  const igual = await n.escanear(b.carpetas, {});
  assert.deepEqual([igual.total, igual.nuevas, igual.cambiadas, igual.quitadas], [3, 0, 0, 0]);

  b.crear('d.jpg');
  fs.appendFileSync(a, 'más');
  fs.rmSync(path.join(b.fotos, 'Viaje'), { recursive: true });
  fs.rmSync(path.join(b.fotos, 'b.jpg'));
  const r = await n.escanear(b.carpetas, {});
  assert.deepEqual([r.total, r.nuevas, r.cambiadas, r.quitadas], [2, 1, 1, 2]);
  assert.deepEqual(nombres(disponibles(n)), ['a.jpg', 'd.jpg']);
  assert.equal(n.recientes(50).length, 1, 'recientes solo muestra lo que sigue presente');

  b.crear('Viaje/c.jpg');
  await n.escanear(b.carpetas, {});
  const c = disponibles(n).find((e) => e.nombre === 'c.jpg');
  assert.equal(c.vistas, 1);
});

test('carpetas que se solapan no duplican y «sin subcarpetas» se respeta', async (t) => {
  const b = banco(t);
  b.crear('a.jpg'); b.crear('uno/b.jpg'); b.crear('uno/dos/c.jpg');
  const n = await b.abrir();
  const uno = path.join(b.fotos, 'uno');
  let r = await n.escanear([{ ruta: uno, subcarpetas: true }, { ruta: b.fotos, subcarpetas: true }, { ruta: b.fotos + path.sep, subcarpetas: true }], {});
  assert.equal(r.total, 3);
  r = await n.escanear([{ ruta: b.fotos, subcarpetas: false }, { ruta: uno, subcarpetas: false }], {});
  assert.deepEqual(nombres(disponibles(n)), ['a.jpg', 'b.jpg']);
  r = await n.escanear([{ ruta: b.fotos, subcarpetas: false }, { ruta: uno, subcarpetas: true }], {});
  assert.equal(r.total, 3);
});

test('quitar una carpeta de los ajustes la saca de la presentación sin perder su historial', async (t) => {
  const b = banco(t);
  b.crear('uno/a.jpg'); b.crear('dos/b.jpg'); b.crear('uno-mas/c.jpg');
  const carpeta = (n) => ({ ruta: path.join(b.fotos, n), subcarpetas: true });
  const n = await b.abrir();
  await n.escanear([carpeta('uno'), carpeta('dos'), carpeta('uno-mas')], {});
  for (const e of disponibles(n)) ver(n, e);
  const quitar = await n.escanear([carpeta('uno')], {});
  assert.equal(quitar.quitadas, 0, 'sacarlas de los ajustes no es borrarlas del disco');
  assert.deepEqual(nombres(disponibles(n)), ['a.jpg']);
  assert.equal(n.recientes(10).length, 1);
  await n.escanear([], {});
  assert.deepEqual(disponibles(n), []);
  await n.escanear([carpeta('dos')], {});
  assert.equal(disponibles(n)[0].vistas, 1);
});

test('disco desconectado: no se quita nada, no se ofrece y al volver sigue igual', async (t) => {
  const b = banco(t);
  b.crear('a.jpg'); b.crear('x/b.jpg');
  const n = await b.listo();
  for (const e of disponibles(n)) ver(n, e);
  fs.renameSync(b.fotos, `${b.fotos}-fuera`);
  const r = await n.escanear(b.carpetas, {});
  assert.deepEqual([r.quitadas, r.errores, r.total], [0, 1, 2]);
  assert.deepEqual(disponibles(n), []);
  assert.equal(n.problematicos(10).length, 0);
  assert.equal(n.estadisticas({}).total, 2);

  fs.renameSync(`${b.fotos}-fuera`, b.fotos);
  await n.escanear(b.carpetas, {});
  assert.equal(disponibles(n).length, 2);
  assert.ok(disponibles(n).every((e) => e.vistas === 1));
});

test('un enlace que forma bucle no hace recorrer sin fin ni duplica', async (t) => {
  const b = banco(t);
  b.crear('uno/a.jpg');
  const fuera = path.join(b.dir, 'fuera');
  fs.mkdirSync(fuera);
  fs.writeFileSync(path.join(fuera, 'z.jpg'), FIRMA_JPG);
  const enlace = (destino, donde) => fs.symlinkSync(destino, donde, 'junction');
  enlace(b.fotos, path.join(b.fotos, 'uno', 'arriba'));
  enlace(b.dir, path.join(b.fotos, 'todo'));
  enlace(fuera, path.join(b.fotos, 'fuera'));
  enlace(path.join(b.fotos, 'uno'), path.join(fuera, 'regreso'));
  const n = await b.abrir();
  const r = await n.escanear(b.carpetas, {});
  assert.equal(r.total, 2);
});

test('una segunda llamada cancela la anterior y el progreso se avisa como mucho 5 veces por segundo', async (t) => {
  const b = banco(t);
  for (let i = 0; i < 40; i++) for (let j = 0; j < 5; j++) b.crear(`c${i}/${j}.jpg`);
  const n = await b.abrir();
  const avisos = [];
  const inicio = Date.now();
  const primera = n.escanear(b.carpetas, { alProgreso: (p) => avisos.push({ ...p, t: Date.now() }) });
  const segunda = n.escanear(b.carpetas, {});
  assert.equal((await primera).cancelado, true);
  const r = await segunda;
  assert.deepEqual([r.cancelado, r.total], [false, 200]);
  await n.escanear(b.carpetas, { alProgreso: (p) => avisos.push({ ...p, t: Date.now() }) });
  assert.ok(avisos.length >= 1 && avisos.length <= 1 + Math.floor((Date.now() - inicio) / 200));
  assert.match(avisos[0].carpeta, /^(fotos|c\d+)$/);
  assert.equal(typeof avisos[0].encontradas, 'number');
});

test('un oyente de progreso que falla no detiene el escaneo, y cerrar a mitad no lanza', async (t) => {
  const b = banco(t);
  for (let i = 0; i < 30; i++) b.crear(`c${i}/a.jpg`);
  const n = await b.abrir();
  const r = await n.escanear(b.carpetas, { alProgreso: () => { throw new Error('oyente roto'); } });
  assert.equal(r.total, 30);
  const pendiente = n.escanear(b.carpetas, {});
  n.cerrar();
  assert.equal((await pendiente).cancelado, true);
});

test('nombres con ñ, #, % y < se guardan, se sirven y se ven', async (t) => {
  const b = banco(t);
  const nombre = process.platform === 'win32' ? 'ñandú & niños #1 100%.jpg' : 'ñandú & <b>niños</b> #1 100%.jpg'.replace('</b>', '<b>');
  const carpeta = 'Año #2 100% [x] _ %';
  const ruta = b.crear(`${carpeta}/${nombre}`, jpegCon());
  const n = await b.listo();
  const [e] = mostrar(n, 1);
  assert.equal(e.nombre, nombre);
  assert.equal(e.carpeta, carpeta);
  assert.equal(e.url, `medio://archivo/${e.id}`);
  assert.equal(n.rutaDe(e.id), ruta);
  assert.equal((await n.preparar(e.id)).nombre, nombre);
  assert.equal(n.archivoServible(e.id).ruta, ruta);
  await n.escanear([{ ruta: path.join(b.fotos, carpeta), subcarpetas: true }], {});
  assert.equal(disponibles(n).length, 1);
});

test('fecha provisional desde el nombre, solo si es una fecha real', () => {
  const hoy = new Date(2026, 11, 28);
  const casos = {
    'IMG_20240810_152200.jpg': '2024-08-10T15:22:00',
    'IMG-20240810-WA0001.jpg': '2024-08-10T12:00:00',
    'PXL_20240810_152200123.jpg': '2024-08-10T15:22:00',
    'Screenshot_20240810-152200_Chrome.png': '2024-08-10T15:22:00',
    'Screenshot_2024-08-10-15-22-00.png': '2024-08-10T15:22:00',
    '2024-08-10 15.22.00.jpg': '2024-08-10T15:22:00',
    'WhatsApp Image 2024-08-10 at 15.22.00.jpeg': '2024-08-10T15:22:00',
    'VID_20240229.mp4': '2024-02-29T12:00:00',
    'IMG_20230229_100000.jpg': null,
    'IMG_20241399.jpg': null,
    'IMG_20990101.jpg': null,
    '920240810123456789.jpg': null,
    'DSC_0001.jpg': null,
  };
  for (const [nombre, fecha] of Object.entries(casos)) assert.equal(fechaDeNombre(nombre, hoy), fecha, nombre);
});

test('sin fecha en el nombre, la de modificación ordena pero no se enseña', async (t) => {
  const b = banco(t);
  const ruta = b.crear('DSC_0001.jpg');
  const fecha = new Date(2019, 4, 6, 7, 8, 9);
  fs.utimesSync(ruta, fecha, fecha);
  const n = await b.listo();
  assert.equal(disponibles(n)[0].tomada, null);
  const bd = new DatabaseSync(b.rutaBd);
  assert.equal(bd.prepare('SELECT tomada FROM archivos').get().tomada, '2019-05-06T07:08:09');
  bd.close();
});

test('una unidad que no resuelve rutas reales (nube, virtual) se escanea igual', async (t) => {
  const b = banco(t);
  b.crear('uno/a.jpg');
  const n = await b.abrir();
  t.mock.method(fs.promises, 'realpath', async () => { throw Object.assign(new Error('no sabe'), { code: 'EISDIR' }); });
  const r = await n.escanear(b.carpetas, {});
  assert.deepEqual([r.total, r.errores], [1, 0]);
  assert.equal((await n.listarMusica(b.fotos)).length, 0);
});
