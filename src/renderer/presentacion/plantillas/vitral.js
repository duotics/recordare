// La foto en un marco de cristal que flota apenas.
import { encajar } from '../geometria.js';
import { crear } from '../util.js';
import { animar, centrar } from './comun.js';

export default {
  montar(lienzo, [medio], ctx) {
    const marcoCristal = crear('div', 'pr-vitral');
    const hueco = crear('div', 'pr-vitral__foto');
    hueco.append(medio.nodo);
    marcoCristal.append(hueco);
    lienzo.append(marcoCristal);

    function acomodar() {
      const marco = ctx.marco();
      const borde = Math.round(Math.min(marco.ancho, marco.alto) * 0.016);
      const tope = medio.tipo === 'video' ? Infinity : undefined;
      const r = encajar(medio, marco.ancho * 0.84 - 2 * borde, marco.alto * 0.82 - 2 * borde, marco.dpr, tope);
      marcoCristal.style.padding = `${borde}px`;
      centrar(marcoCristal, r.ancho + 2 * borde, r.alto + 2 * borde, marco, -marco.alto * 0.012);
    }
    acomodar();
    const lado = ctx.turno % 2 ? 1 : -1;
    animar(marcoCristal, [
      { transform: `translateY(-0.55%) rotate(${-0.3 * lado}deg)` },
      { transform: `translateY(0.55%) rotate(${0.3 * lado}deg)` },
    ], { duration: 6500, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out', id: 'movimiento' }, ctx);
    return { visibles: () => [medio], acomodar };
  },
};
