import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { crearClave } from '../../src/main/nucleo/archivos.js';
import { banco } from './apoyo.js';

test('música: solo audio, con subcarpetas, en orden natural e id opaco', async (t) => {
  const b = banco(t);
  for (const n of ['10 diez.mp3', '2 dos.M4A', 'a.aac', 'b.flac', 'c.ogg', 'd.opus', 'e.wav', 'Suave/1.mp3', 'foto.jpg', 'notas.txt', '.oculta.mp3']) b.crear(n);
  const n = await b.abrir();
  const lista = await n.listarMusica(b.fotos);
  assert.deepEqual(lista.map((m) => m.nombre), ['2 dos', '10 diez', 'a', 'b', 'c', 'd', 'e', '1']);
  assert.ok(lista.every((m) => /^[0-9a-f]{16}$/.test(m.id)));
  assert.deepEqual(n.archivoMusica(lista[0].id), { ruta: path.join(b.fotos, '2 dos.M4A'), mime: 'audio/mp4' });
  assert.equal(n.archivoMusica('../../etc/passwd'), null);
  assert.deepEqual(await n.listarMusica(path.join(b.dir, 'no-existe')), []);
  assert.deepEqual(await n.listarMusica(null), []);
});

test('en Windows la ruta única no distingue mayúsculas', () => {
  assert.equal(crearClave('win32')('C:\\Fotos\\A.JPG'), crearClave('win32')('c:\\fotos\\a.jpg'));
  assert.notEqual(crearClave('linux')('/f/A.jpg'), crearClave('linux')('/f/a.jpg'));
  assert.equal(crearClave('win32')('D:\\'), 'd:');
});
