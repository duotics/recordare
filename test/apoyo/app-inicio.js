// La app entera (app.js) sobre el puente falso. ?opciones como en crearPuenteFalso.
import { crearPuenteFalso } from './puente-falso.js';

const op = JSON.parse(new URLSearchParams(location.search).get('opciones') ?? '{}');
const puente = (window.recordare = await crearPuenteFalso(op));
const siguientes = puente.presentacion.siguientes;
window.forzarFin = true; // la vuelta ya terminó hasta que la prueba diga otra cosa
puente.presentacion.siguientes = async (n, evitar) => (window.forzarFin ? [] : siguientes(n, evitar));
puente.biblioteca.estadisticas = async () => ({ total: 30, fotos: 30, videos: 0, nuncaVistas: 0, favoritas: 0, ocultas: 0, problematicos: 0, porDia: [], vuelta: { numero: 1, mostradas: 30, pendientes: 0 } });
await import('/src/renderer/app.js');
