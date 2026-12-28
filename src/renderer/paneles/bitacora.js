// La bitácora: avance de la vuelta, lo último mostrado, archivos apartados y ocultas.
import { h, s, icono, cifra, plural, hace } from './dom.js';
import { listaPaginada } from './lista.js';

const MOTIVOS = { danado: 'Dañado', formato: 'Formato que este equipo no abre', tiempo: 'Tardó demasiado' };
const VISTAS = [['resumen', 'Resumen'], ['recientes', 'Últimas'], ['problematicos', 'Problemáticos'], ['ocultas', 'Ocultas']];

function miniatura(e) {
  const marco = h('span', { clase: 'pn-miniatura' });
  const suplente = () => icono(e.tipo === 'video' ? 'video' : e.motivo ? 'roto' : 'imagen');
  const origen = e.miniatura ?? (e.tipo === 'foto' ? e.url : null);
  if (!origen) marco.append(suplente());
  else {
    const img = h('img', { alt: '', loading: 'lazy', decoding: 'async', src: origen });
    img.addEventListener('error', () => img.replaceWith(suplente()), { once: true });
    marco.append(img);
  }
  return marco;
}

const textos = (e, ...lineas) => h('span', { clase: 'pn-elemento-texto' },
  h('span', { clase: 'pn-fila-titulo pn-nombre', title: e.nombre }, e.nombre),
  lineas.filter(Boolean).map((l) => h('span', { clase: 'pn-nota' }, l)));

function accion(nombre, etiqueta, alPulsar, extra = {}) {
  return h('button', { type: 'button', clase: `boton boton--icono pn-accion-${nombre}`, 'aria-label': etiqueta, title: etiqueta, onclick: alPulsar, ...extra },
    icono({ abrir: 'abrir', favorita: 'corazon', ocultar: 'ocultar', reintentar: 'reintentar' }[nombre]));
}

function grafico(porDia) {
  const max = Math.max(1, ...porDia.map((d) => d.vistas));
  const total = porDia.reduce((t, d) => t + d.vistas, 0);
  const fecha = (dia) => {
    const [a, m, d] = dia.split('-').map(Number);
    return new Date(a, m - 1, d).toLocaleDateString('es', { day: 'numeric', month: 'long' });
  };
  const ancho = 10;
  const base = `${plural(total, 'vista', 'vistas')} en 30 días · el día de más, ${cifra(total ? max : 0)}`;
  const lectura = h('p', { clase: 'pn-nota pn-lectura' }, base);
  const barras = porDia.map((d, i) => {
    const alto = d.vistas ? Math.max(3, (d.vistas / max) * 96) : 1.5;
    const texto = `${fecha(d.dia)}: ${plural(d.vistas, 'vista', 'vistas')}`;
    return s('g', { class: 'pn-barra' },
      s('title', {}, texto),
      s('rect', { class: 'pn-barra-zona', x: i * ancho, y: 0, width: ancho, height: 100 }),
      s('rect', { class: d.vistas ? 'pn-barra-valor' : 'pn-barra-cero', x: i * ancho + 1.5, y: 100 - alto, width: ancho - 3, height: alto, rx: 1.5 }));
  });
  barras.forEach((g) => {
    g.addEventListener('pointerenter', () => { lectura.textContent = g.firstChild.textContent; });
    g.addEventListener('pointerleave', () => { lectura.textContent = base; });
  });
  return h('figure', { clase: 'pn-grafico' },
    h('figcaption', { clase: 'pn-subtitulo' }, 'Últimos 30 días'),
    s('svg', { viewBox: `0 0 ${porDia.length * ancho || 1} 100`, preserveAspectRatio: 'none', role: 'img', 'aria-label': base }, barras),
    h('div', { clase: 'pn-eje', 'aria-hidden': 'true' }, h('span', {}, porDia[0] ? fecha(porDia[0].dia) : ''), h('span', {}, 'Hoy')),
    lectura,
    h('table', { clase: 'pn-solo-lector' }, h('caption', {}, 'Vistas por día'),
      porDia.map((d) => h('tr', {}, h('th', { scope: 'row' }, fecha(d.dia)), h('td', {}, d.vistas)))));
}

/** `ctx`: { puente, leer, confirmar({titulo, texto, accion, origen}) , avisar(texto) } */
export function seccionBitacora(ctx, { vista = 'resumen', raizScroll }) {
  const { biblioteca } = ctx.puente;
  let actual = VISTAS.some(([v]) => v === vista) ? vista : 'resumen';
  let lista = null;
  let datos = null;
  let turno = 0;

  const cuentas = {};
  const botones = VISTAS.map(([v, texto]) => {
    cuentas[v] = h('span', { clase: 'pn-cuenta', hidden: true });
    return h('button', { type: 'button', clase: 'pn-chip', 'data-vista': v, 'aria-pressed': v === actual, onclick: () => mostrar(v) }, texto, cuentas[v]);
  });
  const cuerpo = h('div', { clase: 'pn-bloque' });
  const nodo = h('div', { clase: 'pn-bloque' }, h('div', { clase: 'pn-chips', role: 'group', 'aria-label': 'Qué ver de la bitácora' }, botones), cuerpo);

  async function estadisticas() {
    datos = await biblioteca.estadisticas();
    for (const [v, n] of [['problematicos', datos.problematicos], ['ocultas', datos.ocultas]]) {
      cuentas[v].textContent = cifra(n);
      cuentas[v].hidden = !n;
    }
    return datos;
  }

  async function resumen() {
    const mio = ++turno;
    let e;
    try { e = await estadisticas(); }
    catch { if (mio === turno) cuerpo.replaceChildren(h('p', { clase: 'pn-vacio' }, 'No se pudo leer la bitácora.')); return; }
    if (mio !== turno || actual !== 'resumen') return;
    const { mostradas, pendientes, numero } = e.vuelta;
    const total = mostradas + pendientes;
    const relleno = h('i');
    relleno.style.width = `${total ? (mostradas / total) * 100 : 0}%`;
    const vuelta = h('button', { type: 'button', clase: 'boton pn-otra-vuelta', onclick: () => ctx.confirmar({
      titulo: '¿Empezar otra vuelta?',
      texto: [`Se pierde el avance de esta vuelta: ${plural(mostradas, 'archivo que ya salió vuelve', 'archivos que ya salieron vuelven')} a estar pendiente${mostradas === 1 ? '' : 's'}.`,
        'En orden de fecha, vuelve a empezar por la primera. El historial, tus favoritas y las ocultas se conservan. Tus fotos no se tocan.'],
      accion: 'Empezar otra vuelta', origen: '.pn-otra-vuelta',
      hacer: async () => { await biblioteca.reiniciarVuelta(); ctx.avisar('Empezó una vuelta nueva.'); await resumen(); },
    }) }, icono('reintentar'), 'Empezar otra vuelta');
    const borrar = h('button', { type: 'button', clase: 'boton boton--peligro pn-borrar-historial', onclick: () => ctx.confirmar({
      titulo: '¿Borrar el historial?',
      texto: ['Se pierde todo el registro de lo que has visto: el avance de la vuelta, las veces que salió cada foto, el gráfico de 30 días y la lista de últimas mostradas. No se puede deshacer.',
        'Tus favoritas y las ocultas se conservan. Tus fotos no se tocan.'],
      accion: 'Borrar historial', peligro: true, origen: '.pn-borrar-historial',
      hacer: async () => { await biblioteca.borrarHistorial(); ctx.avisar('Historial borrado.'); await resumen(); },
    }) }, 'Borrar historial');
    const enfocado = cuerpo.contains(document.activeElement) ? document.activeElement.classList[document.activeElement.classList.length - 1] : null;
    cuerpo.replaceChildren(
      h('div', { clase: 'pn-vuelta' },
        h('p', { clase: 'pn-vuelta-cifra' }, total ? ['Has visto ', h('strong', {}, cifra(mostradas)), ` de ${cifra(total)}`] : 'Todavía no hay fotos'),
        h('div', { clase: 'pn-medidor', role: 'progressbar', 'aria-label': 'Avance de la vuelta', 'aria-valuemin': 0, 'aria-valuemax': total, 'aria-valuenow': mostradas }, relleno),
        total ? h('p', { clase: 'pn-nota' }, pendientes ? `Vuelta ${cifra(numero)} · faltan ${cifra(pendientes)} para verlas todas` : `Vuelta ${cifra(numero)} completa`) : null),
      h('dl', { clase: 'pn-datos' },
        [['Nunca vistas', e.nuncaVistas], ['Favoritas', e.favoritas], ['Fotos', e.fotos], ['Videos', e.videos]].map(([t, n]) => h('div', {}, h('dt', {}, t), h('dd', {}, cifra(n))))),
      grafico(e.porDia ?? []),
      h('div', { clase: 'pn-botones' }, vuelta, borrar));
    if (enfocado) cuerpo.querySelector(`.${enfocado}`)?.focus();
  }

  function filaReciente(e) {
    const li = h('li', { clase: 'pn-elemento' });
    let favorita = !!e.favorita;
    const marcar = async (cambio) => {
      try { await biblioteca.marcar(e.id, cambio); return true; }
      catch { ctx.avisar('No se pudo guardar el cambio.'); return false; }
    };
    const normal = () => {
      const corazon = accion('favorita', `Favorita: ${e.nombre}`, async () => {
        if (await marcar({ favorita: !favorita })) { favorita = !favorita; corazon.setAttribute('aria-pressed', String(favorita)); }
      }, { 'aria-pressed': favorita });
      li.replaceChildren(miniatura(e), textos(e, `${e.carpeta} · ${hace(e.vistaEn)}`),
        h('span', { clase: 'pn-acciones' },
          accion('abrir', `Abrir ubicación de ${e.nombre}`, () => biblioteca.abrirUbicacion(e.id)),
          corazon,
          accion('ocultar', `No mostrar más: ${e.nombre}`, async () => { if (await marcar({ oculta: true })) { oculta(); estadisticas().catch(() => {}); } })));
    };
    const oculta = () => {
      const deshacer = h('button', { type: 'button', clase: 'boton pn-deshacer', onclick: async () => { if (await marcar({ oculta: false })) { normal(); li.querySelector('.pn-accion-ocultar').focus(); estadisticas().catch(() => {}); } } }, 'Deshacer');
      li.replaceChildren(miniatura(e), textos(e, 'Ya no se mostrará'), deshacer);
      deshacer.focus();
    };
    normal();
    return li;
  }

  function quitarFila(li) {
    const vecino = li.nextElementSibling ?? li.previousElementSibling;
    lista?.quitar(li);
    (vecino?.querySelector('button') ?? botones.find((b) => b.dataset.vista === actual)).focus();
    estadisticas().catch(() => {});
  }

  function filaProblema(e) {
    const li = h('li', { clase: 'pn-elemento' });
    li.append(miniatura(e),
      textos(e, h('span', { clase: 'pn-motivo' }, MOTIVOS[e.motivo] ?? 'No se pudo abrir'), `${e.carpeta} · ${hace(e.desde)}`),
      h('span', { clase: 'pn-acciones' },
        accion('abrir', `Abrir ubicación de ${e.nombre}`, () => biblioteca.abrirUbicacion(e.id)),
        accion('reintentar', `Reintentar ${e.nombre}`, async () => {
          try { await biblioteca.reintentar([e.id]); quitarFila(li); ctx.avisar('Volverá a intentarse en la presentación.'); }
          catch { ctx.avisar('No se pudo reintentar.'); }
        })));
    return li;
  }

  function filaOculta(e) {
    const li = h('li', { clase: 'pn-elemento' });
    li.append(miniatura(e), textos(e, e.carpeta),
      h('span', { clase: 'pn-acciones' },
        accion('abrir', `Abrir ubicación de ${e.nombre}`, () => biblioteca.abrirUbicacion(e.id)),
        h('button', { type: 'button', clase: 'boton pn-mostrar', 'aria-label': `Volver a mostrar ${e.nombre}`, title: 'Volver a mostrar', onclick: async () => {
          try { await biblioteca.marcar(e.id, { oculta: false }); quitarFila(li); }
          catch { ctx.avisar('No se pudo guardar el cambio.'); }
        } }, 'Mostrar')));
    return li;
  }

  function mostrar(v) {
    actual = v;
    turno++;
    lista?.destruir();
    lista = null;
    botones.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.vista === v)));
    cuerpo.replaceChildren();
    raizScroll.scrollTop = 0;
    if (v === 'resumen') return void resumen();
    estadisticas().catch(() => {});
    if (v === 'recientes') {
      lista = listaPaginada({ etiqueta: 'Últimas mostradas', raizScroll, pedir: (n) => biblioteca.recientes(n), clave: (e) => `${e.id}|${e.vistaEn}`, fila: filaReciente,
        vacio: 'Todavía no se ha mostrado nada. Vuelve después de ver unas cuantas fotos.' });
      cuerpo.append(lista.nodo);
    } else if (v === 'ocultas') {
      lista = listaPaginada({ etiqueta: 'Ocultas', raizScroll, pedir: (n) => biblioteca.ocultas(n), clave: (e) => e.id, fila: filaOculta,
        vacio: 'No has ocultado nada. Con «No mostrar más» una foto deja de salir y aparece aquí.' });
      cuerpo.append(lista.nodo);
    } else {
      const todos = h('button', { type: 'button', clase: 'boton pn-reintentar-todos', hidden: true, onclick: async () => {
        todos.disabled = true;
        try {
          const n = await biblioteca.reintentar('todos');
          ctx.avisar(`${plural(n, 'archivo vuelve', 'archivos vuelven')} a la presentación.`);
          await lista.recargar();
          estadisticas().catch(() => {});
          botones.find((b) => b.dataset.vista === actual).focus();
        } catch { ctx.avisar('No se pudo reintentar.'); }
        todos.disabled = false;
      } }, icono('reintentar'), 'Reintentar todos');
      lista = listaPaginada({ etiqueta: 'Archivos problemáticos', raizScroll, pedir: (n) => biblioteca.problematicos(n), clave: (e) => e.id, fila: filaProblema,
        vacio: [h('strong', {}, 'Todo en orden'), h('span', {}, 'No hay ningún archivo apartado.')],
        alContar: (n) => { todos.hidden = n === 0; } });
      cuerpo.append(h('p', { clase: 'pn-explica' }, 'La presentación salta estos archivos sola: no tienes que hacer nada. Si arreglaste alguno, reinténtalo.'), h('div', { clase: 'pn-botones' }, todos), lista.nodo);
    }
  }

  mostrar(actual);
  return {
    nodo,
    refrescar: () => { if (actual === 'resumen') resumen(); else { lista?.recargar(); estadisticas().catch(() => {}); } },
    destruir: () => { turno++; lista?.destruir(); },
  };
}
