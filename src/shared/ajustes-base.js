// Fuente única de los ajustes: valores por defecto, opciones válidas y normalización.
// Lo usan el proceso principal, los paneles y la presentación. Sin dependencias.

export const OPCIONES = {
  orden: ['aleatorio', 'nuevas', 'continuo', 'recuerdos'],
  plantilla: ['completa', 'cine', 'vitral', 'polaroid', 'duo', 'mosaico', 'variada'],
  transicion: ['fundido', 'deslizar', 'zoom', 'desenfoque', 'variada'],
  fondo: ['desenfoque', 'color', 'degradado', 'negro'],
  alAbrir: ['completa', 'maximizada', 'ventana'],
};

export const LIMITES = { segundos: [3, 120], maximoSegundos: [0, 600] };

export const AJUSTES_BASE = Object.freeze({
  version: 1,
  configurado: false,
  carpetas: [], // [{ ruta: string, subcarpetas: boolean }]
  sincronizar: true, // buscar cambios al abrir y cada pocos minutos; apagado, solo con el botón
  tipos: { fotos: true, videos: true },
  orden: 'aleatorio',
  repetir: true, // al terminar una vuelta, empezar otra
  segundos: 8,
  plantilla: 'cine',
  transicion: 'fundido',
  fondo: 'desenfoque',
  video: { sonido: true, volumen: 0.8, maximoSegundos: 0 }, // 0 = completo
  musica: { activa: false, carpeta: null, volumen: 0.4, aleatoria: true, bajarConVideo: true },
  datos: { fecha: true, carpeta: false, reloj: false, nueva: true },
  ventana: { alAbrir: 'completa', iniciarConWindows: false, pantallaEncendida: true },
});

const esObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const bool = (v, d) => (typeof v === 'boolean' ? v : d);
const uno = (v, lista, d) => (lista.includes(v) ? v : d);
const num = (v, min, max, d) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : d);

/** Devuelve ajustes completos y válidos a partir de cualquier entrada (archivo viejo, parcial o dañado). */
export function normalizarAjustes(entrada) {
  const e = esObjeto(entrada) ? entrada : {};
  const b = AJUSTES_BASE;
  const sub = (k) => (esObjeto(e[k]) ? e[k] : {});
  const vistas = new Set();
  const carpetas = (Array.isArray(e.carpetas) ? e.carpetas : [])
    .map((c) => (typeof c === 'string' ? { ruta: c } : c))
    .filter((c) => esObjeto(c) && typeof c.ruta === 'string' && c.ruta.trim() !== '')
    .map((c) => ({ ruta: c.ruta, subcarpetas: bool(c.subcarpetas, true) }))
    .filter((c) => {
      const clave = c.ruta.replace(/[\\/]+$/, '').toLowerCase();
      return vistas.has(clave) ? false : vistas.add(clave);
    });
  const tipos = { fotos: bool(sub('tipos').fotos, b.tipos.fotos), videos: bool(sub('tipos').videos, b.tipos.videos) };
  if (!tipos.fotos && !tipos.videos) tipos.fotos = true;
  const v = sub('video'), m = sub('musica'), d = sub('datos'), w = sub('ventana');
  return {
    version: b.version,
    configurado: bool(e.configurado, false) && carpetas.length > 0,
    carpetas,
    sincronizar: bool(e.sincronizar, b.sincronizar),
    tipos,
    orden: uno(e.orden, OPCIONES.orden, b.orden),
    repetir: bool(e.repetir, b.repetir),
    segundos: num(e.segundos, ...LIMITES.segundos, b.segundos),
    plantilla: uno(e.plantilla, OPCIONES.plantilla, b.plantilla),
    transicion: uno(e.transicion, OPCIONES.transicion, b.transicion),
    fondo: uno(e.fondo, OPCIONES.fondo, b.fondo),
    video: {
      sonido: bool(v.sonido, b.video.sonido),
      volumen: num(v.volumen, 0, 1, b.video.volumen),
      maximoSegundos: num(v.maximoSegundos, ...LIMITES.maximoSegundos, b.video.maximoSegundos),
    },
    musica: {
      activa: bool(m.activa, b.musica.activa),
      carpeta: typeof m.carpeta === 'string' && m.carpeta.trim() !== '' ? m.carpeta : null,
      volumen: num(m.volumen, 0, 1, b.musica.volumen),
      aleatoria: bool(m.aleatoria, b.musica.aleatoria),
      bajarConVideo: bool(m.bajarConVideo, b.musica.bajarConVideo),
    },
    datos: { fecha: bool(d.fecha, b.datos.fecha), carpeta: bool(d.carpeta, b.datos.carpeta), reloj: bool(d.reloj, b.datos.reloj), nueva: bool(d.nueva, b.datos.nueva) },
    ventana: {
      alAbrir: uno(w.alAbrir, OPCIONES.alAbrir, b.ventana.alAbrir),
      iniciarConWindows: bool(w.iniciarConWindows, b.ventana.iniciarConWindows),
      pantallaEncendida: bool(w.pantallaEncendida, b.ventana.pantallaEncendida),
    },
  };
}

/** Mezcla un cambio parcial (un nivel de profundidad) y normaliza. */
export function mezclarAjustes(actuales, cambio) {
  const salida = { ...actuales };
  for (const [k, v] of Object.entries(esObjeto(cambio) ? cambio : {})) {
    salida[k] = esObjeto(v) && esObjeto(actuales?.[k]) ? { ...actuales[k], ...v } : v;
  }
  return normalizarAjustes(salida);
}
