// Encadena escenas. Una sola regla por encima de todo: nada detiene la presentación.
import { cargar, liberar } from './cargar.js';
import { crearCola } from './cola.js';
import { crearFondo, tinte } from './fondos.js';
import { PLANTILLAS } from './plantillas/indice.js';
import { candidatas } from './plantillas/variada.js';
import { elegirTransicion, transicionar } from './transiciones.js';
import { controlarVideo } from './video.js';
import { crear } from './util.js';

const HISTORIAL = 50;
const SIN_REORDENAR = ['continuo', 'recuerdos'];

export function crearMotor({ contenedor, puente, ajustes: iniciales, tiempos, azar = Math.random, silenciado, alMostrar, alVacio, alSonar }) {
  let ajustes = iniciales;
  let escena = null;
  let cambio = null; // transición en curso
  let pasos = []; // historial de la sesión
  let pos = -1;
  let turno = 0; // cada orden nueva invalida las cargas anteriores
  let cargandoVivo = 0;
  let cuenta = 0;
  let activo = false;
  let reloj = 0;
  let finEn = 0;
  let restante = 0;
  let reintento = 0;
  let espera = 0;
  let vacio = false;
  let ocultaDesde = 0;
  const pausas = new Set();

  const enPantalla = () => (escena ? escena.vista.visibles().map((m) => m.elemento.id) : []);
  const cola = crearCola({ puente, tiempos, enPantalla });
  const marco = () => ({ ancho: contenedor.clientWidth || innerWidth, alto: contenedor.clientHeight || innerHeight, dpr: devicePixelRatio || 1 });
  const duracion = () => ajustes.segundos * tiempos.segundo;
  const callar = (p) => Promise.resolve(p).catch(() => {});

  // ── vistas ───────────────────────────────────────────────
  function despedir(e, completa = false) {
    if (!e) return;
    const ahora = ocultaDesde || performance.now(); // escondida, el tiempo no corre
    for (const [medio, f] of e.fichas) {
      if (f.registrada) continue;
      const ms = ahora - f.desde;
      const video = medio.tipo === 'video';
      const termino = video && Boolean(e.video?.terminado);
      if (ms < tiempos.minimoVista && !termino) continue;
      f.registrada = true;
      const { id } = medio.elemento;
      e.paso?.vistos.add(id);
      callar(puente.presentacion.vista({ id, duracionMs: Math.round(ms), completa: video ? termino : completa, plantilla: e.nombre }))
        .then(() => cola.soltar(id));
    }
  }
  /** Se va sin haber contado (saltada antes de tiempo, o no llegó a mostrarse). */
  const descartar = (medio) => { cola.soltar(medio.elemento.id); liberar(medio); };
  function sacarFicha(e, medio) {
    if (!e.fichas.get(medio)?.registrada) cola.soltar(medio.elemento.id);
    e.fichas.delete(medio);
  }

  // ── reloj de la escena ───────────────────────────────────
  function cancelarReloj() { clearTimeout(reloj); reloj = 0; }
  function programar(ms = duracion()) {
    cancelarReloj();
    restante = ms;
    if (!activo || pausas.size || !escena || escena.video) return;
    finEn = performance.now() + ms;
    reloj = setTimeout(() => {
      reloj = 0;
      if (pos < pasos.length - 1) mostrarPaso(pos + 1, 1);
      else avanzarVivo(true);
    }, ms);
  }
  /** Tras una orden cancelada o que no cambió nada. */
  function seguir() {
    if (!escena) return;
    if (!escena.video) return programar();
    if (pausas.size) return;
    if (escena.video.terminado) queueMicrotask(() => adelante(true));
    else escena.video.reanudar();
  }

  // ── escenas ──────────────────────────────────────────────
  function ponerFondo(e, medio, suave = false) {
    const nuevo = crearFondo(medio, ajustes.fondo, marco());
    const viejo = e.fondo;
    e.fondo = nuevo;
    if (!viejo) return e.capa.prepend(nuevo);
    viejo.after(nuevo);
    if (suave) {
      nuevo.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 900 });
      setTimeout(() => viejo.remove(), 900);
    } else viejo.remove();
  }

  function destruirEscena(e) {
    if (!e) return;
    e.video?.destruir();
    try { e.vista.destruir?.(); } catch { /* que una plantilla no impida limpiar */ }
    for (const medio of [...e.fichas.keys()]) { sacarFicha(e, medio); liberar(medio); }
    e.capa.getAnimations({ subtree: true }).forEach((a) => a.cancel()); // una animación viva retiene sus nodos
    e.capa.remove();
  }

  function montarEscena(nombre, medios) {
    const capa = crear('div', 'pr-escena');
    const lienzo = crear('div', 'pr-lienzo');
    capa.append(lienzo);
    const principal = medios[0];
    const ctx = { marco, ms: duracion() + tiempos.transicion * 2, azar, turno: cuenta++, reducido: matchMedia('(prefers-reduced-motion: reduce)').matches };
    let vista;
    try {
      vista = PLANTILLAS[nombre].montar(lienzo, medios, ctx);
    } catch (error) {
      console.warn('La plantilla falló:', nombre, error);
      lienzo.replaceChildren();
      nombre = 'completa';
      vista = PLANTILLAS.completa.montar(lienzo, [principal], ctx);
      medios.slice(1).forEach(descartar);
    }
    capa.dataset.plantilla = nombre;
    const e = { capa, lienzo, nombre, vista, principal, fondo: null, fichas: new Map(), video: null };
    ponerFondo(e, principal);
    return e;
  }

  function mostrar(nombre, medios, { direccion = 1, sinRegistro = false, heredadas = null } = {}) {
    cambio?.terminar();
    const e = montarEscena(nombre, medios);
    const ahora = performance.now();
    for (const medio of e.vista.visibles()) {
      e.fichas.set(medio, heredadas?.get(medio.elemento.id) ?? { desde: ahora, registrada: sinRegistro });
    }
    const vieja = escena;
    escena = e;
    vieja?.video?.destruir();
    contenedor.append(e.capa);
    if (e.principal.tipo === 'video') {
      e.video = controlarVideo(e.principal, {
        tiempos, silenciado, alSonar,
        ajustes: () => ajustes,
        alTerminar: () => { if (escena === e) adelante(true); },
        alFallar: (motivo, detalle) => {
          if (escena !== e) return;
          const { id } = e.principal.elemento;
          e.fichas.get(e.principal).registrada = true;
          e.descartada = true;
          callar(puente.presentacion.problema({ id, motivo, detalle })).then(() => cola.soltar(id));
          adelante(false);
        },
      });
      e.video.ajustar();
      if (!pausas.size) e.video.reanudar();
    }
    if (pausas.size) animaciones(e, 'pause');
    const actual = transicionar(e.capa, vieja?.capa, {
      nombre: vieja ? elegirTransicion(ajustes.transicion, azar) : 'fundido',
      ms: tiempos.transicion, direccion,
    });
    cambio = actual;
    actual.hecho.then(() => { destruirEscena(vieja); if (cambio === actual) cambio = null; });
    anunciar();
    return e;
  }

  function anunciar() {
    const color = tinte(escena.principal);
    document.documentElement.style.setProperty('--tinte', color);
    const visibles = escena.vista.visibles().map((m) => m.elemento);
    alMostrar({ elemento: escena.principal.elemento, plantilla: escena.nombre, tinte: color, nuevas: visibles.filter((e) => e.nueva).length, juntas: visibles.length });
  }

  const paso = () => ({
    plantilla: escena.nombre,
    elementos: escena.vista.visibles().map((m) => m.elemento),
    vistos: new Set([...escena.fichas].filter(([, f]) => f.registrada).map(([m]) => m.elemento.id)),
  });
  function anotarPaso() {
    escena.paso = paso();
    pasos.push(escena.paso);
    if (pasos.length > HISTORIAL) pasos.shift();
    pos = pasos.length - 1;
  }

  async function elegirPlantilla(primero) {
    if (primero.tipo === 'video') return { nombre: ajustes.plantilla === 'vitral' ? 'vitral' : 'completa', medios: [primero] };
    const variada = ajustes.plantilla === 'variada';
    const lista = variada ? candidatas(primero, marco(), escena?.nombre, azar) : [ajustes.plantilla];
    for (const nombre of lista) {
      const plantilla = PLANTILLAS[nombre];
      try {
        const q = plantilla.pedir?.(primero, marco());
        if (!q) return { nombre, medios: [primero] };
        const otros = q.maximo ? await cola.acompanantes(q.sirve, q.maximo, SIN_REORDENAR.includes(ajustes.orden)) : [];
        const basta = otros.length + 1 >= q.minimo;
        if (basta) return { nombre, medios: [primero, ...otros] };
        cola.devolver(otros);
        // sola en su modo: «duo» la muestra entera; el mosaico necesita al menos tres
        if (!variada && !plantilla.minimo) return { nombre, medios: [primero] };
      } catch (error) {
        console.warn('La plantilla falló:', nombre, error);
      }
    }
    return { nombre: 'completa', medios: [primero] };
  }

  // ── avanzar ──────────────────────────────────────────────
  function acumular(medio, completa) {
    if (!escena.vista.agregar || escena.descartada || medio.tipo !== 'foto' || ajustes.plantilla !== escena.nombre) return false;
    despedir(escena, completa);
    let r;
    try { r = escena.vista.agregar(medio); } catch (error) { console.warn('La plantilla falló al sumar una foto', error); r = null; }
    if (!r) return false;
    const e = escena;
    e.fichas.set(medio, { desde: performance.now(), registrada: false });
    for (const s of r.salen) sacarFicha(e, s);
    r.hecho.then(() => r.salen.forEach(liberar));
    e.principal = medio;
    ponerFondo(e, medio, true);
    anunciar();
    return true;
  }

  async function presentar(primero, automatico) {
    const mismo = escena && !escena.descartada && enPantalla().includes(primero.elemento.id);
    if (mismo && (escena.vista.agregar || escena.fichas.size === 1)) {
      // biblioteca muy chica: ya está en pantalla
      despedir(escena, automatico);
      descartar(primero);
      // un video terminado no se puede «seguir»: avanzarVivo aún está en curso y la orden se perdería
      if (escena.video?.terminado) return escena.video.repetir(tiempos.minimoVista);
      return seguir();
    }
    if (escena && acumular(primero, automatico)) {
      anotarPaso();
      return programar();
    }
    const orden = turno;
    const { nombre, medios } = await elegirPlantilla(primero);
    if (orden !== turno || !activo) return cola.devolver(medios);
    despedir(escena, automatico);
    mostrar(nombre, medios);
    anotarPaso();
    programar();
  }

  async function avanzarVivo(automatico = false) {
    if (!activo || (cargandoVivo && cargandoVivo === turno)) return;
    const orden = (cargandoVivo = ++turno);
    cancelarReloj();
    clearTimeout(reintento);
    reintento = 0;
    let tomado = null;
    try {
      let r;
      try { r = await cola.tomar(); } catch (error) { console.warn('No se pudo pedir lo que sigue', error); r = { sin: 'fallos' }; }
      if (orden !== turno || !activo) {
        if (r.medio) cola.devolver([r.medio]);
        return;
      }
      if (r.sin) return await sinContenido(r.sin, orden);
      vacio = false;
      espera = 0;
      tomado = r.medio;
      await presentar(r.medio, automatico);
    } catch (error) {
      if (tomado && !escena?.fichas.has(tomado)) cola.soltar(tomado.elemento.id);
      console.warn('Escena descartada', error);
      if (orden === turno) reintentarLuego();
    } finally {
      if (cargandoVivo === orden) cargandoVivo = 0;
    }
  }

  function reintentarLuego() {
    espera = espera ? Math.min(espera * 2, tiempos.esperaMaxima) : tiempos.esperaInicial;
    clearTimeout(reintento);
    reintento = setTimeout(() => { reintento = 0; avanzarVivo(); }, espera);
  }

  async function sinContenido(motivo, orden) {
    // Muchos malos seguidos no son «no hay fotos»: lo que se ve se queda y se sigue probando.
    if (motivo === 'fallos' && escena) {
      clearTimeout(reintento);
      reintento = setTimeout(() => { reintento = 0; if (!pausas.size) avanzarVivo(true); }, tiempos.esperaInicial);
      return;
    }
    if (!vacio) {
      if (motivo === 'vacio' && !ajustes.repetir) {
        const s = await puente.biblioteca.estadisticas().catch(() => null);
        if (s?.total > 0 && s.vuelta?.pendientes === 0) motivo = 'fin';
        if (orden !== turno || !activo) return;
      }
      vacio = true;
      // app.js pone el mensaje y lo retira cuando vuelve a haber imagen: no queda ninguna puesta
      despedir(escena, true);
      cambio?.terminar();
      const vieja = escena;
      escena = null;
      destruirEscena(vieja);
      pos = pasos.length - 1;
      alSonar(false);
      alMostrar({ elemento: null });
      alVacio(motivo);
    }
    if (motivo === 'fallos') espera = 0; // quedan archivos por probar: sin alargar la espera
    reintentarLuego();
  }

  // ── historial ────────────────────────────────────────────
  async function mostrarPaso(destino, direccion) {
    if (destino < 0 || destino >= pasos.length) return;
    pos = destino;
    const orden = ++turno;
    cargandoVivo = 0;
    cancelarReloj();
    clearTimeout(reintento); // quien mira hacia atrás no quiere que un reintento lo adelante
    reintento = 0;
    const p = pasos[destino];
    if (escena?.paso === p && !escena.descartada) return seguir();
    const medios = (await Promise.all(p.elementos.map((x) => cargar(x, tiempos).catch(() => null)))).filter(Boolean);
    if (orden !== turno || !activo) return medios.forEach(liberar);
    if (!medios.length) { // ya no se puede abrir: se salta
      pasos.splice(destino, 1);
      pos = Math.min(direccion < 0 ? destino - 1 : destino, pasos.length - 1);
      if (pos < 0 || (direccion > 0 && destino >= pasos.length)) { pos = pasos.length - 1; return avanzarVivo(); }
      return mostrarPaso(pos, direccion);
    }
    const nombre = medios.length < (PLANTILLAS[p.plantilla].minimo ?? 1) ? 'completa' : p.plantilla;
    despedir(escena);
    mostrar(nombre, nombre === 'completa' ? medios.splice(0, 1) : medios, { direccion, sinRegistro: true });
    if (nombre === 'completa') medios.forEach(liberar);
    escena.paso = p;
    // de vuelta en lo más reciente: lo que se saltó antes de contar, contará si ahora se mira
    if (destino === pasos.length - 1) {
      for (const [medio, f] of escena.fichas) {
        if (p.vistos.has(medio.elemento.id)) continue;
        f.registrada = false;
        cola.retomar(medio.elemento.id);
      }
    }
    programar();
  }

  function adelante(automatico = false) {
    if (pos < pasos.length - 1) return mostrarPaso(pos + 1, 1);
    return avanzarVivo(automatico);
  }

  /** Vuelve a montar lo que se está viendo (cambió la plantilla). */
  async function remontar() {
    if (!escena) return;
    const orden = ++turno;
    cargandoVivo = 0;
    cancelarReloj();
    const heredadas = new Map([...escena.fichas].map(([m, f]) => [m.elemento.id, f]));
    const medio = await cargar(escena.principal.elemento, tiempos).catch(() => null);
    if (orden !== turno || !activo) return liberar(medio);
    if (!medio) return avanzarVivo();
    const elegido = await elegirPlantilla(medio);
    if (orden !== turno || !activo) { liberar(medio); return cola.devolver(elegido.medios.slice(1)); }
    despedir(escena); // lo que no pase a la escena nueva y ya se vio, cuenta
    mostrar(elegido.nombre, elegido.medios, { heredadas });
    escena.paso = paso();
    if (pos >= 0) pasos[pos] = escena.paso;
    programar();
  }

  // solo el movimiento lento se detiene: las entradas terminan, o la foto quedaría a medio aparecer
  const animaciones = (e, accion) => e?.capa.getAnimations({ subtree: true })
    .filter((a) => a.id === 'movimiento' && !(accion === 'play' && a.playState !== 'paused'))
    .forEach((a) => a[accion]());

  const api = {
    arrancar() {
      activo = true;
      return avanzarVivo();
    },
    /** iniciar() repetido: si no hay nada en pantalla, probar ya. */
    reintentarYa() {
      if (!activo || escena) return;
      if (cargandoVivo && cargandoVivo === turno) return;
      espera = 0;
      avanzarVivo();
    },
    siguiente: () => adelante(false),
    /** La ventana se va: lo que está en pantalla también se vio. */
    cerrando: () => despedir(escena),
    anterior() {
      if (pos <= 0 || !escena) return;
      despedir(escena);
      return mostrarPaso(pos - 1, -1);
    },
    pausa(motivo, activar) {
      const antes = pausas.size > 0;
      if (activar) pausas.add(motivo); else pausas.delete(motivo);
      // con la ventana escondida el tiempo no cuenta como «visto»
      if (motivo === 'oculta') {
        if (activar) ocultaDesde ||= performance.now();
        else if (ocultaDesde) {
          for (const f of escena?.fichas.values() ?? []) f.desde += performance.now() - ocultaDesde;
          ocultaDesde = 0;
        }
      }
      const ahora = pausas.size > 0;
      if (antes === ahora) return;
      if (ahora) {
        if (reloj) restante = Math.max(0, finEn - performance.now());
        cancelarReloj();
        escena?.video?.pausar();
        animaciones(escena, 'pause');
      } else {
        animaciones(escena, 'play');
        if (cargandoVivo && cargandoVivo === turno) return;
        if (escena?.video) seguir();
        else if (escena) programar(Math.max(restante, tiempos.segundo));
      }
    },
    /** «No mostrar más». -> el elemento, para poder deshacer */
    async ocultar() {
      const e = escena;
      if (!e || e.descartada) return null;
      const elemento = e.principal.elemento;
      e.descartada = true;
      const f = e.fichas.get(e.principal);
      if (f) f.registrada = true;
      await callar(puente.biblioteca.marcar(elemento.id, { oculta: true }));
      cola.quitar(elemento.id);
      cola.soltar(elemento.id);
      pasos = pasos.map((p) => ({ ...p, elementos: p.elementos.filter((x) => x.id !== elemento.id) })).filter((p) => p.elementos.length);
      pos = pasos.length - 1;
      turno++;
      cargandoVivo = 0;
      avanzarVivo();
      return elemento;
    },
    async restaurar(elemento) {
      await callar(puente.biblioteca.marcar(elemento.id, { oculta: false }));
      const orden = ++turno;
      cargandoVivo = 0;
      cancelarReloj();
      const medio = await cargar(elemento, tiempos).catch(() => null);
      if (orden !== turno || !activo) return liberar(medio);
      if (!medio) return seguir();
      despedir(escena);
      vacio = false;
      clearTimeout(reintento);
      cola.retomar(elemento.id);
      mostrar('completa', [medio], { direccion: -1 });
      anotarPaso();
      programar();
    },
    async favorita() {
      const elemento = escena?.principal.elemento;
      if (!elemento) return null;
      elemento.favorita = !elemento.favorita;
      await callar(puente.biblioteca.marcar(elemento.id, { favorita: elemento.favorita }));
      return elemento;
    },
    principal: () => escena?.principal.elemento ?? null,
    aplicar(nuevos) {
      const antes = ajustes;
      ajustes = nuevos;
      const cambia = (...claves) => claves.some((k) => JSON.stringify(antes[k]) !== JSON.stringify(nuevos[k]));
      const fuente = cambia('carpetas', 'tipos', 'orden', 'repetir');
      if (fuente) cola.vaciar();
      escena?.video?.ajustar();
      if (!activo) return;
      const tipo = escena?.principal.tipo;
      if (fuente && !escena) { espera = 0; turno++; avanzarVivo(); }
      else if (tipo && !nuevos.tipos[tipo === 'foto' ? 'fotos' : 'videos']) { turno++; avanzarVivo(); }
      else if (escena && cambia('plantilla')) remontar();
      else if (escena) {
        if (cambia('fondo')) ponerFondo(escena, escena.principal, true);
        if (cambia('segundos') && !escena.video) {
          const visto = antes.segundos * tiempos.segundo - (reloj ? finEn - performance.now() : restante);
          programar(Math.max(tiempos.segundo, duracion() - visto));
        }
      }
    },
    ajustarSonido: () => escena?.video?.ajustar(),
    redimensionar() {
      if (!escena) return;
      try {
        escena.vista.acomodar();
        ponerFondo(escena, escena.principal);
      } catch (error) { console.warn(error); }
    },
    destruir() {
      despedir(escena);
      activo = false;
      turno++;
      cancelarReloj();
      clearTimeout(reintento);
      cambio?.terminar();
      cola.vaciar();
      destruirEscena(escena);
      escena = null;
      pasos = [];
    },
    estado: () => ({
      plantilla: escena?.nombre ?? null, visibles: enPantalla(), principal: escena?.principal.elemento.id ?? null,
      cola: cola.largo, pasos: pasos.length, pos, pausado: pausas.size > 0, vacio, reloj: Boolean(reloj), reintento: Boolean(reintento), espera,
    }),
  };
  return api;
}
