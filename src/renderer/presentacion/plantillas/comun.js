import { encajar, ubicar } from '../geometria.js';
import { crear } from '../util.js';

export function figura(medio, clase) {
  const f = crear('figure', clase);
  f.append(medio.nodo);
  return f;
}

export const centrar = (el, ancho, alto, marco, dy = 0) => ubicar(el, (marco.ancho - ancho) / 2, (marco.alto - alto) / 2 + dy, ancho, alto);

/** La foto entera y centrada; si es pequeña, en una tarjeta en vez de estirarla. */
export function entera(fig, medio, marco, { ancho = 1, alto = 1 } = {}) {
  const tope = medio.tipo === 'video' ? Infinity : undefined;
  const r = encajar(medio, marco.ancho * ancho, marco.alto * alto, marco.dpr, tope);
  const tarjeta = r.limitada && r.ancho < marco.ancho * 0.92 && r.alto < marco.alto * 0.92;
  const borde = tarjeta ? Math.round(Math.min(marco.ancho, marco.alto) * 0.011) : 0;
  fig.classList.toggle('pr-tarjeta', tarjeta);
  fig.style.padding = `${borde}px`;
  // franjas de menos de un 1 % se ven como un defecto: se cierran
  const w = ancho === 1 && marco.ancho - r.ancho < marco.ancho * 0.01 ? marco.ancho : r.ancho;
  const h = alto === 1 && marco.alto - r.alto < marco.alto * 0.01 ? marco.alto : r.alto;
  centrar(fig, w + 2 * borde, h + 2 * borde, marco);
}

export function animar(el, cuadros, opciones, ctx) {
  if (!ctx.reducido) el.animate(cuadros, { fill: 'both', ...opciones });
}
