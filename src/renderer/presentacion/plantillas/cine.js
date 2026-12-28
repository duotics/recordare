// Acercamiento y paneo lentos, sin cortar cabezas: lo que no calza con la pantalla se ve entero.
import { AMPLIACION_MAXIMA, encajar, esPanoramica, esVertical, proporcion, ubicar } from '../geometria.js';
import { animar, entera, figura } from './comun.js';

export default {
  montar(lienzo, [medio], ctx) {
    const fig = figura(medio, 'pr-cine');
    lienzo.append(fig);
    const ida = ctx.turno % 2 === 0;

    function acomodar() {
      const marco = ctx.marco();
      const { ancho: W, alto: H, dpr } = marco;
      for (const a of [...fig.getAnimations(), ...medio.nodo.getAnimations()]) a.cancel();
      fig.classList.remove('pr-cine--llena', 'pr-tarjeta');
      fig.style.padding = '0';
      const mover = (el, desde, hasta, easing) => animar(el, [{ transform: desde }, { transform: hasta }], { duration: ctx.ms, easing, id: 'movimiento' }, ctx);
      if (medio.tipo === 'video') return entera(fig, medio, marco);

      if (esPanoramica(medio, marco)) {
        const h = Math.min(H * 0.7, (medio.alto * AMPLIACION_MAXIMA) / dpr, (W * (H > W ? 2 : 1.35)) / proporcion(medio));
        const w = h * proporcion(medio);
        if (w > W * 1.02) {
          ubicar(fig, (W - w) / 2, (H - h) / 2, w, h);
          const x = ((w - W) / 2) * (ida ? 1 : -1);
          return mover(fig, `translateX(${x}px)`, `translateX(${-x}px)`, 'cubic-bezier(.35, 0, .65, 1)');
        }
      }

      const desajuste = Math.max(proporcion(medio) / (W / H), W / H / proporcion(medio));
      const cubre = Math.max(W / medio.ancho, H / medio.alto) * dpr;
      if (!esVertical(medio) && desajuste <= 1.35 && cubre <= AMPLIACION_MAXIMA) {
        fig.classList.add('pr-cine--llena');
        ubicar(fig, 0, 0, W, H);
        const lejos = 'scale(1) translate(0, 0)';
        const cerca = `scale(1.08) translate(${ida ? -0.9 : 0.9}%, 0)`;
        return mover(medio.nodo, ida ? lejos : cerca, ida ? cerca : lejos, 'linear');
      }

      entera(fig, medio, marco, { ancho: 0.955, alto: 0.93 });
      if (!encajar(medio, W, H, dpr).limitada) mover(fig, ida ? 'scale(1)' : 'scale(1.04)', ida ? 'scale(1.04)' : 'scale(1)', 'linear');
    }
    acomodar();
    return { visibles: () => [medio], acomodar };
  },
};
