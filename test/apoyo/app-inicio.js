// La app entera (app.js) sobre el puente falso. ?opciones como en crearPuenteFalso.
import { crearPuenteFalso } from './puente-falso.js';

const op = JSON.parse(new URLSearchParams(location.search).get('opciones') ?? '{}');
const puente = (window.recordare = await crearPuenteFalso(op));
const siguientes = puente.presentacion.siguientes;
window.forzarFin = true; // la vuelta ya terminó hasta que la prueba diga otra cosa
puente.presentacion.siguientes = async (n, evitar) => (window.forzarFin ? [] : siguientes(n, evitar));
puente.biblioteca.estadisticas = async () => ({ total: 30, fotos: 30, videos: 0, nuncaVistas: 0, favoritas: 0, ocultas: 0, problematicos: 0, porDia: [], vuelta: { numero: 1, mostradas: 30, pendientes: 0 } });
// ?opciones={"copiando":true}: todo lo que hay son videos esperando su copia
if (op.copiando) {
  window.forzarFin = false;
  window.copiando = true;
  const preparar = puente.presentacion.preparar;
  const esperando = new Set(); // como el núcleo: lo que espera no se vuelve a ofrecer
  puente.presentacion.preparar = async (id) => {
    if (!window.copiando) return preparar(id);
    esperando.add(id);
    return { id, saltar: true };
  };
  puente.presentacion.siguientes = async (n, evitar = []) => {
    if (!window.copiando) return siguientes(n, evitar);
    return esperando.size < 3 ? siguientes(Math.min(n, 3 - esperando.size), [...evitar, ...esperando]) : [];
  };
  puente.biblioteca.estadisticas = async () => ({ total: 3, convirtiendo: window.copiando ? 3 : 0, vuelta: { pendientes: 3 } });
}
await import('/src/renderer/app.js');
