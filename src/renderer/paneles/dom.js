// Construcción de DOM sin innerHTML: todo texto (nombres, rutas) entra como nodo de texto.
const PROPIEDADES = new Set(['value', 'checked', 'disabled', 'tabIndex', 'loading', 'decoding']);

function poner(nodo, atributos, hijos) {
  for (const [clave, valor] of Object.entries(atributos ?? {})) {
    if (valor === null || valor === undefined) continue;
    if (clave.startsWith('on')) nodo.addEventListener(clave.slice(2), valor);
    else if (PROPIEDADES.has(clave)) nodo[clave] = valor;
    else nodo.setAttribute(clave === 'clase' ? 'class' : clave, String(valor));
  }
  for (const hijo of hijos.flat(Infinity)) {
    if (hijo === null || hijo === undefined || hijo === false) continue;
    nodo.append(hijo instanceof Node ? hijo : String(hijo));
  }
  return nodo;
}

export const h = (etiqueta, atributos, ...hijos) => poner(document.createElement(etiqueta), atributos, hijos);
export const s = (etiqueta, atributos, ...hijos) => poner(document.createElementNS('http://www.w3.org/2000/svg', etiqueta), atributos, hijos);

const ICONOS = {
  carpeta: 'M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  cerrar: 'M6 6l12 12M18 6L6 18',
  mas: 'M12 5v14M5 12h14',
  listo: 'M5 12.5l4.5 4.5L19 7.5',
  atras: 'M15 5l-7 7 7 7',
  imagen: 'M4 5h16v14H4zM4 16l5-5 4 4 2.5-2.5L20 17M15.5 9h.01',
  video: 'M4 6h11v12H4zM15 10l5-3v10l-5-3',
  musica: 'M9 18V5l11-2v12M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 15a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  pantalla: 'M3 5h18v12H3zM8 21h8M12 17v4',
  barajar: 'M4 7h3c5 0 5 10 10 10h3M4 17h3c1.7 0 2.8-1.2 3.7-2.8M13.3 9.8C14.2 8.200 15.3 7 17 7h3M17 4l3 3-3 3M17 14l3 3-3 3',
  nuevo: 'M12 3l1.8 5.7L19.5 10.500l-5.7 1.8L12 18l-1.800-5.700L4.500 10.500l5.700-1.800zM18.5 16v5M16 18.500h5',
  fecha: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5',
  recuerdo: 'M3.500 12a8.500 8.500 0 1 0 2.700-6.200M3.500 4v4.500H8M12 8v4.500l3 2',
  corazon: 'M12 20s-7.500-4.600-7.500-10.200A4.300 4.300 0 0 1 12 7a4.300 4.300 0 0 1 7.500 2.800C19.500 15.400 12 20 12 20z',
  ocultar: 'M3 3l18 18M10.500 5.200A9.600 9.600 0 0 1 12 5c6 0 9.500 7 9.500 7a17 17 0 0 1-3 3.900M6.500 6.700C4 8.500 2.500 12 2.500 12s3.500 7 9.500 7c1.600 0 3-.4 4.200-1.100M9.900 9.900a3 3 0 0 0 4.200 4.200',
  abrir: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
  reintentar: 'M20 12a8 8 0 1 1-2.400-5.700M20 4v4.500h-4.500',
  deslizadores: 'M4 7h10M18 7h2M4 17h4M12 17h8M16 4.500v5M10 14.500v5',
  libro: 'M5 4.500h11a3 3 0 0 1 3 3V20H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11M9 8.500h6',
  roto: 'M5 4h9l5 5v11H5zM14 4v5h5M8 13l3 2-2 2 3 2',
};

export function icono(nombre, clase = 'pn-icono') {
  return s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false', class: clase }, s('path', { d: ICONOS[nombre] ?? '' }));
}

const numeroEs = new Intl.NumberFormat('es-ES', { useGrouping: 'always' });
export const cifra = (n) => numeroEs.format(n ?? 0);
export const plural = (n, uno, varios) => `${cifra(n)} ${n === 1 ? uno : varios}`;

export function duracion(seg) {
  if (seg < 60) return plural(seg, 'segundo', 'segundos');
  const min = Math.floor(seg / 60);
  const resto = seg % 60;
  return resto ? `${min} min ${resto} s` : plural(min, 'minuto', 'minutos');
}

const relativo = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });
export function hace(iso, ahora = Date.now()) {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const min = Math.round((t - ahora) / 60000);
  if (min > -1) return 'ahora mismo';
  if (min > -60) return relativo.format(min, 'minute');
  if (min > -1440) return relativo.format(Math.round(min / 60), 'hour');
  if (min > -43200) return relativo.format(Math.round(min / 1440), 'day');
  return new Date(t).toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' });
}

export const nombreDeRuta = (ruta) => ruta.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || ruta;

let serie = 0;
export const idUnico = (base) => `${base}-${++serie}`;

const enfocables = 'button, input, select, textarea, a[href], [tabindex]';
/** Elementos a los que de verdad se llega con Tab dentro de `zona`. */
export function paradas(zona) {
  const radios = new Map();
  const lista = [...zona.querySelectorAll(enfocables)].filter((e) => !e.disabled && e.tabIndex >= 0 && !e.closest('[inert]') && e.getClientRects().length > 0);
  // Un grupo de radios es una sola parada: el marcado (o el primero).
  for (const e of lista) if (e.type === 'radio' && (!radios.has(e.name) || e.checked)) radios.set(e.name, e);
  return lista.filter((e) => e.type !== 'radio' || radios.get(e.name) === e);
}

/**
 * Aísla un panel del resto de la app: las teclas no llegan a la presentación y Tab da la vuelta dentro.
 * `zona()` dice dónde está atrapado el foco en cada momento (panel o confirmación). Devuelve la función que lo suelta.
 */
export function atraparTeclado(velo, zona, { alEscape } = {}) {
  const tecla = (ev) => {
    ev.stopPropagation();
    // Quien abrió el panel puede seguir sosteniendo Enter o Espacio: la repetición no debe pulsar nada.
    if (ev.repeat && (ev.key === 'Enter' || ev.key === ' ')) return ev.preventDefault();
    if (ev.key === 'Escape') {
      ev.preventDefault();
      alEscape?.();
    } else if (ev.key === 'Tab') {
      const lista = paradas(zona());
      if (!lista.length) return ev.preventDefault();
      const i = lista.indexOf(document.activeElement);
      const fuera = i === -1 && !zona().contains(document.activeElement);
      if (ev.shiftKey && (i === 0 || fuera)) { ev.preventDefault(); lista.at(-1).focus(); }
      else if (!ev.shiftKey && (i === lista.length - 1 || fuera)) { ev.preventDefault(); lista[0].focus(); }
    }
  };
  const soltarTecla = (ev) => ev.stopPropagation();
  const volver = (ev) => { if (!velo.contains(ev.target)) (paradas(zona())[0] ?? velo).focus(); };
  // Si el control enfocado desaparece, el foco cae en <body> y las teclas ya no pasan por el velo.
  const huerfana = (ev) => { if (ev.target === document.body && velo.isConnected) { if (ev.type === 'keydown') tecla(ev); else ev.stopPropagation(); } };
  velo.addEventListener('keydown', tecla);
  velo.addEventListener('keyup', soltarTecla);
  document.addEventListener('focusin', volver);
  window.addEventListener('keydown', huerfana, true);
  window.addEventListener('keyup', huerfana, true);
  return () => {
    velo.removeEventListener('keydown', tecla);
    velo.removeEventListener('keyup', soltarTecla);
    document.removeEventListener('focusin', volver);
    window.removeEventListener('keydown', huerfana, true);
    window.removeEventListener('keyup', huerfana, true);
  };
}
