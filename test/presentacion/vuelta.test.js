// La promesa de la app: en una vuelta ninguna foto sale dos veces, y salen todas.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { prepararBanco } from './apoyo.js';

let b, p;
before(async () => { b = await prepararBanco({ ancho: 960, alto: 540 }); p = b.pagina; });
after(() => b.cerrar());

async function vuelta(plantilla, { idaYVuelta = false } = {}) {
  await b.abrir({ alAzar: true, ajustes: { plantilla }, tiempos: { segundo: 40, transicion: 30, minimoVista: 1, esperaInicial: 50, esperaMaxima: 200 } });
  const total = await p.evaluate(() => window.vuelta);
  assert.ok(total >= 25, `muestras insuficientes: ${total}`);
  const distintas = () => p.evaluate(() => new Set(window.registro.vistas.map((v) => v.id)).size);
  const limite = Date.now() + 25000;
  for (let i = 0; (await distintas()) < total && Date.now() < limite; i++) {
    await p.waitForTimeout(90);
    if (idaYVuelta && i % 3 === 0) {
      for (const t of ['ArrowLeft', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'ArrowRight']) {
        await p.keyboard.press(t);
        await p.waitForTimeout(15);
      }
    }
  }
  await p.waitForTimeout(150);
  const veces = new Map();
  for (const v of await b.registro('vistas')) {
    veces.set(v.id, (veces.get(v.id) ?? 0) + 1);
    if (veces.size === total) break; // aquí acaba la vuelta: el núcleo falso no tiene otra que ofrecer y vuelve a empezar
  }
  const repetidas = [...veces].filter(([, n]) => n > 1).map(([id, n]) => `${id}×${n}`);
  assert.deepEqual(repetidas, [], `${plantilla}: repetidas ${repetidas}`);
  assert.equal(veces.size, total, `${plantilla}: salieron ${veces.size} de ${total}`);
}

for (const plantilla of ['completa', 'duo', 'mosaico', 'polaroid']) {
  test(`vuelta de 30 sin repetir: ${plantilla}`, { timeout: 40000 }, () => vuelta(plantilla));
}
for (const plantilla of ['completa', 'mosaico']) {
  test(`vuelta de 30 sin repetir, con atrás y adelante: ${plantilla}`, { timeout: 40000 }, () => vuelta(plantilla, { idaYVuelta: true }));
}

test('biblioteca de una o dos fotos: repite, nunca se queda sin nada', { timeout: 30000 }, async () => {
  for (const lista of [['IMG_20240808_007.jpg'], ['IMG_20240808_007.jpg', 'IMG_20250416_005.jpg']]) {
    for (const plantilla of ['completa', 'mosaico']) {
      await b.abrir({ lista, ajustes: { plantilla }, tiempos: { segundo: 40, transicion: 30, minimoVista: 1 } });
      await p.waitForFunction(() => window.registro.vistas.length >= 1);
      await p.waitForTimeout(900);
      assert.deepEqual(await b.eventos(), [], `${plantilla} con ${lista.length}`);
      assert.ok(await p.locator('.pr-escena img').count() >= 1);
    }
  }
});
