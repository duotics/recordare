// Avanzar, volver, pausar, vistas, «no mostrar más» y memoria estable.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { prepararBanco, RAPIDO } from './apoyo.js';

const FOTOS = ['IMG_20240808_007.jpg', 'IMG_20250416_005.jpg', 'IMG_20240404_003.jpg', 'IMG_20250517_006.jpg', 'IMG_20231224_005.jpg', 'IMG_20230921_002.jpg', 'IMG_20240202_001.jpg', 'IMG_20230125_006.jpg', 'IMG_20240707_006.jpg'];
let b, p;
before(async () => { b = await prepararBanco(); p = b.pagina; });
after(() => b.cerrar());

const principal = async () => (await b.estado()).principal;
const otra = (id) => p.waitForFunction((x) => window.presentacion._estado().principal !== x, id);
const tecla = async (t) => { const antes = await principal(); await p.keyboard.press(t); await otra(antes); return principal(); };

test('atrás recorre el historial sin sumar vistas, y adelante vuelve por el mismo camino', { timeout: 30000 }, async () => {
  await b.abrir({ lista: FOTOS, ajustes: { plantilla: 'completa' }, tiempos: { segundo: 100000, transicion: 50, minimoVista: 100 } });
  await b.asentada();
  const ids = [await principal()];
  for (let i = 0; i < 3; i++) { await p.waitForTimeout(150); ids.push(await tecla('ArrowRight')); }
  assert.equal((await b.registro('vistas')).length, 3);
  await p.waitForTimeout(150);
  assert.equal(await tecla('ArrowLeft'), ids[2]);
  assert.equal((await b.registro('vistas')).length, 4, 'la que se veía en directo sí cuenta');
  await p.waitForTimeout(150);
  assert.equal(await tecla('ArrowLeft'), ids[1]);
  await p.waitForTimeout(150);
  assert.equal(await tecla('ArrowRight'), ids[2]);
  await p.waitForTimeout(150);
  assert.equal(await tecla('ArrowRight'), ids[3]);
  await p.waitForTimeout(150);
  const nueva = await tecla('ArrowRight');
  assert.ok(!ids.includes(nueva));
  assert.equal((await b.registro('vistas')).length, 4, 'lo visto en el historial no suma');
});

test('solo cuenta como vista con el tiempo mínimo; el video corto visto entero, siempre', { timeout: 30000 }, async () => {
  await b.abrir({ lista: FOTOS, ajustes: { plantilla: 'completa' }, tiempos: { segundo: 100000, transicion: 30, minimoVista: 60000 } });
  await b.asentada();
  for (let i = 0; i < 3; i++) await tecla('ArrowRight');
  assert.equal((await b.registro('vistas')).length, 0);

  await b.abrir({ lista: ['clip.webm', ...FOTOS], tiempos: { segundo: 100000, transicion: 30, minimoVista: 60000 } });
  await p.waitForFunction(() => window.registro.vistas.length === 1, null, { timeout: 15000 });
  const [v] = await b.registro('vistas');
  assert.equal(v.completa, true);
  assert.ok(v.duracionMs > 4000 && v.duracionMs < 9000, `${v.duracionMs}`);
});

test('las plantillas de varias fotos registran cada una', { timeout: 30000 }, async () => {
  for (const [plantilla, minimo] of [['duo', 2], ['mosaico', 3], ['polaroid', 3]]) {
    await b.abrir({ lista: ['IMG_20240707_006.jpg', 'IMG_20240404_003.jpg', ...FOTOS], ajustes: { plantilla }, tiempos: { segundo: 200, transicion: 40, minimoVista: 100 } });
    await p.waitForFunction(() => window.registro.vistas.length >= 6);
    const vistas = await b.registro('vistas');
    const primeras = vistas.filter((x) => Math.abs(x.en - vistas[0].en) < 30);
    assert.ok(primeras.length >= minimo, `${plantilla}: ${primeras.length}`);
    assert.equal(new Set(primeras.map((x) => x.id)).size, primeras.length);
    assert.ok(vistas.every((x) => x.plantilla === plantilla), JSON.stringify(vistas.map((x) => x.plantilla)));
  }
});

test('pausa, adelante y atrás 50 veces seguidas: queda una escena y un solo reloj', { timeout: 40000 }, async () => {
  await b.abrir({ tiempos: { ...RAPIDO, transicion: 60 }, ajustes: { plantilla: 'variada', tipos: { videos: false } } });
  await p.waitForSelector('.pr-escena img');
  for (let i = 0; i < 50; i++) await p.keyboard.press([' ', 'ArrowRight', 'ArrowRight', 'ArrowLeft', ' ', 'ArrowLeft', 'ArrowRight'][i % 7]);
  if ((await b.estado()).pausadoPorUsuario) await p.keyboard.press(' ');
  await p.waitForTimeout(900);
  const e = await b.estado();
  assert.ok(e.pasos <= 50 && e.pos >= 0 && !e.vacio, JSON.stringify(e));
  assert.ok(await p.locator('.pr-escena').count() <= 2);
  // una escena dura 300 ms: con relojes duplicados cambiaría mucho más a menudo
  const cambios = await p.evaluate(() => new Promise((fin) => {
    let n = 0;
    const o = new MutationObserver((m) => { n += m.flatMap((x) => [...x.addedNodes]).filter((x) => x.classList?.contains('pr-escena')).length; });
    o.observe(document.querySelector('.pr-escenas'), { childList: true });
    setTimeout(() => { o.disconnect(); fin(n); }, 3000);
  }));
  assert.ok(cambios >= 6 && cambios <= 11, `${cambios} cambios en 3 s`);
  b.sinErrores();
});

test('pausada no avanza; al reanudar sigue; pausar() de la app detiene sin cambiar la pausa de quien mira', { timeout: 30000 }, async () => {
  await b.abrir({ tiempos: RAPIDO, lista: FOTOS, ajustes: { plantilla: 'completa' } });
  await b.asentada();
  await p.keyboard.press(' ');
  const quieta = await principal();
  await p.waitForTimeout(900);
  assert.equal(await principal(), quieta);
  await p.keyboard.press(' ');
  await otra(quieta);
  await p.evaluate(() => window.presentacion.pausar());
  await p.waitForTimeout(100);
  const q2 = await principal();
  await p.waitForTimeout(800);
  assert.equal(await principal(), q2);
  assert.equal((await b.estado()).pausadoPorUsuario, false);
  await p.evaluate(() => window.presentacion.reanudar());
  await otra(q2);
});

test('pausada y avanzando, las entradas no se quedan a medio aparecer', { timeout: 30000 }, async () => {
  await b.abrir({ lista: ['IMG_20240808_007.jpg', 'IMG_20240707_006.jpg', 'IMG_20240404_003.jpg', 'IMG_20250517_006.jpg'], ajustes: { plantilla: 'duo' }, tiempos: { segundo: 100000, transicion: 40 } });
  await b.asentada();
  await p.keyboard.press(' ');
  await tecla('ArrowRight');
  await p.waitForTimeout(1800);
  const opacidades = await p.$$eval('.pr-escena:last-child .pr-duo', (f) => f.map((x) => Number(getComputedStyle(x).opacity)));
  assert.ok(opacidades.length >= 2 && opacidades.every((o) => o > 0.99), `${opacidades}`);
});

test('favorita, «no mostrar más» y «Deshacer»', { timeout: 30000 }, async () => {
  await b.abrir({ lista: FOTOS, ajustes: { plantilla: 'completa' }, tiempos: { segundo: 100000, transicion: 40, deshacer: 4000 } });
  await b.asentada();
  const id = await principal();
  await p.keyboard.press('*');
  await p.waitForFunction(() => window.registro.marcas.length === 1);
  assert.deepEqual((await b.registro('marcas'))[0], [id, { favorita: true }]);
  assert.equal(await p.getAttribute('[data-accion=favorita]', 'aria-pressed'), 'true');
  await p.keyboard.press('Delete');
  await otra(id);
  assert.deepEqual((await b.registro('marcas'))[1], [id, { oculta: true }]);
  await p.click('.pr-toast button');
  await p.waitForFunction((x) => window.presentacion._estado().principal === x, id);
  assert.deepEqual((await b.registro('marcas'))[2], [id, { oculta: false }]);
  assert.equal(await p.locator('.pr-toast').isVisible(), false);
});

test('200 escenas después, ni los nodos ni la memoria crecen', { timeout: 60000 }, async () => {
  await b.abrir({ tiempos: { segundo: 15, transicion: 25, minimoVista: 1, esperaInicial: 50 }, ajustes: { plantilla: 'variada', transicion: 'variada', video: { maximoSegundos: 1 } } });
  await p.evaluate(() => {
    window.cambios = 0;
    new MutationObserver((m) => { window.cambios += m.flatMap((x) => [...x.addedNodes]).filter((x) => x.classList?.contains('pr-escena')).length; })
      .observe(document.querySelector('.pr-escenas'), { childList: true });
  });
  const cdp = await p.context().newCDPSession(p);
  const medir = async () => {
    await p.evaluate(() => window.presentacion.pausar());
    await p.waitForTimeout(1200);
    await p.evaluate(() => { window.registro.vistas.length = 0; window.registro.problemas.length = 0; window.pedidos.length = 0; });
    await cdp.send('HeapProfiler.collectGarbage');
    await cdp.send('HeapProfiler.collectGarbage');
    const { nodes, jsEventListeners } = await cdp.send('Memory.getDOMCounters');
    const { usedSize } = await cdp.send('Runtime.getHeapUsage');
    const enPagina = await p.evaluate(() => document.querySelectorAll('*').length);
    await p.evaluate(() => window.presentacion.reanudar());
    return { nodes, jsEventListeners, mb: usedSize / 1048576, enPagina };
  };
  await p.waitForFunction(() => window.cambios >= 40, null, { timeout: 25000 });
  const antes = await medir();
  await p.waitForFunction(() => window.cambios >= 240, null, { timeout: 45000 });
  const despues = await medir();
  const detalle = JSON.stringify({ antes, despues });
  console.log(`# memoria ${detalle}`);
  assert.ok(despues.enPagina < 120, detalle);
  assert.ok(despues.nodes < antes.nodes + 250, detalle);
  assert.ok(despues.jsEventListeners < antes.jsEventListeners + 40, detalle);
  assert.ok(despues.mb < antes.mb + 4, detalle);
  b.sinErrores();
});

test('al cerrar la ventana, lo que está en pantalla también cuenta como visto', { timeout: 30000 }, async () => {
  await b.abrir({ tiempos: { minimoVista: 150, transicion: 120 }, ajustes: { segundos: 60, plantilla: 'completa', tipos: { videos: false } } });
  await p.waitForSelector('.pr-escena img');
  await p.waitForTimeout(400);
  assert.equal((await b.registro('vistas')).length, 0);
  await p.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
  await p.waitForFunction(() => window.registro.vistas.length === 1, null, { timeout: 3000 });
});
