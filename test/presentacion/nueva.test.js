// La insignia de las recién llegadas: discreta, solo donde toca y se puede apagar.
import assert from 'node:assert/strict'; import { after, before, test } from 'node:test';
import { prepararBanco } from './apoyo.js';
let b; before(async () => { b = await prepararBanco(); }); after(() => b.cerrar());

test('«Nueva» solo en las recién llegadas, y se puede apagar', async () => {
  await b.abrir({ iniciar: false });
  const ver = (elemento, plantilla, cuantas, nueva = true) => b.pagina.evaluate(async ([e, p, c, n]) => {
    const { crearDatos } = await import('/src/renderer/presentacion/datos.js'); const raiz = document.createElement('div'); raiz.className = 'presentacion'; document.body.append(raiz);
    const d = crearDatos(raiz, { tiempos: { moverDatos: 1e6 } }); d.aplicar({ fecha: false, carpeta: false, reloj: false, nueva: n }); d.poner(e, p, c);
    const el = raiz.querySelector('.pr-nueva'); const t = el.checkVisibility() ? el.textContent : null; d.destruir(); raiz.remove(); return t;
  }, [elemento, plantilla, cuantas, nueva]);
  const una = { nuevas: 1, juntas: 1 };
  assert.deepEqual([await ver({ tipo: 'foto' }, 'cine', una), await ver({ tipo: 'video' }, 'completa', una), await ver({ tipo: 'foto' }, 'mosaico', { nuevas: 2, juntas: 5 })], ['Nueva', 'Nuevo', '2 nuevas']);
  assert.deepEqual([await ver({ tipo: 'foto' }, 'cine', { nuevas: 0, juntas: 1 }), await ver({ tipo: 'foto' }, 'cine', una, false), await ver(null, '')], [null, null, null]);
});

test('de punta a punta: la presentación la pone y la quita con el ajuste', async () => {
  await b.abrir({ lista: ['IMG_20240808_007.jpg'], nuevas: ['IMG_20240808_007.jpg'], ajustes: { plantilla: 'cine' } });
  await b.pagina.waitForSelector('.pr-nueva:text("Nueva")'); await b.pagina.evaluate(() => window.recordare.ajustes.guardar({ datos: { nueva: false } })); await b.pagina.waitForSelector('.pr-nueva', { state: 'hidden' });
  b.sinErrores();
});
