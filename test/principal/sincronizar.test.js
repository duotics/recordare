// La búsqueda automática: arranca sola, se espacia si es lenta, se puede apagar y sobrevive a un fallo.
import assert from 'node:assert/strict'; import { mock, test } from 'node:test';
import { cadaCuanto, crearSincronizacion } from '../../src/main/sincronizar.js';
const pasar = async (ms) => { mock.timers.tick(ms); for (let i = 0; i < 5; i++) await Promise.resolve(); };

test('cada cuánto: entre 3 minutos y una hora, según lo que tarda', () => { assert.deepEqual([0, 500, 5000, 1e7].map((ms) => cadaCuanto(ms) / 60_000), [3, 3, 500 / 60, 60]); });
test('busca al abrir y luego cada rato; apagada no busca', async (t) => {
  mock.timers.enable({ apis: ['setTimeout'] }); t.after(() => mock.timers.reset());
  let veces = 0; const fallos = []; const s = crearSincronizacion({ escanear: async () => { veces++; if (veces === 2) throw new Error('disco'); return { ms: 10 }; }, alFallar: (e) => fallos.push(e.message) });
  await pasar(1e6); assert.equal(veces, 0, 'nadie la encendió');
  s.ajustar(true); s.ajustar(true); await pasar(2500); assert.equal(veces, 1);
  await pasar(179_000); assert.equal(veces, 1); await pasar(1000); assert.equal(veces, 2); assert.deepEqual(fallos, ['disco']);
  await pasar(180_000); assert.equal(veces, 3, 'un fallo no la detiene');
  s.ajustar(false); await pasar(1e7); assert.equal(veces, 3);
});
