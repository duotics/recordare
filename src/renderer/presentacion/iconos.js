const TRAZOS = {
  anterior: 'M6 5v14M19 5.5v13L9.5 12z',
  siguiente: 'M18 5v14M5 5.5v13l9.5-6.500z',
  pausa: 'M8.5 5v14M15.500 5v14',
  seguir: 'M7.500 5l12 7-12 7z',
  favorita: 'M12 20s-7.500-4.600-9-9.200C2 7.400 4.300 4.500 7.400 4.500c2 0 3.600 1.100 4.600 2.800 1-1.700 2.600-2.800 4.600-2.800 3.100 0 5.400 2.900 4.400 6.300C19.500 15.400 12 20 12 20z',
  ocultar: 'M4 4l16 16M10.600 5.600A9 9 0 0 1 12 5.500c5.500 0 9 6.500 9 6.500a16 16 0 0 1-2.400 3.200M6.800 7C4.500 8.600 3 12 3 12s3.500 6.500 9 6.500c1.500 0 2.900-.500 4-1.200M10 10a2.800 2.800 0 0 0 4 4',
  sonido: 'M4 9.500v5h3.500L13 19V5L7.500 9.500zM16.500 9a4.200 4.200 0 0 1 0 6M19 6.500a8 8 0 0 1 0 11',
  mudo: 'M4 9.500v5h3.500L13 19V5L7.500 9.500zM16.500 9.500l5 5M21.500 9.500l-5 5',
  completa: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  salir: 'M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5',
};
const NS = 'http://www.w3.org/2000/svg';

export function nodo(etiqueta, atributos = {}) {
  const e = document.createElementNS(NS, etiqueta);
  for (const [k, v] of Object.entries(atributos)) e.setAttribute(k, v);
  return e;
}

export function icono(nombre) {
  const svg = nodo('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' });
  svg.append(nodo('path', { d: TRAZOS[nombre] }));
  return svg;
}

export function cambiarIcono(boton, nombre) {
  boton.querySelector('path').setAttribute('d', TRAZOS[nombre]);
}
