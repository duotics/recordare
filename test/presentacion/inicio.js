// ?opciones=<json>: { ajustes, tiempos, lista: [nombres], intercalar, alAzar, soloDanados, vacio, iniciar }
import { crearPuenteFalso } from '../apoyo/puente-falso.js';
import { crearPresentacion } from '/src/renderer/presentacion/index.js';

const op = JSON.parse(new URLSearchParams(location.search).get('opciones') ?? '{}');
const puente = (window.recordare = await crearPuenteFalso(op));
const { elementos } = await (await fetch('/api/biblioteca')).json();
for (const e of elementos) if (op.nuevas?.includes(e.nombre)) e.nueva = true;
window.eventos = [];
window.pedidos = [];

// orden a medida: por nombres, o una sana y una dañada alternadas
let lista = null;
if (op.lista) lista = op.lista.map((n) => elementos.find((e) => e.nombre === n));
if (op.intercalar) {
  const malos = elementos.filter((e) => e.carpeta === 'Danados');
  const sanos = elementos.filter((e) => e.carpeta !== 'Danados' && e.tipo === 'foto');
  lista = malos.flatMap((m, i) => [sanos[i], m]);
}
if (lista) {
  let turno = 0;
  puente.presentacion.siguientes = async (n, evitar = []) => {
    const apartados = new Set(window.registro.problemas.filter((p) => p.motivo !== 'sin-acceso').map((p) => p.id));
    const salida = [];
    for (let i = 0; i < lista.length && salida.length < n; i++) {
      const e = lista[turno % lista.length];
      turno++;
      if (!evitar.includes(e.id) && !apartados.has(e.id) && !salida.some((x) => x.id === e.id)) salida.push(structuredClone(e));
    }
    return salida;
  };
  puente.presentacion.preparar = async (id) => structuredClone(elementos.find((e) => e.id === id));
}
// como el núcleo de verdad: ofrece al azar cualquier foto sana de la vuelta que no venga en «evitar»
if (op.alAzar) {
  // la HEIC la convierte el núcleo, que aquí no está
  const vuelta = elementos.filter((e) => e.carpeta !== 'Danados' && e.tipo === 'foto' && !/\.heic$/i.test(e.nombre));
  window.vuelta = vuelta.length;
  puente.presentacion.siguientes = async (n, evitar = []) => {
    const vistas = new Set(window.registro.vistas.map((v) => v.id));
    const libres = vuelta.filter((e) => !vistas.has(e.id) && !evitar.includes(e.id));
    const salida = [];
    while (salida.length < n && libres.length) salida.push(structuredClone(libres.splice(Math.floor(Math.random() * libres.length), 1)[0]));
    return salida;
  };
  const vista = puente.presentacion.vista;
  puente.presentacion.vista = async (v) => { await new Promise((r) => setTimeout(r, 15)); return vista(v); };
}
const siguientes = puente.presentacion.siguientes;
puente.presentacion.siguientes = async (n, evitar) => {
  window.pedidos.push(performance.now());
  return window.forzarVacio ? [] : siguientes(n, evitar);
};

window.presentacion = crearPresentacion(document.getElementById('raiz'), {
  puente, ajustes: await puente.ajustes.leer(), tiempos: op.tiempos,
  alConfigurar: () => window.eventos.push('configurar'),
  alSinContenido: (m) => window.eventos.push(['sinContenido', m]),
});
puente.ajustes.alCambiar((a) => window.presentacion.aplicarAjustes(a));
if (op.iniciar !== false) window.presentacion.iniciar();

/** Anota cada cuadro sin una escena opaca con imagen ya decodificada: eso sería un hueco negro. */
window.vigilarHuecos = () => {
  window.huecos = { cuadros: 0, malos: 0, escenas: new Set() };
  const mirar = () => {
    const escenas = [...document.querySelectorAll('.pr-escena')];
    const cubre = escenas.some((e) => Number(getComputedStyle(e).opacity) > 0.99
      && [...e.querySelectorAll('img, video')].some((m) => (m.tagName === 'IMG' ? m.complete && m.naturalWidth > 0 : m.readyState >= 2)));
    window.huecos.cuadros++;
    if (!cubre) window.huecos.malos++;
    escenas.forEach((e) => window.huecos.escenas.add(e));
    window.huecos.lazo = requestAnimationFrame(mirar);
  };
  mirar();
};
window.listo = true;
