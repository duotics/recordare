import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { atenderApp, atenderMedios, leerRango } from '../../src/main/protocolo.js'; import { crearAlmacenAjustes } from '../../src/main/ajustes.js';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'recordare-')); test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const ruta = path.join(tmp, 'a ñ#1.mp4'); fs.writeFileSync(ruta, Buffer.from(Array.from({ length: 100 }, (_, i) => i))); const vacio = path.join(tmp, 'v.jpg'); fs.writeFileSync(vacio, '');
const medios = atenderMedios({ archivoServible: (id) => ({ 1: { ruta, mime: 'video/mp4' }, 2: { ruta: path.join(tmp, 'no-esta.jpg'), mime: 'image/jpeg' }, 3: { ruta: vacio, mime: 'image/jpeg' } })[id] ?? null, archivoMusica: () => null });
const mini = atenderMedios({ rutaDe: (id) => (id === 1 ? ruta : null) }, { miniaturaDe: async () => Buffer.from([1, 2, 3]) });
const pide = (url, range) => medios(new Request(url, range ? { headers: { range } } : undefined)); const bytes = async (r) => [...new Uint8Array(await r.arrayBuffer())];

test('rangos', () => {
  assert.equal(leerRango(null, 10), undefined); assert.equal(leerRango('bytes=-', 10), undefined); assert.deepEqual(leerRango('bytes=0-', 10), [0, 9]); assert.deepEqual(leerRango('bytes=2-4', 10), [2, 4]);
  assert.deepEqual(leerRango('bytes=2-400', 10), [2, 9]); assert.deepEqual(leerRango('bytes=-3', 10), [7, 9]); assert.equal(leerRango('bytes=10-', 10), null); assert.equal(leerRango('bytes=5-2', 10), null);
});
test('medios: completo, por rango y fallos sin excepción', async () => {
  const c = await pide('medio://archivo/1'); assert.equal(c.status, 200); assert.equal((await bytes(c)).length, 100); assert.equal(c.headers.get('access-control-allow-origin'), 'app://recordare');
  const p = await pide('medio://archivo/1', 'bytes=10-14'); assert.equal(p.status, 206); assert.deepEqual(await bytes(p), [10, 11, 12, 13, 14]); assert.equal(p.headers.get('content-range'), 'bytes 10-14/100');
  assert.equal((await pide('medio://archivo/1', 'bytes=500-')).status, 416);
  for (const u of ['medio://archivo/2', 'medio://archivo/99', 'medio://archivo/..%2F..%2Fetc%2Fpasswd', 'medio://musica/x', 'medio://otro/1', 'medio://archivo/%E0%A4%A']) assert.equal((await pide(u)).status, 404, u);
  assert.equal((await pide('medio://archivo/3')).status, 200);
});
test('app: solo sirve la interfaz', async () => {
  const raiz = path.resolve(import.meta.dirname, '../..'); const app = atenderApp(raiz); const estado = async (u) => (await app(new Request(u))).status;
  assert.equal(await estado('app://recordare/src/renderer/index.html'), 200); assert.equal(await estado('app://recordare/src/shared/ajustes-base.js'), 200);
  for (const u of ['package.json', 'src/main/main.js', 'src/renderer/../main/main.js', 'src/renderer/%2e%2e/main/main.js', 'src/renderer/..%2fmain/main.js', 'src/renderer/..%5cmain%5cmain.js', '%2e%2e/%2e%2e/etc/passwd']) assert.equal(await estado(`app://recordare/${u}`), 404, u);
});
test('ajustes: guarda, relee y sobrevive a un archivo dañado', () => {
  const f = path.join(tmp, 'ajustes.json'); const a = crearAlmacenAjustes(f); a.guardar({ carpetas: [{ ruta: 'C:\\F' }], configurado: true, musica: { volumen: 0.2 } });
  const b = crearAlmacenAjustes(f).leer(); assert.equal(b.configurado, true); assert.equal(b.musica.volumen, 0.2); assert.equal(b.musica.aleatoria, true);
  fs.writeFileSync(f, '{"configurado": tr'); assert.equal(crearAlmacenAjustes(f).leer().configurado, false); assert.ok(fs.existsSync(`${f}.danado`));
});
test('miniaturas: chica si existe, 404 si no', async () => {
  const r = await mini(new Request('medio://miniatura/1')); assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'image/jpeg'); assert.deepEqual(await bytes(r), [1, 2, 3]);
  assert.equal((await mini(new Request('medio://miniatura/2'))).status, 404); assert.equal((await pide('medio://miniatura/1')).status, 404);
});
