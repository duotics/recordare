import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { prepararBanco, CONFIGURADO } from './apoyo.mjs';

let b;
let p;
before(async () => { b = await prepararBanco(); p = b.pagina; });
after(() => b?.cerrar());

const MUSICA = { musica: { activa: true, carpeta: 'C:\\Musica' } };
const abrir = (seccion, extra = {}) => b.abrir('ajustes', { seccion, ajustes: { ...CONFIGURADO, ...extra } });
const ultimo = async () => (await b.registro('guardados')).at(-1);
const pestana = (id) => p.click(`[data-seccion=${id}]`);
const flecha = async (clave, tecla = 'ArrowRight') => { await p.focus(`[data-clave=${clave}]`); await p.keyboard.press(tecla); };
const radio = (grupo, valor) => p.click(`[data-clave=${grupo}] label:has(input[value=${valor}])`);

test('cada control guarda su clave', async () => {
  await abrir('presentacion', MUSICA);
  const casos = [
    [() => radio('plantilla', 'mosaico'), { plantilla: 'mosaico' }],
    [() => radio('fondo', 'degradado'), { fondo: 'degradado' }],
    [() => radio('transicion', 'zoom'), { transicion: 'zoom' }],
    [() => flecha('segundos'), { segundos: 9 }],
    [() => p.click('[data-clave=fecha]'), { datos: { fecha: false } }],
    [() => p.click('[data-clave=carpeta]'), { datos: { carpeta: true } }],
    [() => p.click('[data-clave=reloj]'), { datos: { reloj: true } }],
    [() => pestana('orden').then(() => radio('orden', 'continuo')), { orden: 'continuo' }],
    [() => p.click('[data-clave=repetir]'), { repetir: false }],
    [() => pestana('video').then(() => p.click('[data-clave=sonido]')), { video: { sonido: false } }],
    [() => flecha('videoVolumen', 'ArrowLeft'), { video: { volumen: 0.75 } }],
    [() => flecha('maximoSegundos'), { video: { maximoSegundos: 10 } }],
    [() => p.click('[data-clave=musicaActiva]'), { musica: { activa: false } }],
    [() => flecha('musicaVolumen'), { musica: { volumen: 0.45 } }],
    [() => p.click('[data-clave=aleatoria]'), { musica: { aleatoria: false } }],
    [() => p.click('[data-clave=bajarConVideo]'), { musica: { bajarConVideo: false } }],
    [() => p.click('.pn-elegir'), { musica: { carpeta: 'C:\\Users\\ana\\Music\\Tranquila', activa: true } }],
    [() => p.click('[aria-label="Quitar la música"]'), { musica: { carpeta: null, activa: false } }],
    [() => pestana('pantalla').then(() => radio('alAbrir', 'maximizada')), { ventana: { alAbrir: 'maximizada' } }],
    [() => p.click('[data-clave=iniciarConWindows]'), { ventana: { iniciarConWindows: true } }],
    [() => p.click('[data-clave=pantallaEncendida]'), { ventana: { pantallaEncendida: false } }],
    [() => pestana('carpetas').then(() => p.click('[data-clave=videos]')), { tipos: { videos: false } }],
  ];
  for (const [hacer, esperado] of casos) {
    const antes = (await b.registro('guardados')).length;
    await hacer();
    await p.waitForFunction((n) => window.registro.guardados.length > n, antes);
    assert.deepEqual(await ultimo(), esperado);
    assert.equal((await b.registro('guardados')).length, antes + 1, `un solo guardado para ${JSON.stringify(esperado)}`);
  }
  b.sinErrores();
});

test('no deja quitar fotos y videos a la vez', async () => {
  await abrir('carpetas', { tipos: { fotos: true, videos: false } });
  await p.click('[data-clave=fotos]');
  assert.equal(await p.isChecked('[data-clave=fotos]'), true);
  assert.match(await p.textContent('.pn-seccion'), /al menos una de las dos/);
  assert.deepEqual(await b.registro('guardados'), []);
});

test('carpetas: cada cambio se guarda entero y la última no se puede quitar', async () => {
  await abrir('carpetas');
  await p.click('[aria-label="Quitar Viajes"]');
  assert.deepEqual(await ultimo(), { carpetas: [{ ruta: 'C:\\Fotos', subcarpetas: true }] });
  assert.equal(await p.isDisabled('[aria-label="Quitar Fotos"]'), true);
  assert.match(await p.textContent('.pn-seccion'), /al menos una carpeta/);
  await p.click('.pn-carpeta .pn-sub');
  assert.deepEqual(await ultimo(), { carpetas: [{ ruta: 'C:\\Fotos', subcarpetas: false }] });
  await p.click('.pn-elegir');
  assert.equal(await p.locator('.pn-carpeta').count(), 3);
  assert.equal(await p.isDisabled('[aria-label="Quitar Fotos"]'), false);
  assert.equal((await ultimo()).carpetas.length, 3);
  b.sinErrores();
});

test('buscar cambios muestra el avance y el resumen', async () => {
  await abrir('carpetas');
  await p.click('.pn-buscar');
  await p.waitForSelector('.pn-escaneo :text("Buscando…")');
  assert.equal(await p.getAttribute('.pn-buscar', 'aria-disabled'), 'true');
  await p.waitForSelector('.pn-escaneo :text("Al día: 12.480 archivos.")');
  assert.match(await p.textContent('.pn-escaneo'), /12\.480 nuevos.*3 que no se pudieron leer/s);
  assert.equal(await p.getAttribute('.pn-buscar', 'aria-disabled'), 'false');
  // Un escaneo que arranca solo (el proceso principal, al cambiar carpetas) también se ve.
  await p.evaluate(() => window.recordare.biblioteca.escanear());
  await p.waitForSelector('.pn-escaneo :text("Al día")');
});

test('deslizador: mientras se arrastra guarda cada 250 ms, no en cada paso', async () => {
  await abrir('presentacion');
  const mover = (valores) => p.evaluate((vs) => {
    const d = document.querySelector('[data-clave=segundos]');
    for (const v of vs) { d.value = v; d.dispatchEvent(new Event('input', { bubbles: true })); }
  }, valores);
  await mover([6, 7, 8, 9]);
  assert.deepEqual(await b.registro('guardados'), []);
  await p.waitForTimeout(400);
  assert.deepEqual(await b.registro('guardados'), [{ segundos: 15 }]);
  // Lo pendiente no se pierde al cerrar de golpe.
  await mover([0]);
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => window.eventos.length);
  assert.deepEqual(await b.registro('guardados'), [{ segundos: 15 }, { segundos: 3 }]);
});

test('cierra con Esc, X y clic fuera, y devuelve el foco', async () => {
  await abrir('orden');
  await p.keyboard.press('Escape');
  await p.waitForSelector('.pn-velo', { state: 'detached' });
  const reabrir = () => p.evaluate(async () => {
    let boton = document.getElementById('origen');
    if (!boton) { boton = Object.assign(document.createElement('button'), { id: 'origen', textContent: 'origen' }); document.body.prepend(boton); }
    boton.focus();
    const { abrirAjustes } = await import('/src/renderer/paneles/index.js');
    window.fin = false;
    abrirAjustes(document.getElementById('raiz'), { puente: window.recordare, ajustes: await window.recordare.ajustes.leer() }).then(() => { window.fin = true; });
  });
  for (const cerrar of [() => p.keyboard.press('Escape'), () => p.click('.pn-cerrar'), () => p.mouse.click(100, 300)]) {
    await reabrir();
    await p.waitForSelector('.pn-panel');
    await p.waitForTimeout(350); // termina de entrar
    // Clic dentro, o arrastre que empieza dentro y acaba fuera: no cierra.
    await p.click('.pn-panel-cabeza h2');
    const titulo = await p.locator('.pn-panel-cabeza h2').boundingBox();
    await p.mouse.move(titulo.x + 5, titulo.y + 5);
    await p.mouse.down();
    await p.mouse.move(100, 300);
    await p.mouse.up();
    await p.waitForTimeout(300);
    assert.equal(await p.evaluate(() => window.fin), false);
    await cerrar();
    await p.waitForFunction(() => window.fin);
    assert.equal(await p.locator('.pn-velo').count(), 0);
    assert.equal(await p.evaluate(() => document.activeElement.id), 'origen');
  }
  b.sinErrores();
});

test('el foco no sale del panel y las teclas no llegan a la presentación', async () => {
  await abrir('presentacion');
  await p.evaluate(() => {
    window.fugas = [];
    for (const destino of [window, document]) destino.addEventListener('keydown', (e) => window.fugas.push(e.key));
  });
  for (const tecla of ['Tab', 'Shift+Tab']) {
    for (let i = 0; i < 30; i++) {
      await p.keyboard.press(tecla);
      assert.equal(await p.evaluate(() => !!document.activeElement.closest('.pn-panel')), true, `${tecla} #${i} salió del panel`);
    }
  }
  await p.keyboard.press('ArrowRight');
  await p.keyboard.press('f');
  // Aunque el foco caiga en la página, la tecla no pasa a la presentación.
  await p.evaluate(() => document.activeElement.blur());
  await p.keyboard.press('s');
  assert.deepEqual(await p.evaluate(() => window.fugas), []);
  // Un Enter sostenido desde fuera (la píldora de «mantén para configurar») no pulsa nada.
  await p.focus('.pn-cerrar');
  const sinPrevenir = await p.evaluate(() => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true })));
  assert.equal(sinPrevenir, false);
});

test('las pestañas se recorren con flechas y «seccion» abre donde se pide', async () => {
  await abrir('pantalla');
  const activa = () => p.getAttribute('[role=tab][aria-selected=true]', 'data-seccion');
  assert.equal(await activa(), 'pantalla');
  await p.keyboard.press('ArrowRight');
  assert.equal(await activa(), 'bitacora');
  await p.keyboard.press('ArrowRight');
  assert.equal(await activa(), 'carpetas');
  await abrir('Presentación');
  assert.equal(await activa(), 'presentacion');
  await abrir('problematicos');
  assert.equal(await activa(), 'bitacora');
  assert.equal(await p.getAttribute('.pn-chip[aria-pressed=true]', 'data-vista'), 'problematicos');
});

test('sincronizar: se puede apagar, y dice cuándo fue la última vez', async () => {
  await abrir('carpetas');
  await p.waitForSelector('.pn-escaneo :text("Sincronizado hace 12 minutos.")');
  assert.match(await p.textContent('.pn-escaneo'), /3 archivos nuevos/);
  await p.click('.pn-fila:has([data-clave=sincronizar])');
  assert.deepEqual(await ultimo(), { sincronizar: false });
  b.sinErrores();
});

test('créditos: a la vista en todas las secciones, con enlaces fijos', async () => {
  for (const s of ['carpetas', 'bitacora']) {
    await abrir(s);
    await p.waitForSelector('.pn-creditos :text("Recordare 0.2.0")');
    assert.match(await p.textContent('.pn-creditos'), /Desarrollado por DUOTICS/);
    await p.click('.pn-enlace:text("duotics.dev")');
    assert.deepEqual((await p.evaluate(() => window.registro.otros)).at(-1), ['abrir', 'duotics']);
  }
  b.sinErrores();
});
