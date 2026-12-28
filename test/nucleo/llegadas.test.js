// Lo que aparece en una carpeta ya conocida: sale pronto, con su insignia, y sin romper la vuelta.
import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path'; import { test } from 'node:test';
import { banco, disponibles, jpegCon, mostrar } from './apoyo.js';

const varias = (b, n, pre) => { for (let i = 0; i < n; i++) b.crear(`${pre}/${pre}${i}.jpg`, Buffer.concat([jpegCon(), Buffer.from(`${pre}${i}`)])); };

test('la primera vez nada es «nuevo»; lo que llega después sí, hasta que se ve', async (t) => {
  const b = banco(t); varias(b, 60, 'viejas'); const n = await b.listo();
  assert.equal(disponibles(n).filter((e) => e.nueva).length, 0);
  assert.deepEqual(n.estadisticas({}).sincronizada, { en: b.reloj.ahora.toISOString(), nuevas: 60 });
  varias(b, 4, 'llegadas'); const r = await n.escanear(b.carpetas, {}); assert.equal(r.nuevas, 4);
  assert.equal(disponibles(n).filter((e) => e.nueva).length, 4);
  const vistas = mostrar(n, 64); const orden = vistas.map((e) => e.nueva);
  assert.ok(orden.lastIndexOf(true) < 16, `salen pronto: ${orden.lastIndexOf(true)}`);
  assert.equal(new Set(vistas.map((e) => e.id)).size, 64, 'dentro de la misma vuelta');
  assert.equal(disponibles(n).filter((e) => e.nueva).length, 0, 'ya vistas, dejan de serlo');
});

test('cuando llegan muchas de golpe no acaparan la pantalla', async (t) => {
  const b = banco(t); varias(b, 60, 'viejas'); const n = await b.listo(); varias(b, 40, 'llegadas'); await n.escanear(b.carpetas, {});
  const primeras = mostrar(n, 30).filter((e) => !e.nueva).length; assert.ok(primeras >= 8, `de 30, ${primeras} de las demás`);
});

test('en «primero las no vistas» también salen pronto', async (t) => {
  const b = banco(t); varias(b, 60, 'viejas'); const n = await b.listo(); varias(b, 3, 'llegadas'); await n.escanear(b.carpetas, {});
  assert.equal(mostrar(n, 14, { orden: 'nuevas' }).filter((e) => e.nueva).length, 3);
});

test('no son nuevas: las movidas de carpeta, ni las de una carpeta recién agregada o que vuelve', async (t) => {
  const b = banco(t); varias(b, 5, 'viejas'); const n = await b.listo(); const nuevas = () => disponibles(n).filter((e) => e.nueva).length;
  fs.renameSync(path.join(b.fotos, 'viejas'), path.join(b.fotos, 'renombrada')); await n.escanear(b.carpetas, {}); assert.equal(nuevas(), 0, 'movidas');
  const otra = path.join(b.dir, 'otra'); fs.mkdirSync(otra); fs.writeFileSync(path.join(otra, 'z.jpg'), jpegCon({ ancho: 40 }));
  const dos = [...b.carpetas, { ruta: otra, subcarpetas: true }]; await n.escanear(dos, {}); assert.equal(nuevas(), 0, 'carpeta agregada');
  fs.writeFileSync(path.join(otra, 'y.jpg'), jpegCon({ ancho: 48 })); await n.escanear(dos, {}); assert.equal(nuevas(), 1, 'y desde ahí sí');
});

test('un escaneo cancelado o una carpeta que no responde no convierte todo en nuevo', async (t) => {
  const b = banco(t); varias(b, 5, 'viejas'); const n = await b.abrir();
  const cortado = n.escanear(b.carpetas, {}); const bueno = n.escanear(b.carpetas, {}); assert.equal((await cortado).cancelado, true); await bueno;
  assert.equal(disponibles(n).filter((e) => e.nueva).length, 0);
  fs.renameSync(b.fotos, `${b.fotos}-fuera`); await n.escanear(b.carpetas, {}); fs.renameSync(`${b.fotos}-fuera`, b.fotos);
  b.crear('viejas/llego-despues.jpg', jpegCon({ ancho: 56 })); await n.escanear(b.carpetas, {});
  assert.deepEqual(disponibles(n).filter((e) => e.nueva).map((e) => e.nombre), ['llego-despues.jpg']);
});
