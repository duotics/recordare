// Asistente de la primera vez. No se puede cerrar sin terminar.
import { mezclarAjustes, normalizarAjustes } from '../../shared/ajustes-base.js';
import { h, s, icono, atraparTeclado } from './dom.js';
import { bloqueCarpetas, selectorPlantilla, selectorFondo, deslizadorSegundos, selectorOrden, bloqueMusica, bloquePantalla } from './controles.js';

function cielo() {
  const colina = (clase, d) => s('svg', { class: `pn-colina ${clase}`, viewBox: '0 0 1440 320', preserveAspectRatio: 'none' }, s('path', { d }));
  return h('div', { clase: 'pn-cielo', 'aria-hidden': 'true' },
    h('i', { clase: 'pn-sol' }), h('i', { clase: 'pn-nube pn-nube--1' }), h('i', { clase: 'pn-nube pn-nube--2' }), h('i', { clase: 'pn-nube pn-nube--3' }),
    colina('pn-colina--lejos', 'M0 190C160 120 300 110 470 175S760 240 930 165S1250 90 1440 160V320H0Z'),
    colina('pn-colina--media', 'M0 230C200 180 330 260 560 235S880 150 1080 215S1330 250 1440 215V320H0Z'),
    colina('pn-colina--cerca', 'M0 275C240 240 420 300 700 278S1150 235 1440 285V320H0Z'));
}

export function montarAsistente(raiz, { puente, ajustes }) {
  return new Promise((resolver) => {
    let borrador = normalizarAjustes(ajustes);
    const cambiar = (parcial) => {
      borrador = mezclarAjustes(borrador, parcial);
      revisar();
      return Promise.resolve();
    };
    const ctx = { puente, leer: () => borrador, cambiar, pendientes: new Set() };

    const pasos = [
      { id: 'bienvenida', titulo: 'Recordare', entradilla: 'Un marco digital que recuerda lo que ya te mostró, para que salgan todas tus fotos y no siempre las mismas.' },
      { id: 'carpetas', titulo: '¿Dónde están tus fotos?', entradilla: 'Elige una o varias carpetas. Recordare solo las lee: no mueve ni borra nada.', crear: () => [bloqueCarpetas(ctx)] },
      { id: 'aspecto', titulo: '¿Cómo quieres verlas?', entradilla: 'Puedes cambiarlo cuando quieras.', crear: () => [selectorPlantilla(ctx), selectorFondo(ctx), deslizadorSegundos(ctx)] },
      { id: 'orden', titulo: '¿En qué orden?', entradilla: 'Recordare lleva la cuenta de lo que ya salió.', crear: () => [selectorOrden(ctx)] },
      { id: 'musica', titulo: '¿Con música?', entradilla: 'Es opcional. Elige una carpeta con canciones o sigue sin ella.', crear: () => [bloqueMusica(ctx)] },
      { id: 'abrir', titulo: 'Para terminar', entradilla: 'Cómo se abre Recordare.', crear: () => [bloquePantalla(ctx)] },
    ];

    let actual = 0;
    let pista = null;
    const barra = h('div', { clase: 'pn-avance', role: 'progressbar', 'aria-label': 'Avance', 'aria-valuemin': 1, 'aria-valuemax': pasos.length - 1 },
      pasos.slice(1).map(() => h('i')));
    const cuenta = h('span', { clase: 'pn-nota' });
    const cabeza = h('header', { clase: 'pn-asistente-cabeza' }, barra, cuenta);
    const cuerpo = h('div', { clase: 'pn-asistente-cuerpo' });
    const mensaje = h('p', { clase: 'pn-pista', role: 'alert' });
    const atras = h('button', { type: 'button', clase: 'boton pn-atras', onclick: () => ir(actual - 1) }, icono('atras'), 'Atrás');
    const seguir = h('button', { type: 'button', clase: 'boton boton--principal pn-seguir', onclick: avanzar });
    const pie = h('footer', { clase: 'pn-asistente-pie' }, atras, mensaje, seguir);
    const tarjeta = h('section', { clase: 'vidrio pn-tarjeta', role: 'dialog', 'aria-modal': 'true', tabIndex: -1 }, cabeza, cuerpo, pie);
    const velo = h('div', { clase: 'pn-asistente' }, cielo(), tarjeta);

    function revisar() {
      const falta = pasos[actual].id === 'carpetas' && borrador.carpetas.length === 0;
      seguir.setAttribute('aria-disabled', String(falta));
      pista = falta ? 'Elige al menos una carpeta para continuar: sin ella no hay fotos que mostrar.' : '';
      mensaje.textContent = pista;
      mensaje.classList.remove('pn-pista--llama');
      seguir.textContent = actual === 0 ? 'Empezar' : actual === pasos.length - 1 ? 'Ver mis fotos'
        : pasos[actual].id === 'musica' && !borrador.musica.carpeta ? 'Seguir sin música' : 'Continuar';
    }

    function ir(n) {
      actual = Math.max(0, Math.min(pasos.length - 1, n));
      const paso = pasos[actual];
      const titulo = h('h1', { clase: 'pn-titulo', id: `pn-titulo-${paso.id}`, tabIndex: -1 }, paso.titulo);
      cuerpo.replaceChildren(h('div', { clase: `pn-paso pn-paso--${paso.id}` }, titulo, h('p', { clase: 'pn-entradilla' }, paso.entradilla), paso.crear?.() ?? []));
      cuerpo.scrollTop = 0;
      tarjeta.setAttribute('aria-labelledby', titulo.id);
      tarjeta.dataset.paso = paso.id;
      cabeza.hidden = actual === 0;
      atras.hidden = actual === 0;
      barra.setAttribute('aria-valuenow', actual);
      barra.setAttribute('aria-valuetext', `Paso ${actual} de ${pasos.length - 1}`);
      [...barra.children].forEach((t, i) => t.classList.toggle('pn-hecho', i < actual));
      cuenta.textContent = `Paso ${actual} de ${pasos.length - 1}`;
      revisar();
      if (actual === 0) seguir.focus(); else titulo.focus();
    }

    let terminando = false;
    async function avanzar() {
      if (terminando) return;
      for (const vaciar of [...ctx.pendientes]) vaciar();
      if (seguir.getAttribute('aria-disabled') === 'true') {
        mensaje.textContent = '';
        mensaje.textContent = pista;
        mensaje.classList.remove('pn-pista--llama');
        void mensaje.offsetWidth;
        mensaje.classList.add('pn-pista--llama');
        return;
      }
      if (actual < pasos.length - 1) return ir(actual + 1);
      terminando = true;
      seguir.disabled = true;
      const { carpetas, tipos, plantilla, fondo, segundos, orden, musica, ventana } = borrador;
      let guardados;
      try {
        guardados = await puente.ajustes.guardar({
          carpetas, tipos, plantilla, fondo, segundos, orden,
          musica: { activa: musica.activa && !!musica.carpeta, carpeta: musica.carpeta, volumen: musica.volumen },
          ventana: { alAbrir: ventana.alAbrir, iniciarConWindows: ventana.iniciarConWindows, pantallaEncendida: ventana.pantallaEncendida },
          configurado: true,
        });
      } catch {
        terminando = false;
        seguir.disabled = false;
        mensaje.textContent = 'No se pudo guardar. Inténtalo otra vez.';
        return;
      }
      // El escaneo sigue por su cuenta: la presentación arranca con lo que vaya apareciendo.
      Promise.resolve().then(() => puente.biblioteca.escanear()).catch((e) => console.warn('No se pudo escanear:', e));
      soltar();
      velo.remove();
      resolver(guardados);
    }

    raiz.append(velo);
    const soltar = atraparTeclado(velo, () => tarjeta);
    ir(0);
  });
}
