import assert from 'node:assert/strict';
import { test } from 'node:test';
import { banco, PEDIDO } from './apoyo.js';

test('una lectura que no responde no deja a preparar() colgado ni aparta el archivo', { timeout: 5000 }, async (t) => {
  const b = banco(t);
  b.crear('texto.jpg', 'no soy una foto');
  const n = await b.listo({ limiteMs: 200, leerEntero: () => new Promise(() => {}) });
  const [e] = n.siguientes(1, PEDIDO);
  assert.equal(await n.preparar(e.id), null);
  assert.equal(n.problematicos(9).length, 0);
});
