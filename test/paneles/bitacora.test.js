import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { prepararBanco, CONFIGURADO } from './apoyo.mjs';

let b;
let p;
before(async () => { b = await prepararBanco(); p = b.pagina; });
after(() => b?.cerrar());

const RARO = '<b>niños</b> & ñ <img src=x>.jpg';
const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACwAAAAAAQABAAACAkQBADs=';

/** Abre ajustes y pone datos propios en el puente antes de entrar a la bitácora. */
async function abrirBitacora() {
  await b.abrir('ajustes', { seccion: 'carpetas', ajustes: CONFIGURADO });
  await p.evaluate(([raro, pixel]) => {
    const item = (i) => ({ id: i, tipo: 'foto', url: i === 2 ? 'data:image/png;base64,AAAA' : pixel, nombre: i === 1 ? raro : `foto-${i}.jpg`, carpeta: '<i>Playa</i>', favorita: false, vistaEn: new Date(Date.now() - i * 60000).toISOString() });
    const bib = window.recordare.biblioteca;
    window.pedidos = [];
    let apartados = [1, 2, 3].map((i) => ({ ...item(i), motivo: ['danado', 'formato', 'tiempo'][i - 1], desde: new Date().toISOString() }));
    bib.recientes = async (n) => (window.pedidos.push(n), Array.from({ length: Math.min(n, 150) }, (_, i) => item(i + 1)));
    bib.problematicos = async (n) => apartados.slice(0, n);
    bib.ocultas = async () => [item(1), item(4)];
    bib.marcar = async (id, c) => (window.registro.marcas.push([id, c]), null);
    bib.reintentar = async (ids) => {
      window.registro.otros.push(['reintentar', ids]);
      const n = ids === 'todos' ? apartados.length : ids.length;
      apartados = ids === 'todos' ? [] : apartados.filter((e) => !ids.includes(e.id));
      return n;
    };
  }, [RARO, PIXEL]);
  await p.click('[data-seccion=bitacora]');
  await p.waitForSelector('.pn-vuelta-cifra strong');
}
const vista = (v) => p.click(`.pn-chip[data-vista=${v}]`);
const filas = () => p.locator('.pn-elemento');

test('resumen: avance de la vuelta, cifras y 30 días con valores legibles', async () => {
  await abrirBitacora();
  assert.equal((await p.textContent('.pn-vuelta-cifra')).trim(), 'Has visto 3.120 de 12.480');
  assert.equal(await p.getAttribute('.pn-medidor[role=progressbar]', 'aria-valuenow'), '3120');
  assert.match(await p.textContent('.pn-datos'), /Nunca vistas9\.360Favoritas41/);
  assert.equal(await p.locator('.pn-barra title').count(), 30);
  assert.equal(await p.locator('.pn-grafico table tr').count(), 30);
  assert.match(await p.getAttribute('.pn-grafico svg', 'aria-label'), /vistas en 30 días/);
});

test('confirmaciones: cancelar no toca nada, aceptar actúa una vez', async () => {
  await abrirBitacora();
  const confirmar = () => p.locator('.pn-confirmar').count();
  const casos = [['.pn-borrar-historial', 'borrarHistorial', /No se puede deshacer.*Tus fotos no se tocan/s], ['.pn-otra-vuelta', 'reiniciarVuelta', /3\.120 archivos.*Tus fotos no se tocan/s]];
  for (const [boton, orden, texto] of casos) {
    await p.click(boton);
    assert.match(await p.textContent('.pn-confirmar-caja'), texto);
    // El foco empieza en Cancelar y no sale de la confirmación.
    assert.equal(await p.evaluate(() => document.activeElement.textContent), 'Cancelar');
    for (let i = 0; i < 5; i++) {
      await p.keyboard.press('Tab');
      assert.equal(await p.evaluate(() => !!document.activeElement.closest('.pn-confirmar')), true);
    }
    await p.keyboard.press('Escape'); // cierra la confirmación, no el panel
    assert.equal(await confirmar(), 0);
    assert.equal(await p.locator('.pn-panel').count(), 1);
    assert.equal(await p.evaluate((s) => document.activeElement.matches(s), boton), true);
    await p.click(boton);
    await p.click('.pn-cancelar');
    assert.deepEqual((await b.registro('otros')).filter((o) => o === orden), []);
    await p.click(boton);
    await p.click('.pn-aceptar');
    await p.waitForSelector('.pn-confirmar', { state: 'detached' });
    assert.deepEqual((await b.registro('otros')).filter((o) => o === orden), [orden]);
    assert.equal(await p.evaluate((s) => document.activeElement.matches(s), boton), true);
  }
  b.sinErrores();
});

test('nombres y carpetas con etiquetas se ven como texto', async () => {
  await abrirBitacora();
  for (const v of ['recientes', 'problematicos', 'ocultas']) {
    await vista(v);
    await filas().first().waitFor();
    assert.equal(await p.textContent('.pn-elemento .pn-nombre'), RARO, v);
    assert.match(await filas().first().textContent(), /<i>Playa<\/i>/);
    assert.equal(await p.locator('.pn-elemento :is(b, i, img[src=x])').count(), 0, v);
  }
  await b.abrir('ajustes', { seccion: 'carpetas', ajustes: { configurado: true, carpetas: ['C:\\<b>raro</b>'] } });
  assert.match(await p.textContent('.pn-carpeta'), /<b>raro/);
  assert.equal(await p.locator('.pn-carpeta b').count(), 0);
  b.sinErrores();
});

test('lista larga: de a 60, amplía al bajar, y una imagen rota deja un icono', async () => {
  await abrirBitacora();
  await vista('recientes');
  await filas().first().waitFor();
  assert.equal(await filas().count(), 60);
  assert.equal(await p.getAttribute('.pn-miniatura img', 'loading'), 'lazy');
  assert.equal(await p.getAttribute('.pn-miniatura img', 'decoding'), 'async');
  await p.waitForSelector('.pn-elemento:nth-child(2) .pn-miniatura svg');
  assert.equal(await p.locator('.pn-elemento:nth-child(2) .pn-miniatura img').count(), 0);
  for (const n of [120, 150]) {
    await p.evaluate(() => { const c = document.querySelector('.pn-contenido'); c.scrollTop = c.scrollHeight; });
    await p.waitForFunction((esperadas) => document.querySelectorAll('.pn-elemento').length === esperadas, n);
  }
  assert.deepEqual(await p.evaluate(() => window.pedidos), [60, 120, 180]);
  assert.equal(await p.isHidden('.pn-mas'), true);
});

test('últimas: abrir ubicación, favorita, no mostrar más y deshacer', async () => {
  await abrirBitacora();
  await vista('recientes');
  const primera = filas().first();
  await primera.locator('.pn-accion-abrir').click();
  assert.deepEqual(await b.registro('abiertas'), [1]);
  await primera.locator('.pn-accion-favorita').click();
  await p.waitForSelector('.pn-accion-favorita[aria-pressed=true]');
  await primera.locator('.pn-accion-ocultar').click();
  await primera.locator('.pn-deshacer').click();
  await primera.locator('.pn-accion-ocultar').waitFor();
  assert.deepEqual(await b.registro('marcas'), [[1, { favorita: true }], [1, { oculta: true }], [1, { oculta: false }]]);
});

test('problemáticos: motivo en palabras simples, reintentar uno o todos, y vacío tranquilo', async () => {
  await abrirBitacora();
  await vista('problematicos');
  await filas().first().waitFor();
  assert.deepEqual(await p.locator('.pn-motivo').allTextContents(), ['Dañado', 'Formato que este equipo no abre', 'Tardó demasiado']);
  assert.match(await p.textContent('.pn-explica'), /salta estos archivos sola/);
  await filas().first().locator('.pn-accion-reintentar').click();
  await p.waitForFunction(() => document.querySelectorAll('.pn-elemento').length === 2);
  assert.equal(await p.evaluate(() => !!document.activeElement.closest('.pn-panel')), true);
  await p.click('.pn-reintentar-todos');
  await p.waitForSelector('.pn-vacio :text("Todo en orden")');
  assert.equal(await filas().count(), 0);
  assert.equal(await p.isHidden('.pn-reintentar-todos'), true);
  assert.deepEqual(await b.registro('otros'), [['reintentar', [1]], ['reintentar', 'todos']]);
});

test('ocultas: volver a mostrar', async () => {
  await abrirBitacora();
  await vista('ocultas');
  await filas().first().waitFor();
  await p.click('.pn-mostrar >> nth=0');
  await p.waitForFunction(() => document.querySelectorAll('.pn-elemento').length === 1);
  assert.deepEqual(await b.registro('marcas'), [[1, { oculta: false }]]);
  b.sinErrores();
});
