import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { abrirBanco } from '../apoyo/banco.mjs';

const RAIZ = path.resolve(import.meta.dirname, '../..');

/** La biblioteca sintética: la de RECORDARE_MUESTRAS, o una generada una sola vez en la carpeta temporal. */
export function muestras() {
  if (process.env.RECORDARE_MUESTRAS) return process.env.RECORDARE_MUESTRAS;
  const destino = path.join(os.tmpdir(), `recordare-muestras-${createHash('sha1').update(fs.readFileSync(path.join(RAIZ, 'scripts/muestras.py'))).digest('hex').slice(0, 8)}`);
  if (!fs.existsSync(destino)) {
    const provisional = fs.mkdtempSync(`${destino}-`);
    execFileSync('python3', [path.join(RAIZ, 'scripts/muestras.py'), provisional], { stdio: 'ignore' });
    try { fs.renameSync(provisional, destino); } catch { fs.rmSync(provisional, { recursive: true, force: true }); }
  }
  return destino;
}

export const CONFIGURADO = { configurado: true, carpetas: [{ ruta: 'C:\\Fotos', subcarpetas: true }], segundos: 3 };
// un «segundo» de ajustes = 100 ms: una escena de 3 s dura 300 ms
export const RAPIDO = { segundo: 100, minimoVista: 150, transicion: 120, esperaInicial: 80, esperaMaxima: 640, deshacer: 1500 };
export const QUIETO = { segundo: 100000, transicion: 120 };

export async function prepararBanco({ ancho = 1280, alto = 720 } = {}) {
  const b = await abrirBanco({ muestras: muestras(), ancho, alto });
  const { pagina } = b;
  pagina.setDefaultTimeout(15000);
  const api = {
    ...b,
    async abrir({ ajustes, tiempos = QUIETO, ...resto } = {}) {
      b.errores.length = 0;
      const opciones = JSON.stringify({ ajustes: { ...CONFIGURADO, ...ajustes }, tiempos, ...resto });
      await pagina.goto(b.url(`/test/presentacion/banco.html?${new URLSearchParams({ opciones })}`));
      await pagina.waitForFunction(() => window.listo);
    },
    estado: () => pagina.evaluate(() => window.presentacion._estado()),
    registro: (clave) => pagina.evaluate((k) => window.registro[k], clave),
    eventos: () => pagina.evaluate(() => window.eventos),
    /** Espera a que haya una sola escena, ya sin transición. */
    asentada: () => pagina.waitForFunction(() => {
      const e = document.querySelectorAll('.pr-escena');
      return e.length === 1 && e[0].getAnimations().every((a) => a.id !== 'transicion');
    }),
    nombres: () => pagina.evaluate(async () => {
      const { elementos } = await (await fetch('/api/biblioteca')).json();
      return window.presentacion._estado().visibles.map((id) => elementos.find((e) => e.id === id).nombre);
    }),
    /** Un archivo que no se abre hace que el navegador lo anote en la consola: eso es lo esperado. */
    sinErrores() {
      const otros = b.errores.filter((e) => !/Failed to load resource|MEDIA_ELEMENT_ERROR|net::ERR_/.test(e));
      assert.deepEqual(otros, []);
    },
  };
  return api;
}
