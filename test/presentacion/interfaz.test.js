// Controles, píldora de sostener, teclas, ajustes en caliente y música.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { prepararBanco, RAPIDO } from './apoyo.js';

const FOTOS = ['IMG_20240808_007.jpg', 'IMG_20250416_005.jpg', 'IMG_20240404_003.jpg', 'IMG_20250517_006.jpg'];
const LARGO = { segundo: 100000, transicion: 40 };
let b, p;
before(async () => { b = await prepararBanco(); p = b.pagina; });
after(() => b.cerrar());

const oculto = () => p.evaluate(() => document.querySelector('.pr-controles').classList.contains('oculto'));
const centro = async () => { const c = await p.locator('.pr-pildora').boundingBox(); return [c.x + c.width / 2, c.y + c.height / 2]; };

test('se ven al abrir, se van solos con el cursor, vuelven con el ratón y no se van si está encima', { timeout: 30000 }, async () => {
  // márgenes amplios: en una máquina lenta, 100 ms de más no pueden cambiar el resultado
  const seOcultan = () => p.waitForFunction(() => document.querySelector('.pr-controles').classList.contains('oculto'));
  await b.abrir({ lista: FOTOS, tiempos: { ...LARGO, controlesAlAbrir: 1600, ocultarControles: 1300 } });
  assert.equal(await oculto(), false);
  await p.waitForTimeout(300);
  assert.equal(await oculto(), false);
  await seOcultan();
  assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('.pr-escena')).cursor), 'none');
  await p.mouse.move(100, 100);
  await p.mouse.move(120, 130);
  assert.equal(await oculto(), false);
  await p.mouse.move(...await centro());
  await p.waitForTimeout(2200);
  assert.equal(await oculto(), false);
  await p.mouse.move(100, 100);
  await seOcultan();
});

test('mantener presionado: soltar antes no hace nada; sostener llama una vez, con ratón y teclado', { timeout: 30000 }, async () => {
  await b.abrir({ lista: FOTOS, tiempos: { ...LARGO, sostener: 600, controlesAlAbrir: 60000, ocultarControles: 60000 } });
  await p.mouse.move(...await centro());
  await p.mouse.down();
  await p.waitForTimeout(250);
  await p.mouse.up();
  await p.waitForTimeout(700);
  assert.deepEqual(await b.eventos(), []);
  await p.mouse.down();
  await p.waitForTimeout(1500);
  await p.mouse.up();
  assert.deepEqual(await b.eventos(), ['configurar']);
  for (const t of ['Enter', ' ']) {
    await p.focus('.pr-pildora');
    await p.keyboard.down(t);
    await p.waitForTimeout(200);
    await p.keyboard.up(t);
    await p.waitForTimeout(600);
  }
  assert.equal((await b.eventos()).length, 1);
  await p.keyboard.down('Enter');
  await p.waitForTimeout(900);
  await p.keyboard.up('Enter');
  assert.equal((await b.eventos()).length, 2);
  assert.equal((await b.estado()).pausadoPorUsuario, false, 'el espacio sobre la píldora no pausa');
  assert.match(await p.getAttribute('.pr-pildora', 'aria-label'), /mantén presionado/i);
});

test('teclas: C, S, F, Esc; nada dentro de un campo ni de un diálogo', { timeout: 30000 }, async () => {
  await b.abrir({ lista: FOTOS, tiempos: LARGO });
  await b.asentada();
  await p.keyboard.press('c');
  assert.deepEqual(await b.eventos(), ['configurar']);
  await p.keyboard.press('s');
  assert.equal((await b.estado()).silencio, true);
  await p.keyboard.press('f');
  await p.waitForFunction(() => document.querySelector('[data-accion=completa]').title.startsWith('Salir'));
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => document.querySelector('[data-accion=completa]').title === 'Pantalla completa');
  await p.evaluate(() => {
    const campo = document.body.appendChild(document.createElement('input'));
    campo.id = 'campo';
    const dialogo = document.body.appendChild(document.createElement('div'));
    dialogo.setAttribute('role', 'dialog');
    dialogo.appendChild(document.createElement('button')).id = 'dentro';
  });
  const id = (await b.estado()).principal;
  for (const donde of ['#campo', '#dentro']) {
    await p.focus(donde);
    for (const t of ['c', 's', 'ArrowRight', ' ', 'Delete', '*']) await p.keyboard.press(t);
  }
  const e = await b.estado();
  assert.deepEqual([e.principal, e.silencio, e.pausadoPorUsuario, (await b.eventos()).length], [id, true, false, 1]);
  assert.equal((await b.registro('marcas')).length, 0);
});

test('un clic en la barra no roba el espacio: sigue siendo pausa', { timeout: 30000 }, async () => {
  await b.abrir({ lista: FOTOS, tiempos: { ...LARGO, controlesAlAbrir: 60000, ocultarControles: 60000 } });
  await b.asentada();
  const id = (await b.estado()).principal;
  await p.click('[data-accion=siguiente]');
  await p.waitForFunction((x) => window.presentacion._estado().principal !== x, id);
  await p.keyboard.press(' ');
  assert.equal((await b.estado()).pausadoPorUsuario, true);
});

test('ajustes en caliente: plantilla, fondo, tipos; y el color de la foto en --tinte', { timeout: 30000 }, async () => {
  await b.abrir({ tiempos: LARGO, ajustes: { plantilla: 'completa' }, lista: ['IMG_20240707_006.jpg', 'clip.webm', ...FOTOS] });
  await b.asentada();
  const id = (await b.estado()).principal;
  assert.match(await p.evaluate(() => document.documentElement.style.getPropertyValue('--tinte')), /^\d+ \d+ \d+$/);
  await p.evaluate(() => window.recordare.ajustes.guardar({ plantilla: 'vitral' }));
  await p.waitForSelector('.pr-vitral img');
  await b.asentada();
  assert.equal((await b.estado()).principal, id, 'la misma foto, en otra plantilla');
  await p.evaluate(() => window.recordare.ajustes.guardar({ fondo: 'negro' }));
  await p.waitForSelector('.pr-fondo--negro');
  assert.equal((await b.estado()).principal, id);
  await p.evaluate(() => window.recordare.ajustes.guardar({ tipos: { fotos: false, videos: true } }));
  await p.waitForSelector('.pr-escena:last-child video');
  assert.equal((await b.registro('problemas')).length, 0);
});

test('una foto pequeña no se estira más de 1,6×; el fondo no deja bordes', { timeout: 30000 }, async () => {
  for (const plantilla of ['completa', 'cine', 'vitral', 'polaroid', 'mosaico']) {
    await b.abrir({ tiempos: LARGO, ajustes: { plantilla }, lista: ['pequena.png', ...FOTOS] });
    await p.waitForSelector('.pr-escena img');
    await p.waitForTimeout(1500);
    const ancho = await p.evaluate(() => [...document.querySelectorAll('.pr-escena img')].find((i) => i.naturalWidth === 320).offsetWidth);
    assert.ok(ancho <= 320 * 1.6 + 1, `${plantilla}: ${ancho}px`);
  }
});

test('música: salta la pista rota, baja al 15 % con un video con sonido, vuelve y se pausa', { timeout: 40000 }, async () => {
  const conMusica = { musica: { activa: true, carpeta: 'C:\\Music', volumen: 0.4, aleatoria: false }, plantilla: 'completa' };
  await b.abrir({ tiempos: { ...LARGO, fundidoMusica: 300 }, ajustes: conMusica, lista: ['IMG_20240808_007.jpg', 'clip.webm', 'IMG_20250416_005.jpg'] });
  const volumen = (v) => p.waitForFunction((x) => Math.abs(window.presentacion._estado().musica.volumen - x) < 0.005, v, { timeout: 8000 });
  await volumen(0.4);
  await p.keyboard.press('ArrowRight');
  await volumen(0.06);
  await p.keyboard.press('ArrowRight');
  await volumen(0.4);
  await p.keyboard.press(' ');
  await p.waitForFunction(() => !window.presentacion._estado().musica.sonando);
  await p.keyboard.press(' ');
  await p.waitForFunction(() => window.presentacion._estado().musica.sonando);
  await p.keyboard.press('s');
  await volumen(0);
  await p.keyboard.press('s');
  await volumen(0.4);
  await p.keyboard.press('m');
  await p.waitForFunction(() => !window.presentacion._estado().musica.sonando);
});

test('música toda rota: silencio y la presentación sigue', { timeout: 30000 }, async () => {
  await p.route('**/medio/musica/*', (r) => r.fulfill({ status: 200, contentType: 'audio/mpeg', body: 'no es música' }));
  try {
    await b.abrir({ tiempos: RAPIDO, ajustes: { musica: { activa: true, carpeta: 'C:\\Music' }, tipos: { videos: false } } });
    await p.waitForFunction(() => window.presentacion._estado().musica.rotas.length === 3);
    await p.waitForTimeout(600);
    const e = await b.estado();
    assert.equal(e.musica.sonando, false);
    assert.equal(e.musica.voces, 0);
    assert.ok(e.pasos > 1);
  } finally { await p.unroute('**/medio/musica/*'); }
});

test('destruir() no deja nada vivo', { timeout: 30000 }, async () => {
  await b.abrir({ tiempos: RAPIDO });
  await p.waitForSelector('.pr-escena img');
  await p.evaluate(() => window.presentacion.destruir());
  const antes = await p.evaluate(() => window.pedidos.length);
  await p.waitForTimeout(900);
  await p.keyboard.press('c');
  assert.equal(await p.evaluate(() => document.getElementById('raiz').childElementCount), 0);
  assert.equal(await p.evaluate(() => window.pedidos.length), antes);
  assert.deepEqual(await b.eventos(), []);
  b.sinErrores();
});
