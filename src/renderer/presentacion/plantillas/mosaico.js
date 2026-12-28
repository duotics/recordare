// De tres a cinco fotos en una composición que cambia de una en una.
import { AMPLIACION_MAXIMA, proporcion, ubicar } from '../geometria.js';
import { analizarColor } from '../fondos.js';
import { crear } from '../util.js';
import { animar } from './comun.js';

// Celdas [x, y, ancho, alto] en una pantalla apaisada; en vertical se intercambian los ejes.
const COMPOSICIONES = {
  3: [
    [[0, 0, 0.62, 1], [0.62, 0, 0.38, 0.5], [0.62, 0.5, 0.38, 0.5]],
    [[0, 0, 0.333, 1], [0.333, 0, 0.334, 1], [0.667, 0, 0.333, 1]],
    [[0, 0, 0.3, 1], [0.3, 0, 0.4, 1], [0.7, 0, 0.3, 1]],
  ],
  4: [
    [[0, 0, 0.5, 1], [0.5, 0, 0.5, 0.56], [0.5, 0.56, 0.25, 0.44], [0.75, 0.56, 0.25, 0.44]],
    [[0, 0, 0.3, 1], [0.3, 0, 0.4, 0.5], [0.3, 0.5, 0.4, 0.5], [0.7, 0, 0.3, 1]],
    [[0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]],
  ],
  5: [
    [[0, 0, 0.34, 0.56], [0, 0.56, 0.34, 0.44], [0.34, 0, 0.32, 1], [0.66, 0, 0.34, 0.44], [0.66, 0.44, 0.34, 0.56]],
    [[0, 0, 0.4, 0.6], [0.4, 0, 0.3, 0.6], [0.7, 0, 0.3, 0.6], [0, 0.6, 0.55, 0.4], [0.55, 0.6, 0.45, 0.4]],
  ],
};
const CAMBIOS_ANTES_DE_RENOVAR = 12;

const desajuste = (celda, medio) => Math.abs(Math.log(celda / proporcion(medio)));

/** Reparte las fotos en la composición que menos las recorta. */
function componer(medios, marco, azar) {
  const vertical = marco.alto > marco.ancho;
  let mejor = null;
  for (const base of COMPOSICIONES[medios.length]) {
    const celdas = vertical ? base.map(([x, y, w, h]) => [y, x, h, w]) : base;
    const libres = [...medios];
    let coste = azar() * 0.25; // que no salga siempre la misma
    const reparto = celdas.map((celda, i) => ({ celda, i, r: (celda[2] * marco.ancho) / (celda[3] * marco.alto) }))
      .sort((a, b) => b.celda[2] * b.celda[3] - a.celda[2] * a.celda[3])
      .map((c) => {
        libres.sort((a, b) => desajuste(c.r, a) - desajuste(c.r, b));
        const medio = libres.shift();
        coste += desajuste(c.r, medio);
        return { ...c, medio };
      });
    if (!mejor || coste < mejor.coste) mejor = { coste, reparto };
  }
  return mejor.reparto.sort((a, b) => a.i - b.i);
}

export default {
  minimo: 3,
  pedir: () => ({ maximo: 4, minimo: 3, sirve: () => true }),
  montar(lienzo, medios, ctx) {
    let turno = 0;
    let cambios = 0;
    const celdas = componer(medios, ctx.marco(), ctx.azar).map(({ celda, medio }) => ({ celda, medio, el: crear('div', 'pr-celda'), edad: 0 }));

    function rellenar(c, medio) {
      const { dpr } = ctx.marco();
      const hoja = crear('div', 'pr-celda__hoja');
      const w = parseFloat(c.el.style.width);
      const h = parseFloat(c.el.style.height);
      const chica = Math.max(w / medio.ancho, h / medio.alto) * dpr > AMPLIACION_MAXIMA;
      hoja.classList.toggle('pr-celda__hoja--chica', chica);
      if (chica) {
        hoja.style.background = `rgb(${analizarColor(medio).dominante.map((v) => Math.round(v * 0.4)).join(' ')})`;
        medio.nodo.style.maxWidth = `${(medio.ancho * AMPLIACION_MAXIMA) / dpr}px`;
        medio.nodo.style.maxHeight = `${(medio.alto * AMPLIACION_MAXIMA) / dpr}px`;
      }
      hoja.append(medio.nodo);
      c.el.append(hoja);
      return hoja;
    }

    function acomodar() {
      const { ancho: W, alto: H } = ctx.marco();
      const g = Math.round(Math.min(W, H) * 0.012);
      for (const c of celdas) {
        const [x, y, w, h] = c.celda;
        ubicar(c.el, g / 2 + x * (W - g) + g / 2, g / 2 + y * (H - g) + g / 2, w * (W - g) - g, h * (H - g) - g);
      }
    }
    acomodar();
    celdas.forEach((c, i) => {
      lienzo.append(c.el);
      rellenar(c, c.medio);
      animar(c.el, [{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'scale(1)' }],
        { duration: 800, delay: i * 120, easing: 'cubic-bezier(.22, .8, .24, 1)' }, ctx);
    });

    return {
      visibles: () => celdas.map((c) => c.medio),
      acomodar,
      agregar(medio) {
        if (++cambios > CAMBIOS_ANTES_DE_RENOVAR) return null; // composición nueva
        const porEdad = [...celdas].sort((a, b) => a.edad - b.edad);
        const calza = (c) => desajuste(parseFloat(c.el.style.width) / parseFloat(c.el.style.height), medio) < 0.45;
        const c = porEdad.slice(0, Math.ceil(celdas.length / 2)).find(calza) ?? porEdad[0];
        const sale = c.medio;
        const vieja = c.el.lastElementChild;
        c.medio = medio;
        c.edad = ++turno;
        const hoja = rellenar(c, medio);
        hoja.animate([{ opacity: 0, transform: 'scale(1.06)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 900, easing: 'ease-out' });
        const hecho = new Promise((listo) => setTimeout(() => { vieja.remove(); listo(); }, 900));
        return { salen: [sale], hecho };
      },
    };
  },
};
