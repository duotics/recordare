// Utilidades de las pruebas de paneles. No necesitan la biblioteca de muestras: cada prueba pone sus datos en el puente.
import assert from 'node:assert/strict';
import { abrirBanco } from '../apoyo/banco.mjs';

export async function prepararBanco() {
  const b = await abrirBanco({ ancho: 1280, alto: 720 });
  const { pagina } = b;
  pagina.setDefaultTimeout(5000);
  const abrir = async (pieza, { ajustes, seccion } = {}) => {
    b.errores.length = 0;
    const q = new URLSearchParams({ pieza, opciones: JSON.stringify({ ajustes }) });
    if (seccion) q.set('seccion', seccion);
    await pagina.goto(b.url(`/test/apoyo/banco.html?${q}`));
    await pagina.waitForFunction(() => window.listo);
    await pagina.waitForSelector(pieza === 'asistente' ? '.pn-tarjeta' : '.pn-panel');
  };
  return {
    ...b,
    abrir,
    registro: (clave) => pagina.evaluate((k) => window.registro[k], clave),
    eventos: () => pagina.evaluate(() => window.eventos),
    /** Los 404 son del banco (icono de la pestaña, estilos de otra pieza); cualquier otro error es un fallo. */
    sinErrores: () => assert.deepEqual(b.errores.filter((e) => !/Failed to load resource/.test(e)), []),
  };
}

export const CONFIGURADO = { configurado: true, carpetas: [{ ruta: 'C:\\Fotos', subcarpetas: true }, { ruta: 'D:\\Viajes', subcarpetas: true }] };

/** Avanza con Tab hasta que el foco caiga en `selector`. Falla si no se puede llegar solo con teclado. */
export async function tabHasta(pagina, selector) {
  for (let i = 0; i < 60; i++) {
    if (await pagina.evaluate((s) => document.activeElement?.matches(s) ?? false, selector)) return;
    await pagina.keyboard.press('Tab');
  }
  assert.fail(`con Tab no se llega a ${selector}`);
}
