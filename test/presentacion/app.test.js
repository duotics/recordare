import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { CONFIGURADO, prepararBanco } from './apoyo.js';

let b, p;
before(async () => { b = await prepararBanco(); p = b.pagina; });
after(() => b.cerrar());

test('fin de la vuelta: el aviso lleva a la bitácora y al cerrar el panel sigue enseguida', { timeout: 40000 }, async () => {
  const html = fs.readFileSync(path.resolve(import.meta.dirname, '../../src/renderer/index.html'), 'utf8')
    .replace('src="app.js"', 'src="/test/apoyo/app-inicio.js"');
  await p.route('**/src/renderer/index.html*', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: html }));
  const opciones = JSON.stringify({ ajustes: { ...CONFIGURADO, repetir: false } });
  await p.goto(b.url(`/src/renderer/index.html?${new URLSearchParams({ opciones })}`));
  await p.waitForSelector('#aviso:not([hidden])');
  assert.match(await p.textContent('#aviso-texto'), /Ya viste todas/);
  await p.waitForTimeout(7000); // la espera entre reintentos ya va por 8 s
  await p.click('#aviso-boton');
  await p.waitForSelector('.pn-pestana[data-seccion=bitacora][aria-selected=true]', { timeout: 3000 });
  await p.evaluate(() => { window.forzarFin = false; });
  await p.keyboard.press('Escape');
  await p.waitForSelector('#presentacion img, #presentacion video', { timeout: 2000 });
  await p.waitForSelector('#aviso', { state: 'hidden', timeout: 2000 });
});

test('solo videos esperando su copia: dice la verdad y arranca en cuanto están', { timeout: 40000 }, async () => {
  const opciones = JSON.stringify({ ajustes: CONFIGURADO, copiando: true });
  await p.goto(b.url(`/src/renderer/index.html?${new URLSearchParams({ opciones })}`));
  await p.waitForFunction(() => document.getElementById('aviso-titulo').textContent === 'Preparando tus videos…');
  assert.equal(await p.isVisible('#aviso-boton'), false);
  assert.equal((await p.evaluate(() => window.registro.problemas)).length, 0);
  await p.waitForTimeout(5000); // el reintento propio del motor ya va por varios segundos
  await p.evaluate(() => { window.copiando = false; });
  await p.waitForSelector('#presentacion img, #presentacion video', { timeout: 3500 });
  await p.waitForSelector('#aviso', { state: 'hidden', timeout: 2000 });
});
