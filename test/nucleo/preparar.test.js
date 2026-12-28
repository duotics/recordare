import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { medidas } from '../../src/main/nucleo/archivos.js';
import { banco, disponibles, FIRMA_JPG, jpegCon, mostrar, ver } from './apoyo.js';

const HEIC = fs.readFileSync(fileURLToPath(new URL('./muestra.heic', import.meta.url))); // 96x64 girada 90°, 2019-03-04
const porNombre = (n, nombre) => disponibles(n).find((e) => e.nombre === nombre);
const basura = (n) => { const b = randomBytes(n); b[0] = 0x38; return b; };

test('los dañados evidentes se apartan al prepararlos; el resto pasa a la interfaz', async (t) => {
  const b = banco(t);
  const buena = jpegCon({ ancho: 64, alto: 48 });
  const video = Buffer.concat([Buffer.from([0, 0, 0, 32]), Buffer.from('ftypisom'), Buffer.alloc(2000)]);
  const webm = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(2000)]);
  const malos = {
    'vacia.jpg': Buffer.alloc(0), 'vacio.mp4': Buffer.alloc(0), 'texto.jpg': 'esto no es una foto', 'basura.png': basura(40000),
    'basura.mp4': basura(80000), 'basura.webm': basura(80000), 'falsa.heic': Buffer.concat([Buffer.from('\0\0\0\x18ftypheic', 'latin1'), randomBytes(9000)]),
    'truncada.jpg': buena.subarray(0, buena.length - 40), 'solo-cabecera.jpg': buena.subarray(0, 200),
  };
  // Videos con cabecera correcta pero incompletos: solo se nota al reproducirlos, y eso lo hace la interfaz.
  const dudosos = { 'cortado.mp4': video, 'cortado.webm': webm };
  for (const [nombre, datos] of Object.entries({ ...malos, ...dudosos, 'sana.jpg': buena })) b.crear(nombre, datos);
  const n = await b.listo();
  const resultados = {};
  for (const e of disponibles(n)) resultados[e.nombre] = await n.preparar(e.id);
  for (const nombre of Object.keys(malos)) assert.equal(resultados[nombre], null, nombre);
  for (const nombre of [...Object.keys(dudosos), 'sana.jpg']) assert.ok(resultados[nombre], nombre);
  const apartados = n.problematicos(100);
  assert.deepEqual(apartados.map((p) => p.nombre).sort(), Object.keys(malos).sort());
  assert.ok(apartados.every((p) => p.motivo === 'danado' && p.detalle && p.desde && p.intentos === 1));
  assert.equal(disponibles(n).length, 3);
  const s = n.estadisticas({});
  assert.deepEqual([s.problematicos, s.vuelta.pendientes], [9, 3]);
});

test('lee la fecha EXIF y las medidas ya giradas', async (t) => {
  const b = banco(t);
  b.crear('IMG_20240101_000000.jpg', jpegCon({ ancho: 40, alto: 24, fecha: '2021:07:15 18:30:05', orientacion: 6 }));
  b.crear('rara.jpg', jpegCon({ ancho: 40, alto: 24, fecha: '0000:00:00 00:00:00' }));
  b.crear('foto.png', Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n\0\0\0\rIHDR', 'latin1'), Buffer.from([0, 0, 1, 44, 0, 0, 0, 200]), Buffer.alloc(20), Buffer.from('\0\0\0\0IEND\xae\x42\x60\x82', 'latin1')]));
  b.crear('clip_20200202.mp4', Buffer.concat([Buffer.from([0, 0, 0, 32]), Buffer.from('ftypisom'), Buffer.alloc(200)]));
  const n = await b.listo();
  const uno = await n.preparar(porNombre(n, 'IMG_20240101_000000.jpg').id);
  assert.deepEqual([uno.tomada, uno.ancho, uno.alto], ['2021-07-15T18:30:05', 24, 40]);
  const rara = porNombre(n, 'rara.jpg');
  assert.equal((await n.preparar(rara.id)).tomada, rara.tomada);
  const png = await n.preparar(porNombre(n, 'foto.png').id);
  assert.deepEqual([png.ancho, png.alto], [300, 200]);
  const clip = await n.preparar(porNombre(n, 'clip_20200202.mp4').id);
  assert.deepEqual([clip.tipo, clip.ancho, clip.tomada], ['video', null, '2020-02-02T12:00:00']);
  assert.equal(n.archivoServible(clip.id).mime, 'video/mp4');
});

test('HEIC: se convierte a JPEG en la caché, girado una sola vez y con su fecha', async (t) => {
  const b = banco(t);
  const original = b.crear('foto.heic', HEIC);
  b.crear('en-realidad-jpg.heic', jpegCon());
  const n = await b.listo();
  const id = porNombre(n, 'foto.heic').id;
  assert.equal(n.archivoServible(id), null, 'sin preparar no hay qué servir');
  const e = await n.preparar(id);
  assert.deepEqual([e.ancho, e.alto, e.tomada], [64, 96, '2019-03-04T05:06:07']);
  const s = n.archivoServible(id);
  assert.equal(s.mime, 'image/jpeg');
  assert.equal(path.dirname(s.ruta), b.carpetaCache);
  const jpeg = fs.readFileSync(s.ruta);
  assert.deepEqual(medidas(jpeg, 'image/jpeg'), { ancho: 64, alto: 96 });
  assert.equal(jpeg.readUInt16BE(jpeg.length - 2), 0xffd9);
  const antes = fs.statSync(s.ruta).ino;
  await n.preparar(id);
  assert.equal(fs.statSync(s.ruta).ino, antes, 'no se vuelve a convertir');
  assert.deepEqual(fs.readFileSync(original), HEIC, 'el original no se toca');

  const otro = porNombre(n, 'en-realidad-jpg.heic').id;
  assert.ok(await n.preparar(otro));
  assert.equal(n.archivoServible(otro).mime, 'image/jpeg');

  // Si la copia desaparece, un aviso de la interfaz no condena al original.
  fs.rmSync(s.ruta);
  assert.equal(n.archivoServible(id), null);
  n.reportarProblema(id, { motivo: 'danado' });
  assert.equal(n.problematicos(10).length, 0);
  b.reloj.ahora = new Date(b.reloj.ahora.getTime() + 11 * 60_000);
  assert.ok(await n.preparar(id));
  assert.ok(n.archivoServible(id));
});

test('la caché tiene tope y borra lo que menos se usó', async (t) => {
  const b = banco(t);
  for (const x of ['a', 'b', 'c']) b.crear(`${x}.heic`, Buffer.concat([HEIC, Buffer.from(x)]));
  let n = await b.listo();
  const id = (x) => porNombre(n, `${x}.heic`).id;
  await n.preparar(id('a'));
  const peso = fs.statSync(n.archivoServible(id('a')).ruta).size;
  n.cerrar();
  n = await b.abrir({ topeCacheBytes: peso * 2 });
  const tras = async (x) => { b.reloj.ahora = new Date(b.reloj.ahora.getTime() + 60_000); await n.preparar(id(x)); };
  const hay = () => ['a', 'b', 'c'].filter((x) => n.archivoServible(id(x)));
  await tras('b');
  await tras('a'); // «a» vuelve a ser la más reciente
  await tras('c');
  assert.deepEqual(hay(), ['a', 'c']);
  assert.equal(fs.readdirSync(b.carpetaCache).length, 2);
});

test('un conversor colgado se corta, se reemplaza y no detiene nada', async (t) => {
  const b = banco(t);
  b.crear('cuelga.heic', HEIC);
  const guion = path.join(b.dir, 'colgado.mjs');
  fs.writeFileSync(guion, "import { parentPort } from 'node:worker_threads'; parentPort.on('message', () => { for (;;); });");
  b.crear('b.heic', Buffer.concat([HEIC, Buffer.from('b')]));
  const n = await b.listo({ limiteMs: 300, guionHeic: guion });
  const a = porNombre(n, 'cuelga.heic');
  const otro = porNombre(n, 'b.heic');
  const inicio = Date.now();
  assert.deepEqual(await Promise.all([n.preparar(a.id), n.preparar(otro.id)]), [null, null]);
  assert.ok(Date.now() - inicio < 3000);
  assert.equal(n.problematicos(10).length, 0, 'al primer «tiempo» solo se salta');
  await n.preparar(a.id);
  await n.preparar(a.id);
  assert.deepEqual(n.problematicos(10).map((p) => [p.nombre, p.motivo, p.intentos]), [['cuelga.heic', 'tiempo', 3]]);
});

test('un conversor que se cae aparta por formato', async (t) => {
  const b = banco(t);
  b.crear('a.heic', HEIC);
  const guion = path.join(b.dir, 'caido.mjs');
  fs.writeFileSync(guion, "import { parentPort } from 'node:worker_threads'; parentPort.on('message', () => { throw new Error('boom'); });");
  const n = await b.listo({ guionHeic: guion });
  assert.equal(await n.preparar(disponibles(n)[0].id), null);
  assert.equal(n.problematicos(10)[0].motivo, 'formato');
});

test('sin acceso: nunca se aparta, se salta 10 minutos y vuelve', async (t) => {
  const b = banco(t);
  b.crear('a.jpg', jpegCon()); b.crear('b.jpg', jpegCon());
  const n = await b.listo();
  const a = porNombre(n, 'a.jpg');
  fs.rmSync(n.rutaDe(a.id));
  for (let i = 0; i < 5; i++) assert.equal(await n.preparar(a.id), null);
  assert.equal(n.problematicos(10).length, 0);
  assert.deepEqual(disponibles(n).map((e) => e.nombre), ['b.jpg']);
  assert.ok(mostrar(n, 5).every((e) => e.nombre === 'b.jpg'), 'la presentación sigue');
  b.reloj.ahora = new Date(b.reloj.ahora.getTime() + 9 * 60_000);
  assert.equal(disponibles(n).length, 1);
  b.reloj.ahora = new Date(b.reloj.ahora.getTime() + 2 * 60_000);
  assert.equal(disponibles(n).length, 2);
});

test('disco desconectado al preparar: se aparca toda la carpeta, no archivo por archivo', async (t) => {
  const b = banco(t);
  for (let i = 0; i < 6; i++) b.crear(`x${i % 2}/f${i}.jpg`, jpegCon());
  const n = await b.listo();
  const [e] = disponibles(n);
  fs.renameSync(b.fotos, `${b.fotos}-fuera`);
  assert.equal(await n.preparar(e.id), null);
  assert.deepEqual(disponibles(n), []);
  assert.equal(n.problematicos(10).length, 0);
});

test('avisos de la interfaz: formato aparta ya, tiempo al tercero, y lo que no se puede leer nunca', async (t) => {
  const b = banco(t);
  for (const x of ['a', 'b', 'c', 'd']) b.crear(`${x}.jpg`, jpegCon());
  const n = await b.listo();
  const [a, c, d, e] = ['a', 'b', 'c', 'd'].map((x) => porNombre(n, `${x}.jpg`));
  n.reportarProblema(a.id, { motivo: 'formato', detalle: 'códec' });
  n.reportarProblema(c.id, { motivo: 'tiempo' });
  n.reportarProblema(c.id, { motivo: 'tiempo' });
  assert.deepEqual(n.problematicos(10).map((p) => p.id), [a.id]);
  ver(n, c); // si al final se vio, la cuenta empieza de nuevo
  n.reportarProblema(c.id, { motivo: 'tiempo' });
  n.reportarProblema(c.id, { motivo: 'tiempo' });
  assert.equal(n.problematicos(10).length, 1);
  n.reportarProblema(c.id, { motivo: 'tiempo' });
  assert.equal(n.problematicos(10).length, 2);
  fs.rmSync(n.rutaDe(d.id));
  n.reportarProblema(d.id, { motivo: 'danado' });
  n.reportarProblema(e.id, { motivo: 'sin-acceso' });
  assert.equal(n.problematicos(10).length, 2);
  assert.deepEqual(disponibles(n), []);
  n.reportarProblema(12345, { motivo: 'danado' });

  assert.equal(n.reintentar([a.id, e.id]), 1);
  assert.equal(n.reintentar('todos'), 1);
  assert.equal(n.problematicos(10).length, 0);
});

test('si el archivo cambia, deja de estar apartado', async (t) => {
  const b = banco(t);
  const ruta = b.crear('a.jpg', 'roto'); b.crear('b.jpg', 'roto');
  const n = await b.listo();
  for (const e of disponibles(n)) await n.preparar(e.id);
  assert.equal(n.problematicos(10).length, 2);
  fs.writeFileSync(ruta, FIRMA_JPG);
  const r = await n.escanear(b.carpetas, {});
  assert.equal(r.cambiadas, 1);
  assert.deepEqual(n.problematicos(10).map((p) => p.nombre), ['b.jpg']);
  assert.deepEqual(disponibles(n).map((e) => e.nombre), ['a.jpg']);
});

test('preparar y servir nunca lanzan', async (t) => {
  const b = banco(t);
  b.crear('a.jpg', jpegCon());
  const n = await b.listo();
  assert.equal(await n.preparar(999), null);
  assert.equal(n.archivoServible(999), null);
  assert.equal(n.rutaDe(999), null);
  const [e] = disponibles(n);
  const pendiente = n.preparar(e.id);
  n.cerrar();
  assert.equal(await pendiente, null);
});

test('foto de la nube que se corta a media descarga: se salta, pero no se aparta como dañada', async (t) => {
  const b = banco(t);
  b.crear('nube.jpg', jpegCon()); b.crear('rota.jpg', jpegCon());
  const n = await b.abrir({ leerEntero: async (ruta) => { if (ruta.endsWith('nube.jpg')) throw Object.assign(new Error('EIO'), { code: 'EIO' }); } });
  await n.escanear(b.carpetas, {});
  const ids = Object.fromEntries(n.siguientes(2, {}).map((e) => [e.nombre, e.id]));
  for (const id of Object.values(ids)) n.reportarProblema(id, { motivo: 'danado', detalle: 'no decodifica' });
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(n.problematicos(9).map((e) => e.nombre), ['rota.jpg']);
  assert.deepEqual(n.siguientes(2, {}), []);
  b.reloj.ahora = new Date(b.reloj.ahora.getTime() + 11 * 60_000);
  assert.deepEqual(n.siguientes(1, {}).map((e) => e.nombre), ['nube.jpg']);
});
