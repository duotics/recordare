// Lo que se ve alrededor de la foto, y el color que tiñe el vidrio.
import { crear } from './util.js';

const NEUTRO = { dominante: [120, 126, 142], arriba: [70, 76, 92], abajo: [32, 35, 44] };
const colores = new WeakMap();

function aHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

function aRgb(h, s, l) {
  const f = (n) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return [f(0), f(8), f(4)];
}

export function analizarColor(medio) {
  let c = colores.get(medio);
  if (c) return c;
  c = NEUTRO;
  try {
    const lienzo = crear('canvas');
    lienzo.width = lienzo.height = 32;
    const ctx = lienzo.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(medio.nodo, 0, 0, 32, 32);
    const p = ctx.getImageData(0, 0, 32, 32).data;
    const cubos = Array.from({ length: 12 }, () => ({ peso: 0, r: 0, g: 0, b: 0 }));
    const media = (desde, hasta) => {
      const s = [0, 0, 0];
      for (let i = desde * 128; i < hasta * 128; i += 4) { s[0] += p[i]; s[1] += p[i + 1]; s[2] += p[i + 2]; }
      return s.map((v) => Math.round(v / ((hasta - desde) * 32)));
    };
    for (let i = 0; i < p.length; i += 4) {
      const [h, s, l] = aHsl([p[i], p[i + 1], p[i + 2]]);
      const peso = s * (1 - Math.abs(2 * l - 1)); // cuánto «color» aporta
      const cubo = cubos[Math.floor(h / 30) % 12];
      cubo.peso += peso; cubo.r += p[i] * peso; cubo.g += p[i + 1] * peso; cubo.b += p[i + 2] * peso;
    }
    const mejor = cubos.reduce((a, b) => (b.peso > a.peso ? b : a));
    const todo = media(0, 32);
    c = {
      dominante: mejor.peso > 12 ? [mejor.r, mejor.g, mejor.b].map((v) => Math.round(v / mejor.peso)) : todo,
      arriba: media(0, 14),
      abajo: media(18, 32),
    };
  } catch { /* píxeles que no se pueden leer: color neutro */ }
  colores.set(medio, c);
  return c;
}

/** «R G B» con luz suficiente para verse sobre el vidrio oscuro. */
export function tinte(medio) {
  const [h, s] = aHsl(analizarColor(medio).dominante);
  return aRgb(h, s < 0.06 ? s : Math.min(0.75, Math.max(0.4, s)), 0.68).join(' ');
}

const apagado = (rgb, luz) => { const [h, s] = aHsl(rgb); return `rgb(${aRgb(h, Math.min(0.55, s), luz).join(' ')})`; };

export function crearFondo(medio, modo, marco) {
  const fondo = crear('div', `pr-fondo pr-fondo--${modo}`);
  if (modo === 'desenfoque') {
    // Un lienzo diminuto ya desenfocado, ampliado por la GPU: cuesta lo mismo en 1080p que en 4K.
    const lienzo = crear('canvas');
    const escala = 192 / Math.max(marco.ancho, marco.alto);
    const w = (lienzo.width = Math.max(8, Math.round(marco.ancho * escala)));
    const h = (lienzo.height = Math.max(8, Math.round(marco.alto * escala)));
    const ctx = lienzo.getContext('2d');
    const margen = 16;
    const k = Math.max((w + 2 * margen) / medio.ancho, (h + 2 * margen) / medio.alto);
    ctx.filter = 'blur(6px) saturate(1.3) brightness(0.58)';
    ctx.drawImage(medio.nodo, (w - medio.ancho * k) / 2, (h - medio.alto * k) / 2, medio.ancho * k, medio.alto * k);
    fondo.append(lienzo);
  } else if (modo === 'color') {
    fondo.style.background = apagado(analizarColor(medio).dominante, 0.2);
  } else if (modo === 'degradado') {
    const c = analizarColor(medio);
    fondo.style.background = `linear-gradient(165deg, ${apagado(c.arriba, 0.32)}, ${apagado(c.abajo, 0.09)})`;
  }
  return fondo;
}
