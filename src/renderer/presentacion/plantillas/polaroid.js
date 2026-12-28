// Fotos instantáneas que se van acumulando sobre una mesa, con su fecha escrita.
import { AMPLIACION_MAXIMA } from '../geometria.js';
import { barajar, crear, fechaLegible } from '../util.js';
import { animar } from './comun.js';

const EN_LA_MESA = 7;

export default {
  pedir: () => ({ maximo: 2, minimo: 1, sirve: () => true }),
  montar(lienzo, medios, ctx) {
    const mesa = crear('div', 'pr-mesa');
    lienzo.append(mesa);
    const cartas = [];
    let huecos = [];

    // Seis sitios en la mesa (tres a lo largo × dos a lo ancho). Las tres primeras caen una en cada
    // tercio, alternando de lado, para que la mesa no quede coja; luego se ocupan los otros tres.
    function sitio() {
      const vertical = ctx.marco().alto > ctx.marco().ancho;
      if (!huecos.length) {
        const lado = ctx.azar() < 0.5 ? 0 : 1;
        const tercios = barajar([0, 1, 2], ctx.azar);
        huecos = [...tercios.map((t, i) => [t, (lado + i) % 2]), ...tercios.map((t, i) => [t, (lado + i + 1) % 2])]
          .map(([t, l]) => (vertical ? { x: 0.3 + l * 0.4, y: 0.21 + t * 0.27 } : { x: 0.2 + t * 0.3, y: 0.34 + l * 0.3 }));
      }
      const h = huecos.shift();
      return { x: h.x + (ctx.azar() - 0.5) * 0.06, y: h.y + (ctx.azar() - 0.5) * 0.05, giro: (ctx.azar() - 0.5) * 14 };
    }

    function colocar(carta) {
      const { ancho: W, alto: H, dpr } = ctx.marco();
      const { medio, el, lugar } = carta;
      const p = Math.min(1.5, Math.max(0.72, medio.ancho / medio.alto));
      const lado = Math.min(H > W ? W * 0.56 : H * 0.62, (Math.max(medio.ancho, medio.alto) * AMPLIACION_MAXIMA) / dpr);
      const fw = p >= 1 ? lado : lado * p;
      const fh = p >= 1 ? lado / p : lado;
      const borde = Math.max(8, lado * 0.035);
      const pie = Math.max(30, lado * 0.12);
      const w = fw + 2 * borde;
      const h = fh + borde + pie;
      const dentro = (v, max) => Math.min(Math.max(v, 16), Math.max(16, max - 16));
      el.style.left = `${dentro(lugar.x * W - w / 2, W - w)}px`;
      el.style.top = `${dentro(lugar.y * H - h / 2, H - h)}px`;
      el.style.width = `${w}px`;
      el.style.height = `${h}px`;
      el.style.padding = `${borde}px ${borde}px 0`;
      el.style.transform = `rotate(${lugar.giro}deg)`;
      el.style.fontSize = `${pie * 0.36}px`;
      el.firstChild.style.height = `${fh}px`;
    }

    function poner(medio, retraso = 0) {
      const el = crear('figure', 'pr-polaroid');
      const hueco = crear('div', 'pr-polaroid__foto');
      hueco.append(medio.nodo);
      el.append(hueco, crear('figcaption', '', fechaLegible(medio.elemento.tomada) || medio.elemento.carpeta || ''));
      const carta = { medio, el, lugar: sitio() };
      cartas.push(carta);
      mesa.append(el);
      colocar(carta);
      cartas.forEach((c) => c.el.classList.toggle('pr-polaroid--atras', c !== carta));
      const g = carta.lugar.giro;
      animar(el, [
        { opacity: 0, transform: `translateY(-5%) scale(1.2) rotate(${g + 6}deg)` },
        { opacity: 1, transform: `translateY(0) scale(1) rotate(${g}deg)` },
      ], { duration: 800, delay: retraso, easing: 'cubic-bezier(.2, .8, .25, 1)', fill: 'backwards' }, ctx);
    }
    // la primera es la protagonista: cae de última y queda encima
    [...medios].reverse().forEach((m, i) => poner(m, 250 + i * 420));

    return {
      visibles: () => cartas.map((c) => c.medio),
      acomodar: () => cartas.forEach(colocar),
      agregar(medio) {
        poner(medio);
        const fuera = cartas.splice(0, Math.max(0, cartas.length - EN_LA_MESA));
        const hecho = Promise.all(fuera.map(({ el }) => new Promise((listo) => {
          el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 500, fill: 'forwards' });
          setTimeout(() => { el.remove(); listo(); }, 500);
        })));
        return { salen: fuera.map((c) => c.medio), hecho };
      },
    };
  },
};
