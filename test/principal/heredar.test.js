// Quien usó la app con su nombre anterior no pierde sus ajustes ni su bitácora.
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { test } from 'node:test';
import { heredar } from '../../src/main/heredar.js';
const banco = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'heredar-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return { viejos: path.join(d, 'Evocario'), datos: path.join(d, 'Recordare') }; };

test('copia ajustes y bitácora una sola vez, sin tocar los originales', (t) => {
  const { viejos, datos } = banco(t);
  assert.equal(heredar(datos), false, 'sin versión anterior no hace nada');
  fs.mkdirSync(viejos); fs.writeFileSync(path.join(viejos, 'ajustes.json'), '{"a":1}'); fs.writeFileSync(path.join(viejos, 'bitacora.db'), 'bd'); fs.writeFileSync(path.join(viejos, 'bitacora.db-wal'), 'wal');
  fs.mkdirSync(datos); // Electron crea la carpeta antes
  assert.equal(heredar(datos), true);
  assert.deepEqual(['ajustes.json', 'bitacora.db', 'bitacora.db-wal'].map((n) => fs.readFileSync(path.join(datos, n), 'utf8')), ['{"a":1}', 'bd', 'wal']);
  assert.equal(fs.readdirSync(viejos).length, 3);
  fs.writeFileSync(path.join(datos, 'ajustes.json'), '{"a":2}');
  assert.equal(heredar(datos), false); assert.equal(fs.readFileSync(path.join(datos, 'ajustes.json'), 'utf8'), '{"a":2}', 'no pisa lo nuevo');
});
