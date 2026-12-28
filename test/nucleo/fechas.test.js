// La fecha de modificación sirve para ordenar, pero no es la de la toma: no se enseña ni cuenta como recuerdo.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { banco, jpegCon, PEDIDO } from './apoyo.js';

const HOY = new Date(2026, 11, 28, 12);
const UN_ANIO_ANTES = new Date(2025, 11, 28, 10);

function biblioteca(t) {
  const b = banco(t, { hoy: HOY });
  const sinFecha = b.crear('escaneada.jpg', jpegCon());
  b.crear('IMG_20191228_090000.jpg', jpegCon());
  const conExif = b.crear('DSC0001.jpg', jpegCon({ fecha: '2018:12:28 08:00:00' }));
  for (const r of [sinFecha, conExif]) fs.utimesSync(r, UN_ANIO_ANTES, UN_ANIO_ANTES);
  return b;
}
const porNombre = async (n) => {
  const salida = {};
  for (const e of n.siguientes(10, PEDIDO)) salida[e.nombre] = await n.preparar(e.id);
  return salida;
};
const recuerdos = (n) => n.siguientes(2, { ...PEDIDO, orden: 'recuerdos' }).map((e) => e.nombre).sort();

test('sin EXIF ni fecha en el nombre: tomada es null y no es un recuerdo', async (t) => {
  const b = biblioteca(t);
  const n = await b.listo();
  const e = await porNombre(n);
  assert.equal(e['escaneada.jpg'].tomada, null);
  assert.equal(e['IMG_20191228_090000.jpg'].tomada, '2019-12-28T09:00:00');
  assert.equal(e['DSC0001.jpg'].tomada, '2018-12-28T08:00:00');
  assert.deepEqual(recuerdos(n), ['DSC0001.jpg', 'IMG_20191228_090000.jpg']);
  // para ordenar en «continuo» la de modificación sí vale: va después de 2018 y 2019
  assert.deepEqual(n.siguientes(3, { ...PEDIDO, orden: 'continuo' }).map((x) => x.nombre),
    ['DSC0001.jpg', 'IMG_20191228_090000.jpg', 'escaneada.jpg']);
});

test('una base de la versión 1 se actualiza sin perder las fechas buenas', async (t) => {
  const b = biblioteca(t);
  const antes = await b.listo();
  await porNombre(antes); // «DSC0001» ya tiene su fecha EXIF guardada
  antes.cerrar();
  const bd = new DatabaseSync(b.rutaBd);
  bd.exec('DROP TRIGGER al_cambiar_archivo; DROP TRIGGER al_cambiar_estado; DROP INDEX i_convirtiendo; DROP INDEX i_llegada; DROP INDEX i_igual;');
  for (const columna of ['fechada', 'llegada', 'receta', 'convirtiendo', 'vivo']) bd.exec(`ALTER TABLE archivos DROP COLUMN ${columna}`);
  bd.exec('PRAGMA user_version = 1;');
  bd.close();
  const n = await b.abrir();
  assert.deepEqual(recuerdos(n), ['DSC0001.jpg', 'IMG_20191228_090000.jpg']);
  const tomadas = Object.fromEntries(n.siguientes(10, PEDIDO).map((e) => [e.nombre, e.tomada]));
  assert.equal(tomadas['escaneada.jpg'], null);
  assert.equal(tomadas['DSC0001.jpg'], '2018-12-28T08:00:00');
});
