// La barra de vidrio, la píldora «Mantén presionado para configurar» y el aviso con «Deshacer».
import { cambiarIcono, icono, nodo } from './iconos.js';
import { crear } from './util.js';

const BOTONES = [
  ['anterior', 'anterior', 'Anterior'],
  ['pausa', 'pausa', 'Pausar'],
  ['siguiente', 'siguiente', 'Siguiente'],
  null,
  ['favorita', 'favorita', 'Favorita'],
  ['ocultar', 'ocultar', 'No mostrar más'],
  null,
  ['sonido', 'sonido', 'Silenciar'],
  ['completa', 'completa', 'Pantalla completa'],
];

export function crearControles(raiz, { tiempos, alAccion, alConfigurar }) {
  const panel = crear('div', 'pr-controles oculto');
  const barra = crear('div', 'vidrio vidrio--pildora pr-barra');
  barra.setAttribute('role', 'toolbar');
  barra.setAttribute('aria-label', 'Controles de la presentación');
  const botones = {};
  for (const def of BOTONES) {
    if (!def) { barra.append(crear('span', 'pr-separador')); continue; }
    const [accion, dibujo, nombre] = def;
    const b = crear('button', 'boton boton--icono');
    b.type = 'button';
    b.dataset.accion = accion;
    b.title = nombre;
    b.setAttribute('aria-label', nombre);
    b.append(icono(dibujo));
    b.addEventListener('click', () => { alAccion(accion); mostrar(); });
    b.addEventListener('mousedown', (e) => e.preventDefault()); // que el clic no deje el foco: espacio sigue siendo pausa
    botones[accion] = b;
    barra.append(b);
  }

  const pildora = crear('button', 'vidrio vidrio--pildora pr-pildora');
  pildora.type = 'button';
  pildora.setAttribute('aria-label', 'Configurar: mantén presionado (o sostén Enter o Espacio)');
  const anillo = nodo('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' });
  const avance = nodo('circle', { cx: 12, cy: 12, r: 9, class: 'pr-anillo' });
  anillo.append(nodo('circle', { cx: 12, cy: 12, r: 9, class: 'pr-anillo__via' }), avance);
  pildora.append(anillo, crear('span', '', 'Mantén presionado para configurar'));

  const aviso = crear('div', 'vidrio vidrio--pildora vidrio--denso pr-toast');
  aviso.hidden = true;
  aviso.setAttribute('role', 'status');
  const avisoTexto = crear('span');
  const avisoBoton = crear('button', 'boton');
  avisoBoton.type = 'button';
  aviso.append(avisoTexto, avisoBoton);

  panel.append(aviso, pildora, barra);
  raiz.append(panel);

  let reloj = 0;
  let relojAviso = 0;
  let encima = false;
  let ultimoPunto = '';

  function ocultar() {
    clearTimeout(reloj);
    if (encima || sosteniendo || panel.querySelector(':focus-visible')) { reloj = setTimeout(ocultar, tiempos.ocultarControles); return; }
    if (panel.contains(document.activeElement)) document.activeElement.blur();
    panel.classList.add('oculto');
    raiz.classList.add('sin-cursor');
  }
  function mostrar(ms = tiempos.ocultarControles) {
    panel.classList.remove('oculto');
    raiz.classList.remove('sin-cursor');
    clearTimeout(reloj);
    reloj = setTimeout(ocultar, ms);
  }

  // ── sostener para configurar ─────────────────────────────
  let sosteniendo = 0;
  let animacion = null;
  function sostener() {
    if (sosteniendo) return;
    mostrar();
    pildora.classList.add('sosteniendo');
    animacion = avance.animate([{ strokeDashoffset: 56.55 }, { strokeDashoffset: 0 }], { duration: tiempos.sostener, fill: 'forwards' });
    sosteniendo = setTimeout(() => { soltar(); alConfigurar(); }, tiempos.sostener);
  }
  function soltar() {
    clearTimeout(sosteniendo);
    sosteniendo = 0;
    animacion?.cancel();
    animacion = null;
    pildora.classList.remove('sosteniendo');
  }
  pildora.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    sostener();
  });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel', 'blur']) pildora.addEventListener(ev, soltar);
  pildora.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    if (!e.repeat) sostener();
  });
  pildora.addEventListener('keyup', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); soltar(); }
  });
  pildora.addEventListener('contextmenu', (e) => e.preventDefault()); // el toque largo abre el menú

  // ── cuándo aparecen ──────────────────────────────────────
  const movimiento = (e) => {
    const punto = `${e.screenX},${e.screenY}`;
    if (e.type === 'pointermove' && punto === ultimoPunto) return;
    ultimoPunto = punto;
    mostrar();
  };
  raiz.addEventListener('pointermove', movimiento);
  raiz.addEventListener('pointerdown', movimiento);
  for (const el of [barra, pildora, aviso]) {
    el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') encima = true; });
    el.addEventListener('pointerleave', () => { encima = false; });
  }

  function cerrarAviso() {
    clearTimeout(relojAviso);
    aviso.hidden = true;
    encima = false;
  }

  return {
    mostrar,
    ocultar,
    poner({ pausado, favorita, sonido, completa, hayFoto }) {
      const estado = (b, dibujo, nombre, pulsado) => {
        cambiarIcono(b, dibujo);
        b.title = nombre;
        b.setAttribute('aria-label', nombre);
        if (pulsado !== undefined) b.setAttribute('aria-pressed', pulsado);
      };
      estado(botones.pausa, pausado ? 'seguir' : 'pausa', pausado ? 'Reanudar' : 'Pausar');
      estado(botones.favorita, 'favorita', favorita ? 'Quitar de favoritas' : 'Favorita', String(Boolean(favorita)));
      estado(botones.sonido, sonido ? 'sonido' : 'mudo', sonido ? 'Silenciar' : 'Activar el sonido');
      estado(botones.completa, completa ? 'salir' : 'completa', completa ? 'Salir de pantalla completa' : 'Pantalla completa');
      for (const k of ['anterior', 'siguiente', 'favorita', 'ocultar']) botones[k].disabled = !hayFoto;
    },
    avisar(texto, textoBoton, accion) {
      cerrarAviso();
      avisoTexto.textContent = texto;
      avisoBoton.textContent = textoBoton ?? '';
      avisoBoton.hidden = !accion;
      avisoBoton.onclick = () => { cerrarAviso(); accion?.(); };
      aviso.hidden = false;
      relojAviso = setTimeout(cerrarAviso, tiempos.deshacer);
    },
    destruir() {
      clearTimeout(reloj);
      cerrarAviso();
      soltar();
      raiz.removeEventListener('pointermove', movimiento);
      raiz.removeEventListener('pointerdown', movimiento);
      panel.remove();
    },
  };
}
