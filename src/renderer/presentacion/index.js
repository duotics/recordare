// Lo que se ve el 99 % del tiempo. Une el motor, la música, los controles y los datos.
import { crearControles } from './controles.js';
import { crearDatos } from './datos.js';
import { crearMotor } from './motor.js';
import { crearMusica } from './musica.js';
import { TIEMPOS } from './tiempos.js';
import { crear } from './util.js';

const ESCRIBIBLE = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

export function crearPresentacion(raiz, { puente, ajustes: iniciales, alConfigurar, alSinContenido, tiempos: propios, azar = Math.random }) {
  const tiempos = { ...TIEMPOS, ...propios };
  let ajustes = iniciales;
  let iniciada = false;
  let destruida = false;
  let pausado = false; // por quien mira
  let silencio = false;
  let musicaElegida = null; // tecla M: manda sobre el ajuste hasta que este cambie
  let completa = false;
  let hayFoto = false;
  const salidas = [];

  raiz.classList.add('presentacion');
  const escenas = crear('div', 'pr-escenas');
  raiz.append(escenas);
  const datos = crearDatos(raiz, { tiempos, azar });
  const musica = crearMusica({ puente, tiempos, azar });
  const controles = crearControles(raiz, { tiempos, alAccion: accion, alConfigurar: () => alConfigurar?.() });

  const motor = crearMotor({
    contenedor: escenas, puente, ajustes, tiempos, azar,
    silenciado: () => silencio,
    alSonar: (v) => musica.atenuar(v),
    alVacio: (motivo) => alSinContenido?.(motivo),
    alMostrar({ elemento, plantilla, nuevas, juntas }) {
      hayFoto = Boolean(elemento);
      datos.poner(elemento, plantilla, { nuevas, juntas });
      pintarControles();
    },
  });

  function pintarControles() {
    controles.poner({ pausado, favorita: motor.principal()?.favorita, sonido: !silencio, completa, hayFoto });
  }
  const ponerMusica = () => musica.aplicar({ ...ajustes.musica, activa: musicaElegida ?? ajustes.musica.activa });

  async function accion(nombre) {
    if (nombre === 'anterior') motor.anterior();
    else if (nombre === 'siguiente') motor.siguiente();
    else if (nombre === 'pausa') {
      pausado = !pausado;
      motor.pausa('usuario', pausado);
      pausarMusica();
    } else if (nombre === 'sonido') {
      silencio = !silencio;
      musica.silenciar(silencio);
      motor.ajustarSonido();
    } else if (nombre === 'musica') {
      musicaElegida = !musica.activa;
      ponerMusica();
      controles.avisar(musicaElegida ? 'Música activada' : 'Música desactivada');
    } else if (nombre === 'completa') await puente.ventana.completa();
    else if (nombre === 'favorita') await motor.favorita();
    else if (nombre === 'ocultar') {
      const elemento = await motor.ocultar();
      if (elemento) controles.avisar('No volveré a mostrarla', 'Deshacer', () => motor.restaurar(elemento));
    }
    pintarControles();
  }

  const pausas = new Set();
  const pausarMusica = () => musica.pausar(pausado || pausas.size > 0);
  function pausaExterna(motivo, valor) {
    if (valor) pausas.add(motivo); else pausas.delete(motivo);
    motor.pausa(motivo, valor);
    pausarMusica();
  }

  const TECLAS = {
    ArrowLeft: 'anterior', ArrowRight: 'siguiente', ' ': 'pausa', f: 'completa', F11: 'completa',
    s: 'sonido', m: 'musica', '*': 'favorita', b: 'favorita', Delete: 'ocultar',
  };
  function teclas(e) {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target instanceof Element ? e.target : document.body;
    if (t.closest(`[role="dialog"], ${ESCRIBIBLE}`) || document.activeElement?.closest('[role="dialog"]')) return;
    // con el foco en algo de fuera (el mensaje de app.js, otro panel) las teclas son suyas
    if (t !== document.body && t !== document.documentElement && !raiz.contains(t)) return;
    const tecla = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (tecla === 'Tab') return controles.mostrar();
    if (t.closest('button') && (tecla === ' ' || tecla === 'Enter')) return controles.mostrar();
    let hacer = TECLAS[tecla];
    if (tecla === 'c') hacer = 'configurar';
    if (tecla === 'Escape' && completa) hacer = 'salir';
    if (!hacer) return;
    e.preventDefault();
    controles.mostrar();
    if (e.repeat && !['anterior', 'siguiente'].includes(hacer)) return;
    if (hacer === 'configurar') alConfigurar?.();
    else if (hacer === 'salir') puente.ventana.completa(false);
    else if (hayFoto || !['anterior', 'siguiente', 'favorita', 'ocultar'].includes(hacer)) accion(hacer);
  }

  let medida = '';
  let pendiente = 0;
  const vigia = new ResizeObserver(() => {
    const nueva = `${escenas.clientWidth}x${escenas.clientHeight}`;
    if (nueva === medida) return;
    const primera = !medida;
    medida = nueva;
    if (primera) return;
    clearTimeout(pendiente);
    pendiente = setTimeout(() => motor.redimensionar(), 120);
  });

  return {
    iniciar() {
      if (destruida) return;
      if (iniciada) return motor.reintentarYa();
      iniciada = true;
      document.addEventListener('keydown', teclas);
      const visibilidad = () => pausaExterna('oculta', document.hidden);
      document.addEventListener('visibilitychange', visibilidad);
      salidas.push(() => document.removeEventListener('keydown', teclas), () => document.removeEventListener('visibilitychange', visibilidad));
      // al cerrar la app no hay «escena siguiente» que anote la última
      window.addEventListener('pagehide', motor.cerrando);
      salidas.push(() => window.removeEventListener('pagehide', motor.cerrando));
      salidas.push(puente.ventana.alCambiar((v) => { completa = v.completa; pintarControles(); }));
      puente.ventana.estado().then((v) => { completa = v.completa; pintarControles(); }).catch(() => {});
      vigia.observe(escenas);
      datos.aplicar(ajustes.datos);
      ponerMusica();
      pintarControles();
      controles.mostrar(tiempos.controlesAlAbrir);
      motor.arrancar();
    },
    pausar: () => pausaExterna('app', true),
    reanudar: () => pausaExterna('app', false),
    aplicarAjustes(nuevos) {
      if (destruida) return;
      if (JSON.stringify(nuevos.musica) !== JSON.stringify(ajustes.musica)) musicaElegida = null;
      ajustes = nuevos;
      motor.aplicar(nuevos);
      datos.aplicar(nuevos.datos);
      if (iniciada) ponerMusica();
    },
    destruir() {
      if (destruida) return;
      destruida = true;
      salidas.forEach((f) => f?.());
      clearTimeout(pendiente);
      vigia.disconnect();
      motor.destruir();
      musica.destruir();
      controles.destruir();
      datos.destruir();
      escenas.remove();
      raiz.classList.remove('presentacion', 'sin-cursor');
    },
    /** Para las pruebas. */
    _estado: () => ({ ...motor.estado(), pausadoPorUsuario: pausado, silencio, musica: musica.estado() }),
  };
}
