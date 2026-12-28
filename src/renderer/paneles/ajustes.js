// Panel lateral de ajustes sobre la presentación. Guarda cada cambio al vuelo.
import { OPCIONES, LIMITES, mezclarAjustes, normalizarAjustes } from '../../shared/ajustes-base.js';
import { h, icono, cifra, plural, duracion, atraparTeclado, idUnico, hace } from './dom.js';
import { bloqueCarpetas, selectorPlantilla, selectorFondo, deslizadorSegundos, selectorOrden, bloqueMusica, bloquePantalla,
  filaInterruptor, filaDeslizador, grupoOpciones, PORCENTAJES, porcentaje } from './controles.js';
import { seccionBitacora } from './bitacora.js';

const SECCIONES = [
  ['carpetas', 'Carpetas', 'carpeta'],
  ['presentacion', 'Presentación', 'imagen'],
  ['orden', 'Orden', 'barajar'],
  ['video', 'Video y música', 'musica'],
  ['pantalla', 'Pantalla', 'pantalla'],
  ['bitacora', 'Bitácora', 'libro'],
];
const TRANSICIONES = { fundido: 'Fundido', deslizar: 'Deslizar', zoom: 'Zoom', desenfoque: 'Desenfoque', variada: 'Variada' };
const MAXIMOS = [0, 10, 15, 20, 30, 45, 60, 90, 120, 180, 300, 600].filter((n) => n <= LIMITES.maximoSegundos[1]);

/** Quién la hace. Los enlaces se abren en el navegador; la app no se conecta a nada. */
export function enlace(puente, cual, texto) {
  return h('button', { type: 'button', clase: 'pn-enlace', role: 'link', onclick: () => { puente.app.abrir(cual).catch(() => {}); } }, texto);
}

/** Admite «Presentación», «musica», «problematicos»… y devuelve [sección, vista de la bitácora]. */
function destino(seccion) {
  const s = String(seccion ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  if (['problematicos', 'ocultas', 'recientes'].includes(s)) return ['bitacora', s];
  if (s.startsWith('video') || s === 'musica') return ['video'];
  return [SECCIONES.some(([id]) => id === s) ? s : 'carpetas'];
}

export function montarAjustes(raiz, { puente, ajustes, seccion }) {
  return new Promise((resolver) => {
    const previo = document.activeElement;
    let actuales = normalizarAjustes(ajustes);
    let envio = 0;
    const enCurso = new Set();
    let limpiar = [];
    let escaneo = null;
    let dejarCambios;

    const aviso = h('p', { clase: 'pn-aviso', role: 'status' });
    let relojAviso;
    const avisar = (texto) => {
      aviso.textContent = texto;
      clearTimeout(relojAviso);
      relojAviso = setTimeout(() => { aviso.textContent = ''; }, 5000);
    };

    const ctx = {
      puente,
      leer: () => actuales,
      pendientes: new Set(),
      avisar,
      confirmar,
      cambiar(parcial) {
        actuales = mezclarAjustes(actuales, parcial);
        const mio = ++envio;
        const p = Promise.resolve(puente.ajustes.guardar(parcial))
          .then((nuevos) => { if (mio === envio && nuevos) actuales = nuevos; })
          .catch(() => avisar('No se pudo guardar el cambio.'))
          .finally(() => enCurso.delete(p));
        enCurso.add(p);
        return p;
      },
    };

    // --- Armazón ---
    function creditos() {
      const version = h('span', {}, 'Recordare');
      puente.app.info().then((i) => { version.textContent = `Recordare ${i.version}`; }).catch(() => {});
      return h('footer', { clase: 'pn-creditos' }, h('span', {}, version, ' · ', enlace(puente, 'descargas', 'Descargas')),
        h('span', {}, 'Desarrollado por DUOTICS · ', enlace(puente, 'duotics', 'duotics.dev')));
    }
    const idTitulo = idUnico('pn-ajustes');
    const idPanel = idUnico('pn-contenido');
    const contenido = h('div', { clase: 'pn-contenido', id: idPanel, role: 'tabpanel' });
    const pestanas = SECCIONES.map(([id, texto, dibujo]) => h('button', { type: 'button', role: 'tab', clase: 'pn-pestana', id: `${idPanel}-${id}`, 'aria-controls': idPanel, 'data-seccion': id, onclick: () => ir(id) },
      icono(dibujo), h('span', {}, texto)));
    const barra = h('div', { clase: 'pn-pestanas', role: 'tablist', 'aria-label': 'Secciones', onkeydown: (ev) => {
      const paso = { ArrowRight: 1, ArrowLeft: -1, Home: -pestanas.length, End: pestanas.length }[ev.key];
      if (!paso) return;
      ev.preventDefault();
      const i = pestanas.indexOf(document.activeElement);
      const n = ev.key === 'Home' ? 0 : ev.key === 'End' ? pestanas.length - 1 : (i + paso + pestanas.length) % pestanas.length;
      ir(pestanas[n].dataset.seccion);
      pestanas[n].focus();
    } }, pestanas);
    const marco = h('div', { clase: 'pn-marco-panel' },
      h('header', { clase: 'pn-panel-cabeza' }, h('h2', { id: idTitulo }, 'Ajustes'),
        h('button', { type: 'button', clase: 'boton boton--icono pn-cerrar', 'aria-label': 'Cerrar ajustes', title: 'Cerrar (Esc)', onclick: () => cerrar() }, icono('cerrar'))),
      barra, contenido, aviso, creditos());
    const panel = h('aside', { clase: 'vidrio pn-panel', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': idTitulo, tabIndex: -1 }, marco);
    let pulsadoEnVelo = false;
    const velo = h('div', { clase: 'pn-velo',
      onpointerdown: (ev) => { pulsadoEnVelo = ev.target === velo; },
      onclick: (ev) => { if (pulsadoEnVelo && ev.target === velo) cerrar(); } }, panel);

    // --- Confirmación propia, dentro del panel ---
    let dialogo = null;
    function cancelarConfirmacion() {
      if (!dialogo) return;
      const { nodo, origen } = dialogo;
      dialogo = null;
      nodo.remove();
      marco.inert = false;
      (marco.querySelector(origen) ?? panel).focus();
    }
    function confirmar({ titulo, texto, accion, peligro, origen, hacer }) {
      const id = idUnico('pn-confirmar');
      const no = h('button', { type: 'button', clase: 'boton pn-cancelar', onclick: cancelarConfirmacion }, 'Cancelar');
      const si = h('button', { type: 'button', clase: `boton pn-aceptar ${peligro ? 'pn-aceptar--peligro' : 'boton--principal'}`, onclick: async () => {
        si.disabled = true;
        try { await hacer(); } catch { avisar('No se pudo completar.'); }
        cancelarConfirmacion();
      } }, accion);
      const nodo = h('div', { clase: 'pn-confirmar' },
        h('div', { clase: 'pn-confirmar-caja', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': id, 'aria-describedby': `${id}-t` },
          h('h3', { id }, titulo), h('div', { id: `${id}-t` }, texto.map((t) => h('p', {}, t))), h('div', { clase: 'pn-botones' }, no, si)));
      dialogo = { nodo, origen };
      marco.inert = true;
      panel.append(nodo);
      no.focus();
    }

    // --- Escaneo ---
    let cajaEscaneo = null;
    let ultima = null; // { en, nuevas }
    function pintarEscaneo() {
      if (!cajaEscaneo) return;
      const { estado, detalle, boton, barraProgreso } = cajaEscaneo;
      const activo = !!escaneo?.activo;
      boton.setAttribute('aria-disabled', String(activo));
      barraProgreso.hidden = !activo;
      const r = escaneo?.resumen;
      if (escaneo?.error) { estado.textContent = 'No se pudo completar la búsqueda.'; detalle.textContent = ''; }
      else if (activo) { estado.textContent = `Buscando… ${plural(escaneo.encontradas ?? 0, 'archivo', 'archivos')}`; detalle.textContent = escaneo.carpeta ?? ''; }
      else if (r) {
        estado.textContent = r.cancelado ? 'Búsqueda interrumpida.' : `Al día: ${plural(r.total, 'archivo', 'archivos')}.`;
        detalle.textContent = r.cancelado ? '' : [plural(r.nuevas, 'nuevo', 'nuevos'), plural(r.cambiadas, 'cambiado', 'cambiados'), `${cifra(r.quitadas)} que ya no ${r.quitadas === 1 ? 'está' : 'están'}`, r.errores ? `${cifra(r.errores)} que no se pudieron leer` : null].filter(Boolean).join(' · ');
      } else { estado.textContent = ultima ? `Sincronizado ${hace(ultima.en)}.` : 'Aún no se ha sincronizado.'; detalle.textContent = ultima?.nuevas ? plural(ultima.nuevas, 'archivo nuevo', 'archivos nuevos') : ''; }
    }
    let biblioteca = null;
    const dejarProgreso = puente.biblioteca.alProgreso((p) => {
      escaneo = p;
      pintarEscaneo();
      if (!p.activo) biblioteca?.refrescar();
    });
    async function escanear() {
      escaneo = { activo: true, encontradas: 0, carpeta: '' };
      pintarEscaneo();
      try {
        const resumen = await puente.biblioteca.escanear();
        if (!resumen?.cancelado) escaneo = { activo: false, resumen };
      } catch {
        escaneo = { activo: false, error: true };
      }
      pintarEscaneo();
    }
    function crearCajaEscaneo() {
      const estado = h('p', { clase: 'pn-fila-titulo', role: 'status' });
      const detalle = h('p', { clase: 'pn-nota' });
      const barraProgreso = h('div', { clase: 'pn-medidor pn-medidor--espera', 'aria-hidden': 'true', hidden: true }, h('i'));
      const boton = h('button', { type: 'button', clase: 'boton pn-buscar', onclick: () => { if (boton.getAttribute('aria-disabled') !== 'true') escanear(); } }, icono('reintentar'), 'Sincronizar ahora');
      cajaEscaneo = { estado, detalle, boton, barraProgreso };
      pintarEscaneo();
      puente.biblioteca.estadisticas().then((e) => { ultima = e.sincronizada ?? null; pintarEscaneo(); }).catch(() => {});
      return h('div', { clase: 'pn-bloque' }, h('h3', { clase: 'pn-subtitulo' }, 'Fotos nuevas'),
        filaInterruptor({ texto: 'Sincronizar automáticamente', detalle: 'Al abrir y cada pocos minutos. Si lo apagas, solo cuando pulses el botón', clave: 'sincronizar', activo: actuales.sincronizar,
          alCambiar: (sincronizar) => ctx.cambiar({ sincronizar }) }).fila,
        h('div', { clase: 'pn-escaneo' }, estado, detalle, barraProgreso, boton));
    }

    // --- Secciones ---
    const vistas = {
      // Al cambiar las carpetas, el proceso principal vuelve a buscar solo: aquí basta con mostrar el avance.
      carpetas: () => [bloqueCarpetas(ctx, { minima: 1 }), crearCajaEscaneo()],
      presentacion: () => [
        selectorPlantilla(ctx), selectorFondo(ctx),
        grupoOpciones({ leyenda: 'Transición entre fotos', clase: 'pn-transiciones', clave: 'transicion', valor: actuales.transicion,
          opciones: OPCIONES.transicion.map((v) => ({ valor: v, titulo: TRANSICIONES[v] })), alCambiar: (transicion) => ctx.cambiar({ transicion }) }),
        deslizadorSegundos(ctx),
        h('h3', { clase: 'pn-subtitulo' }, 'Datos sobre la foto'),
        [['fecha', 'Fecha en que se tomó'], ['carpeta', 'Nombre de la carpeta'], ['reloj', 'Reloj'], ['nueva', 'Insignia «Nueva» en las recién llegadas']].map(([clave, texto]) =>
          filaInterruptor({ texto, clave, activo: actuales.datos[clave], alCambiar: (v) => ctx.cambiar({ datos: { [clave]: v } }) }).fila),
      ],
      orden: () => [selectorOrden(ctx),
        filaInterruptor({ texto: 'Volver a empezar al terminar', detalle: 'Cuando ya salieron todas, empieza otra vuelta', clave: 'repetir', activo: actuales.repetir, alCambiar: (repetir) => ctx.cambiar({ repetir }) }).fila],
      video: () => [
        h('h3', { clase: 'pn-subtitulo' }, 'Videos'),
        filaInterruptor({ texto: 'Sonido de los videos', clave: 'sonido', activo: actuales.video.sonido, alCambiar: (sonido) => ctx.cambiar({ video: { sonido } }) }).fila,
        filaDeslizador(ctx, { texto: 'Volumen de los videos', clave: 'videoVolumen', escala: PORCENTAJES, valor: actuales.video.volumen, formato: porcentaje, alCambiar: (volumen) => ctx.cambiar({ video: { volumen } }) }),
        filaDeslizador(ctx, { texto: 'Duración máxima de cada video', clave: 'maximoSegundos', escala: MAXIMOS, valor: actuales.video.maximoSegundos, formato: (v) => (v ? duracion(v) : 'Completo'), alCambiar: (maximoSegundos) => ctx.cambiar({ video: { maximoSegundos } }) }),
        h('h3', { clase: 'pn-subtitulo' }, 'Música'),
        bloqueMusica(ctx, { completo: true }),
      ],
      pantalla: () => [bloquePantalla(ctx)],
      bitacora: (vista) => {
        biblioteca = seccionBitacora(ctx, { vista, raizScroll: contenido });
        limpiar.push(() => { biblioteca.destruir(); biblioteca = null; });
        return [biblioteca.nodo];
      },
    };

    function vaciarPendientes() {
      for (const vaciar of [...ctx.pendientes]) vaciar();
    }
    function ir(id, vista) {
      vaciarPendientes();
      limpiar.forEach((f) => f());
      limpiar = [];
      cajaEscaneo = null;
      for (const b of pestanas) {
        const esta = b.dataset.seccion === id;
        b.setAttribute('aria-selected', String(esta));
        b.tabIndex = esta ? 0 : -1;
      }
      contenido.setAttribute('aria-labelledby', `${idPanel}-${id}`);
      contenido.replaceChildren(h('div', { clase: `pn-seccion pn-seccion--${id}` }, vistas[id](vista)));
      contenido.scrollTop = 0;
    }

    // --- Abrir y cerrar ---
    let cerrado = false;
    async function cerrar() {
      if (cerrado) return;
      cerrado = true;
      vaciarPendientes();
      dejarProgreso?.();
      dejarCambios?.();
      limpiar.forEach((f) => f());
      limpiar = [];
      soltar();
      clearTimeout(relojAviso);
      velo.classList.add('pn-saliendo');
      await Promise.all([...enCurso, new Promise((r) => setTimeout(r, 220))]);
      velo.remove();
      if (previo?.isConnected && previo !== document.body) previo.focus();
      resolver();
    }

    raiz.append(velo);
    const soltar = atraparTeclado(velo, () => dialogo?.nodo ?? panel, { alEscape: () => (dialogo ? cancelarConfirmacion() : cerrar()) });
    const [inicial, vista] = destino(seccion);
    dejarCambios = puente.ajustes.alCambiar?.((a) => { if (!enCurso.size) actuales = normalizarAjustes(a); });
    ir(inicial, vista);
    pestanas.find((b) => b.dataset.seccion === inicial).focus();
  });
}
