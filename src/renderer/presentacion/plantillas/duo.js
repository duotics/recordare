// Dos o tres verticales lado a lado (en una pantalla vertical: dos horizontales apiladas). Lo demás va solo.
import { AMPLIACION_MAXIMA, esHorizontal, esVertical, proporcion, ubicar } from '../geometria.js';
import { animar, entera, figura } from './comun.js';

/** Cuántas verticales caben al lado sin quedar chicas. */
function cuantasCaben(m, marco) {
  const W = marco.ancho * 0.95;
  const tres = (W - 48) / (3 * proporcion(m));
  return tres >= marco.alto * 0.7 ? 3 : 2;
}

export default {
  pedir(primero, marco) {
    const apilar = marco.alto > marco.ancho;
    const sirve = apilar ? esHorizontal : esVertical;
    if (!sirve(primero)) return { maximo: 0, minimo: 2, sirve };
    return { maximo: (apilar ? 2 : cuantasCaben(primero, marco)) - 1, minimo: 2, sirve };
  },
  montar(lienzo, medios, ctx) {
    const figs = medios.map((m) => figura(m, medios.length > 1 ? 'pr-duo' : 'pr-completa'));
    lienzo.append(...figs);

    function acomodar() {
      const marco = ctx.marco();
      if (medios.length === 1) return entera(figs[0], medios[0], marco);
      const { ancho: W, alto: H, dpr } = marco;
      const hueco = Math.round(Math.min(W, H) * 0.022);
      const apilar = H > W;
      const tope = (m) => (m.alto * AMPLIACION_MAXIMA) / dpr;
      if (apilar) {
        const w = W - 2 * hueco;
        const altos = medios.map((m) => Math.min(w / proporcion(m), tope(m)));
        const k = Math.min(1, (H - hueco * (medios.length + 1)) / altos.reduce((a, b) => a + b, 0));
        let y = (H - altos.reduce((a, b) => a + b * k, 0) - hueco * (medios.length - 1)) / 2;
        medios.forEach((m, i) => {
          const h = altos[i] * k;
          ubicar(figs[i], (W - h * proporcion(m)) / 2, y, h * proporcion(m), h);
          y += h + hueco;
        });
      } else {
        const suma = medios.reduce((a, m) => a + proporcion(m), 0);
        const comun = Math.min(H - 2 * hueco, (W - hueco * (medios.length + 1)) / suma);
        const altos = medios.map((m) => Math.min(comun, tope(m)));
        let x = (W - medios.reduce((a, m, i) => a + altos[i] * proporcion(m), 0) - hueco * (medios.length - 1)) / 2;
        medios.forEach((m, i) => {
          const w = altos[i] * proporcion(m);
          ubicar(figs[i], x, (H - altos[i]) / 2, w, altos[i]);
          x += w + hueco;
        });
      }
    }
    acomodar();
    if (medios.length > 1) {
      figs.forEach((f, i) => animar(f, [{ opacity: 0, transform: 'translateY(2.5%)' }, { opacity: 1, transform: 'translateY(0)' }],
        { duration: 900, delay: 150 + i * 220, easing: 'cubic-bezier(.22, .8, .24, 1)' }, ctx));
    }
    return { visibles: () => [...medios], acomodar };
  },
};
