// Piezas que comparten el asistente y los ajustes. Todas reciben un contexto:
//   { puente, leer(): ajustes, cambiar(parcial): Promise, pendientes: Set<() => void> }
import { OPCIONES, LIMITES } from '../../shared/ajustes-base.js';
import { h, icono, duracion, idUnico, nombreDeRuta } from './dom.js';

export function filaInterruptor({ texto, detalle, activo, alCambiar, clave }) {
  const id = idUnico('pn-int');
  const entrada = h('input', { type: 'checkbox', role: 'switch', clase: 'interruptor', id, checked: activo, 'data-clave': clave, onchange: () => alCambiar(entrada.checked, entrada) });
  const fila = h('label', { clase: 'pn-fila', for: id },
    h('span', { clase: 'pn-fila-texto' }, h('span', { clase: 'pn-fila-titulo' }, texto), detalle && h('span', { clase: 'pn-nota' }, detalle)),
    entrada);
  return { fila, entrada };
}

/** Deslizador sobre una escala de valores. Guarda al soltar, o cada 250 ms mientras se arrastra. */
export function filaDeslizador(ctx, { texto, escala, valor, formato, alCambiar, clave }) {
  const id = idUnico('pn-des');
  let indice = escala.reduce((mejor, v, i) => (Math.abs(v - valor) < Math.abs(escala[mejor] - valor) ? i : mejor), 0);
  const lectura = h('span', { clase: 'pn-valor' }, formato(valor));
  const entrada = h('input', { type: 'range', clase: 'deslizador', id, min: 0, max: escala.length - 1, step: 1, value: indice, 'aria-valuetext': formato(valor), 'data-clave': clave });
  const rellenar = () => entrada.style.setProperty('--valor', (indice / (escala.length - 1)) * 100);
  let reloj = null;
  let porGuardar = null;
  const vaciar = () => {
    clearTimeout(reloj);
    reloj = null;
    ctx.pendientes.delete(vaciar);
    if (porGuardar === null) return;
    const v = porGuardar;
    porGuardar = null;
    alCambiar(v);
  };
  entrada.addEventListener('input', () => {
    indice = Number(entrada.value);
    porGuardar = escala[indice];
    lectura.textContent = formato(porGuardar);
    entrada.setAttribute('aria-valuetext', lectura.textContent);
    rellenar();
    ctx.pendientes.add(vaciar);
    reloj ??= setTimeout(vaciar, 250);
  });
  entrada.addEventListener('change', vaciar);
  rellenar();
  return h('div', { clase: 'pn-deslizador' }, h('div', { clase: 'pn-deslizador-cabeza' }, h('label', { for: id }, texto), lectura), entrada);
}

/** Grupo de opciones excluyentes hecho con radios nativos (flechas y Espacio funcionan solos). */
export function grupoOpciones({ leyenda, opciones, valor, alCambiar, clase, clave, ocultarLeyenda }) {
  const nombre = idUnico(`pn-${clave}`);
  return h('fieldset', { clase: `pn-grupo ${clase}`, 'data-clave': clave },
    h('legend', { clase: ocultarLeyenda ? 'pn-solo-lector' : 'pn-subtitulo' }, leyenda),
    h('div', { clase: 'pn-opciones' }, opciones.map((o) => h('label', { clase: 'pn-opcion' },
      h('input', { type: 'radio', name: nombre, value: o.valor, checked: o.valor === valor, onchange: () => alCambiar(o.valor) }),
      o.vista,
      h('span', { clase: 'pn-opcion-texto' },
        h('span', { clase: 'pn-opcion-titulo' }, o.titulo, o.insignia && h('span', { clase: 'pn-insignia' }, o.insignia)),
        o.detalle && h('span', { clase: 'pn-nota' }, o.detalle)),
      h('span', { clase: 'pn-marca' }, icono('listo'))))));
}

// --- Miniaturas: cada una imita con CSS lo que hace la plantilla o el fondo de verdad ---
const foto = (escena, extra = '') => h('i', { clase: `pn-foto pn-foto--${escena} ${extra}` });
const lienzo = (tipo, ...hijos) => h('span', { clase: `pn-mini pn-mini--${tipo}`, 'aria-hidden': 'true' }, hijos);

const PLANTILLAS = {
  completa: ['Completa', () => [foto('a', 'pn-desenfocada'), foto('a', 'pn-centro')]],
  cine: ['Cine', () => [foto('b', 'pn-llena')]],
  vitral: ['Vitral', () => [foto('c', 'pn-desenfocada'), h('i', { clase: 'pn-marco' }, foto('c'))]],
  polaroid: ['Polaroid', () => ['a', 'b', 'd'].map((e, i) => h('i', { clase: `pn-polaroid pn-polaroid--${i + 1}` }, foto(e), h('i', { clase: 'pn-fecha' })))],
  duo: ['Dúo', () => [foto('d', 'pn-vertical'), foto('a', 'pn-vertical')]],
  mosaico: ['Mosaico', () => [foto('b', 'pn-grande'), foto('a'), h('i', { clase: 'pn-relevo' }, foto('c'), foto('d'))]],
  variada: ['Variada', () => [
    h('i', { clase: 'pn-turno pn-turno--1' }, foto('b', 'pn-llena')),
    h('i', { clase: 'pn-turno pn-turno--2' }, foto('d', 'pn-vertical'), foto('a', 'pn-vertical')),
    h('i', { clase: 'pn-turno pn-turno--3' }, foto('c', 'pn-grande'), foto('a'), foto('d'))]],
};

const FONDOS = {
  desenfoque: ['Desenfoque', () => [foto('a', 'pn-desenfocada'), foto('a', 'pn-alta')]],
  color: ['Color de la foto', () => [foto('a', 'pn-alta')]],
  degradado: ['Degradado', () => [foto('a', 'pn-alta')]],
  negro: ['Negro', () => [foto('a', 'pn-alta')]],
};

export function selectorPlantilla(ctx) {
  return grupoOpciones({ leyenda: 'Plantilla', clase: 'pn-plantillas', clave: 'plantilla', valor: ctx.leer().plantilla,
    opciones: OPCIONES.plantilla.map((v) => ({ valor: v, titulo: PLANTILLAS[v][0], vista: lienzo(v, PLANTILLAS[v][1]()) })),
    alCambiar: (plantilla) => ctx.cambiar({ plantilla }) });
}

export function selectorFondo(ctx) {
  return grupoOpciones({ leyenda: 'Fondo cuando la foto no llena la pantalla', clase: 'pn-fondos', clave: 'fondo', valor: ctx.leer().fondo,
    opciones: OPCIONES.fondo.map((v) => ({ valor: v, titulo: FONDOS[v][0], vista: lienzo(`fondo-${v}`, FONDOS[v][1]()) })),
    alCambiar: (fondo) => ctx.cambiar({ fondo }) });
}

const SEGUNDOS = [3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20, 25, 30, 40, 50, 60, 75, 90, 120].filter((n) => n >= LIMITES.segundos[0] && n <= LIMITES.segundos[1]);
export function deslizadorSegundos(ctx) {
  return filaDeslizador(ctx, { texto: 'Tiempo por foto', clave: 'segundos', escala: SEGUNDOS, valor: ctx.leer().segundos, formato: duracion, alCambiar: (segundos) => ctx.cambiar({ segundos }) });
}

export const PORCENTAJES = Array.from({ length: 21 }, (_, i) => i / 20);
export const porcentaje = (v) => `${Math.round(v * 100)} %`;

const ORDENES = {
  aleatorio: ['Todas por igual', 'Al azar, sin repetir ninguna hasta que salgan todas. Tus favoritas salen dos veces', 'barajar'],
  nuevas: ['Primero las no vistas', 'Lo que aún no has visto va delante; después, todas por igual', 'nuevo'],
  continuo: ['En orden de fecha', 'De la más antigua a la más nueva, y sigue donde te quedaste', 'fecha'],
  recuerdos: ['Un día como hoy', 'Fotos de estas fechas en otros años', 'recuerdo'],
};
export function selectorOrden(ctx) {
  return grupoOpciones({ leyenda: 'Orden', ocultarLeyenda: true, clase: 'pn-ordenes', clave: 'orden', valor: ctx.leer().orden,
    opciones: OPCIONES.orden.map((v) => ({ valor: v, titulo: ORDENES[v][0], detalle: ORDENES[v][1], insignia: v === 'aleatorio' ? 'Recomendada' : null, vista: h('span', { clase: 'pn-opcion-icono' }, icono(ORDENES[v][2])) })),
    alCambiar: (orden) => ctx.cambiar({ orden }) });
}

const AL_ABRIR = {
  completa: ['Pantalla completa', 'Solo la foto. Como un marco'],
  maximizada: ['Maximizada', 'Grande, con la barra de tareas a la vista'],
  ventana: ['En una ventana', 'Para tenerla al lado de otras cosas'],
};
export function bloquePantalla(ctx) {
  const { ventana } = ctx.leer();
  return h('div', { clase: 'pn-bloque' },
    grupoOpciones({ leyenda: 'Al abrir', clase: 'pn-al-abrir', clave: 'alAbrir', valor: ventana.alAbrir,
      opciones: OPCIONES.alAbrir.map((v) => ({ valor: v, titulo: AL_ABRIR[v][0], detalle: AL_ABRIR[v][1] })),
      alCambiar: (alAbrir) => ctx.cambiar({ ventana: { alAbrir } }) }),
    filaInterruptor({ texto: 'Abrir al encender el equipo', detalle: 'Recordare arranca junto con Windows', clave: 'iniciarConWindows', activo: ventana.iniciarConWindows,
      alCambiar: (iniciarConWindows) => ctx.cambiar({ ventana: { iniciarConWindows } }) }).fila,
    filaInterruptor({ texto: 'Mantener la pantalla encendida', detalle: 'Mientras pasan las fotos no se apaga ni se bloquea', clave: 'pantallaEncendida', activo: ventana.pantallaEncendida,
      alCambiar: (pantallaEncendida) => ctx.cambiar({ ventana: { pantallaEncendida } }) }).fila);
}

const esMusica = (nombre) => /^(mi )?(m[uú]sica|music)/i.test(nombre);
const claveRuta = (ruta) => ruta.replace(/[\\/]+$/, '').toLowerCase();

/** Carpetas elegidas, sugeridas y qué tipo de archivos mostrar. `minima`: cuántas no se pueden quitar. */
export function bloqueCarpetas(ctx, { minima = 0 } = {}) {
  const lista = h('ul', { clase: 'pn-carpetas', 'aria-label': 'Carpetas elegidas' });
  const sugeridas = h('div', { clase: 'pn-sugeridas', role: 'group', 'aria-label': 'Carpetas sugeridas' });
  const aviso = h('p', { clase: 'pn-nota', role: 'status' });
  const botonElegir = h('button', { type: 'button', clase: 'boton pn-elegir', onclick: elegir }, icono('mas', 'pn-icono'), 'Elegir carpetas…');

  function guardar(carpetas) {
    ctx.cambiar({ carpetas });
    pintar();
  }

  async function elegir() {
    let rutas = [];
    try { rutas = await ctx.puente.carpetas.elegir({ titulo: 'Elige las carpetas con tus fotos', multiple: true }); }
    catch { aviso.textContent = 'No se pudo abrir el selector de carpetas.'; return; }
    if (!rutas?.length) return;
    guardar([...ctx.leer().carpetas, ...rutas.map((ruta) => ({ ruta, subcarpetas: true }))]);
  }

  function pintar() {
    const { carpetas } = ctx.leer();
    const puestas = new Set(carpetas.map((c) => claveRuta(c.ruta)));
    for (const b of sugeridas.children) {
      const dentro = puestas.has(claveRuta(b.dataset.ruta));
      b.setAttribute('aria-pressed', String(dentro));
      b.disabled = dentro && carpetas.length <= minima;
    }
    lista.replaceChildren(...carpetas.map((c, i) => {
      const nombre = nombreDeRuta(c.ruta);
      const idSub = idUnico('pn-sub');
      return h('li', { clase: 'pn-carpeta' },
        icono('carpeta'),
        h('span', { clase: 'pn-carpeta-texto', title: c.ruta }, h('span', { clase: 'pn-fila-titulo' }, nombre), h('span', { clase: 'pn-nota pn-ruta' }, c.ruta)),
        h('label', { clase: 'pn-sub', for: idSub }, 'Subcarpetas',
          h('input', { type: 'checkbox', role: 'switch', clase: 'interruptor', id: idSub, checked: c.subcarpetas, 'data-clave': 'subcarpetas',
            onchange: (ev) => {
              const marcado = ev.target.checked;
              guardar(ctx.leer().carpetas.map((x, j) => (j === i ? { ...x, subcarpetas: marcado } : x)));
              lista.children[i]?.querySelector('input')?.focus();
            } })),
        h('button', { type: 'button', clase: 'boton boton--icono pn-quitar', 'aria-label': `Quitar ${nombre}`, title: carpetas.length <= minima ? 'Necesito al menos una carpeta' : 'Quitar de la lista', disabled: carpetas.length <= minima,
          onclick: () => {
            guardar(ctx.leer().carpetas.filter((_, j) => j !== i));
            (lista.children[Math.min(i, lista.children.length - 1)]?.querySelector('.pn-quitar:not(:disabled)') ?? botonElegir).focus();
          } }, icono('cerrar')));
    }));
    lista.hidden = carpetas.length === 0;
    aviso.textContent = minima && carpetas.length === minima ? 'Para quitar esta, añade otra primero: necesito al menos una carpeta.' : '';
  }

  ctx.puente.carpetas.sugeridas().then((todas) => {
    sugeridas.replaceChildren(...todas.filter((c) => !esMusica(c.nombre)).map((c) => h('button', { type: 'button', clase: 'pn-sugerida', 'data-ruta': c.ruta, title: c.ruta,
      onclick: () => {
        const actuales = ctx.leer().carpetas;
        const sin = actuales.filter((x) => claveRuta(x.ruta) !== claveRuta(c.ruta));
        guardar(sin.length === actuales.length ? [...actuales, { ruta: c.ruta, subcarpetas: true }] : sin);
      } },
      icono(/video/i.test(c.nombre) ? 'video' : 'imagen'), h('span', { clase: 'pn-fila-titulo' }, c.nombre), h('span', { clase: 'pn-marca' }, icono('listo')))));
    pintar();
  }).catch(() => {});

  const tipos = h('div', { clase: 'pn-tipos' });
  const avisoTipos = h('p', { clase: 'pn-nota', role: 'status' });
  const interruptores = [['fotos', 'Fotos'], ['videos', 'Videos']].map(([clave, texto]) => filaInterruptor({ texto, clave, activo: ctx.leer().tipos[clave],
    alCambiar: (marcado, entrada) => {
      const actuales = ctx.leer().tipos;
      if (!marcado && !actuales[clave === 'fotos' ? 'videos' : 'fotos']) {
        entrada.checked = true;
        avisoTipos.textContent = 'Deja al menos una de las dos: fotos o videos.';
        return;
      }
      avisoTipos.textContent = '';
      ctx.cambiar({ tipos: { [clave]: marcado } });
    } }));
  tipos.append(...interruptores.map((i) => i.fila));

  pintar();
  return h('div', { clase: 'pn-bloque' }, sugeridas, lista, botonElegir, aviso, h('h3', { clase: 'pn-subtitulo' }, 'Qué mostrar'), tipos, avisoTipos);
}

/** Carpeta de música y volumen. `completo` añade activar, orden y bajar con video (ajustes). */
export function bloqueMusica(ctx, { completo = false } = {}) {
  const nodo = h('div', { clase: 'pn-bloque' });
  let sugerida = null;
  let error = '';

  async function usar(carpeta) {
    await ctx.cambiar({ musica: { carpeta, activa: carpeta !== null } });
  }
  async function elegir() {
    try {
      const [ruta] = (await ctx.puente.carpetas.elegir({ titulo: 'Elige la carpeta de música', multiple: false })) ?? [];
      if (!ruta) return false;
      usar(ruta);
      error = '';
      pintar('.pn-elegir');
      return true;
    } catch {
      error = 'No se pudo abrir el selector de carpetas.';
      pintar('.pn-elegir');
      return false;
    }
  }

  function pintar(enfocar) {
    const { musica } = ctx.leer();
    const partes = [];
    if (completo) {
      partes.push(filaInterruptor({ texto: 'Música de fondo', clave: 'musicaActiva', activo: musica.activa && !!musica.carpeta,
        alCambiar: async (marcado, entrada) => {
          if (marcado && !ctx.leer().musica.carpeta) { if (!(await elegir())) entrada.checked = false; else nodo.querySelector('[data-clave=musicaActiva]').focus(); return; }
          ctx.cambiar({ musica: { activa: marcado } });
        } }).fila);
    }
    if (musica.carpeta) {
      partes.push(h('div', { clase: 'pn-carpeta' }, icono('musica'),
        h('span', { clase: 'pn-carpeta-texto', title: musica.carpeta }, h('span', { clase: 'pn-fila-titulo' }, nombreDeRuta(musica.carpeta)), h('span', { clase: 'pn-nota pn-ruta' }, musica.carpeta)),
        h('button', { type: 'button', clase: 'boton boton--icono pn-quitar', 'aria-label': 'Quitar la música', title: 'Quitar la música', onclick: () => { usar(null); pintar('.pn-elegir'); } }, icono('cerrar'))));
    }
    const botones = [h('button', { type: 'button', clase: 'boton pn-elegir', onclick: elegir }, icono('carpeta'), musica.carpeta ? 'Cambiar carpeta…' : 'Elegir carpeta de música…')];
    if (!musica.carpeta && sugerida) botones.push(h('button', { type: 'button', clase: 'boton pn-usar-sugerida', title: sugerida.ruta, onclick: () => { usar(sugerida.ruta); pintar('.pn-elegir'); } }, icono('musica'), `Usar «${sugerida.nombre}»`));
    partes.push(h('div', { clase: 'pn-botones' }, botones));
    if (error) partes.push(h('p', { clase: 'pn-error', role: 'alert' }, error));
    if (musica.carpeta) {
      partes.push(filaDeslizador(ctx, { texto: 'Volumen de la música', clave: 'musicaVolumen', escala: PORCENTAJES, valor: musica.volumen, formato: porcentaje, alCambiar: (volumen) => ctx.cambiar({ musica: { volumen } }) }));
      if (completo) {
        partes.push(filaInterruptor({ texto: 'Mezclar las canciones', clave: 'aleatoria', activo: musica.aleatoria, alCambiar: (aleatoria) => ctx.cambiar({ musica: { aleatoria } }) }).fila);
        partes.push(filaInterruptor({ texto: 'Bajar la música con los videos', detalle: 'Para que se oiga el video', clave: 'bajarConVideo', activo: musica.bajarConVideo, alCambiar: (bajarConVideo) => ctx.cambiar({ musica: { bajarConVideo } }) }).fila);
      }
    }
    nodo.replaceChildren(...partes);
    if (enfocar) nodo.querySelector(enfocar)?.focus();
  }

  ctx.puente.carpetas.sugeridas().then((todas) => {
    sugerida = todas.find((c) => esMusica(c.nombre)) ?? null;
    if (sugerida && !ctx.leer().musica.carpeta) pintar(nodo.contains(document.activeElement) ? '.pn-elegir' : null);
  }).catch(() => {});
  pintar();
  return nodo;
}
