import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { banco, disponibles, mostrar } from './apoyo.js';

const apartadas = (b) => fs.readdirSync(path.dirname(b.rutaBd)).filter((f) => f.startsWith('bitacora.db.danada-'));

test('una base dañada se aparta y se empieza otra', async (t) => {
  const b = banco(t);
  b.crear('a.jpg');
  fs.mkdirSync(path.dirname(b.rutaBd), { recursive: true });
  fs.writeFileSync(b.rutaBd, 'esto no es una base de datos '.repeat(500));
  const n = await b.listo();
  assert.equal(disponibles(n).length, 1);
  assert.equal(apartadas(b).length, 1);
  assert.match(fs.readFileSync(path.join(path.dirname(b.rutaBd), apartadas(b)[0]), 'utf8'), /^esto no es/);
});

test('dañada por dentro (cabecera buena, páginas rotas) también', async (t) => {
  const b = banco(t);
  for (let i = 0; i < 300; i++) b.crear(`f${i}.jpg`);
  (await b.listo()).cerrar();
  const datos = fs.readFileSync(b.rutaBd);
  datos.fill(0xa5, 4096);
  fs.writeFileSync(b.rutaBd, datos);
  const n = await b.listo();
  assert.equal(disponibles(n).length, 300);
  assert.ok(apartadas(b).length >= 1);
});

test('lo visto, lo favorito y la vuelta sobreviven a cerrar', async (t) => {
  const b = banco(t);
  for (let i = 0; i < 6; i++) b.crear(`f${i}.jpg`);
  let n = await b.listo();
  const [e] = mostrar(n, 2);
  n.marcar(e.id, { favorita: true });
  n.cerrar();
  n.cerrar();
  n = await b.abrir();
  const s = n.estadisticas({});
  assert.deepEqual([s.total, s.vistas, s.favoritas, s.vuelta.pendientes], [6, 2, 1, 4]);
  assert.equal(apartadas(b).length, 0);
});
