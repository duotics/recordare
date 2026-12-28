import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { prepararBanco, tabHasta } from './apoyo.mjs';

let b;
let p;
before(async () => { b = await prepararBanco(); p = b.pagina; });
after(() => b?.cerrar());

const titulo = () => p.textContent('.pn-titulo');
const seguir = () => p.click('.pn-seguir');
const opcion = (grupo, valor) => p.click(`[data-clave=${grupo}] label:has(input[value=${valor}])`);
const cerrado = () => p.waitForFunction(() => window.eventos.some((e) => e[0] === 'cerrado'));

test('sin carpeta no avanza, dice por qué, y Esc no lo cierra', async () => {
  await b.abrir('asistente');
  await seguir();
  assert.equal(await titulo(), '¿Dónde están tus fotos?');
  // Está marcado como no disponible, pero se puede pulsar para que explique por qué.
  await p.click('.pn-seguir', { force: true });
  await p.focus('.pn-seguir');
  await p.keyboard.press('Enter');
  assert.equal(await titulo(), '¿Dónde están tus fotos?');
  assert.match(await p.textContent('.pn-pista'), /al menos una carpeta/);
  await p.keyboard.press('Escape');
  await p.mouse.click(5, 5);
  assert.equal(await p.locator('.pn-asistente').count(), 1);
  assert.deepEqual(await b.registro('guardados'), []);
  b.sinErrores();
});

test('recorrido con ratón: guarda exactamente lo elegido y no espera al escaneo', async () => {
  await b.abrir('asistente');
  await p.evaluate(() => {
    window.escaneos = 0;
    window.recordare.biblioteca.escanear = () => (window.escaneos++, new Promise(() => {}));
  });
  await seguir();
  await p.click('.pn-sugerida:has-text("Imágenes")');
  await p.click('.pn-elegir');
  await p.click('[aria-label="Quitar Viajes"]');
  await p.click('.pn-carpeta:has-text("Fotos familia") .pn-sub');
  await p.click('.pn-tipos label:has-text("Videos")');
  await seguir();
  await opcion('plantilla', 'polaroid');
  await opcion('fondo', 'negro');
  const barra = await p.locator('[data-clave=segundos]').boundingBox();
  await p.mouse.click(barra.x + barra.width - 2, barra.y + barra.height / 2);
  assert.equal(await p.textContent('.pn-valor'), '2 minutos');
  await seguir();
  await opcion('orden', 'recuerdos');
  // Atrás y adelante conservan lo elegido.
  await p.click('.pn-atras');
  assert.equal(await p.isChecked('input[value=polaroid]'), true);
  await seguir();
  assert.equal(await p.isChecked('input[value=recuerdos]'), true);
  await seguir();
  assert.equal(await p.textContent('.pn-seguir'), 'Seguir sin música');
  await p.click('.pn-elegir');
  await p.waitForSelector('[data-clave=musicaVolumen]');
  assert.equal(await p.textContent('.pn-seguir'), 'Continuar');
  await seguir();
  await opcion('alAbrir', 'ventana');
  await p.click('[data-clave=iniciarConWindows]');
  await p.click('[data-clave=pantallaEncendida]');
  await seguir();
  await cerrado();

  assert.deepEqual(await b.registro('guardados'), [{
    carpetas: [{ ruta: 'C:\\Users\\ana\\Pictures', subcarpetas: true }, { ruta: 'D:\\Fotos familia', subcarpetas: false }],
    tipos: { fotos: true, videos: false },
    plantilla: 'polaroid', fondo: 'negro', segundos: 120, orden: 'recuerdos',
    musica: { activa: true, carpeta: 'C:\\Users\\ana\\Music\\Tranquila', volumen: 0.4 },
    ventana: { alAbrir: 'ventana', iniciarConWindows: true, pantallaEncendida: false },
    configurado: true,
  }]);
  const [, devuelto] = (await b.eventos())[0];
  assert.equal(devuelto.configurado, true);
  assert.equal(await p.evaluate(() => window.escaneos), 1);
  assert.equal(await p.locator('.pn-asistente').count(), 0);
  b.sinErrores();
});

test('recorrido solo con teclado', async () => {
  await b.abrir('asistente');
  const tecla = (k) => p.keyboard.press(k);
  const continuar = async () => { await tabHasta(p, '.pn-seguir'); await tecla('Enter'); };

  await tecla('Enter'); // «Empezar» ya tiene el foco
  await tabHasta(p, '.pn-sugerida');
  await tecla('Space');
  await continuar();
  await tabHasta(p, '[data-clave=plantilla] input');
  await tecla('ArrowRight'); // cine → vitral
  await tabHasta(p, '[data-clave=fondo] input');
  await tecla('ArrowRight'); // desenfoque → color
  await tabHasta(p, '[data-clave=segundos]');
  await tecla('ArrowRight'); // 8 → 9
  await continuar();
  await tabHasta(p, '[data-clave=orden] input');
  await tecla('ArrowDown'); // aleatorio → nuevas
  await continuar();
  await tabHasta(p, '.pn-elegir');
  await tecla('Enter');
  await p.waitForSelector('[data-clave=musicaVolumen]');
  await tabHasta(p, '[data-clave=musicaVolumen]');
  await tecla('ArrowLeft'); // 40 % → 35 %
  await continuar();
  await tabHasta(p, '[data-clave=alAbrir] input');
  await tecla('ArrowRight'); // completa → maximizada
  await tabHasta(p, '[data-clave=iniciarConWindows]');
  await tecla('Space');
  await continuar();
  await cerrado();

  assert.deepEqual(await b.registro('guardados'), [{
    carpetas: [{ ruta: 'C:\\Users\\ana\\Pictures', subcarpetas: true }],
    tipos: { fotos: true, videos: true },
    plantilla: 'vitral', fondo: 'color', segundos: 9, orden: 'nuevas',
    musica: { activa: true, carpeta: 'C:\\Users\\ana\\Music\\Tranquila', volumen: 0.35 },
    ventana: { alAbrir: 'maximizada', iniciarConWindows: true, pantallaEncendida: true },
    configurado: true,
  }]);
  b.sinErrores();
});

test('si guardar falla, se queda abierto y deja reintentar', async () => {
  await b.abrir('asistente', { ajustes: { carpetas: ['C:\\Fotos'] } });
  await p.evaluate(() => {
    const { guardar } = window.recordare.ajustes;
    window.recordare.ajustes.guardar = async (c) => { window.recordare.ajustes.guardar = guardar; throw new Error('disco lleno'); };
  });
  for (let i = 0; i < 6; i++) await seguir();
  assert.match(await p.textContent('.pn-pista'), /No se pudo guardar/);
  await seguir();
  await cerrado();
  assert.equal((await b.registro('guardados')).length, 1);
});
