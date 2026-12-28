// ?pieza=presentacion|asistente|ajustes&opciones=<json de crearPuenteFalso>&seccion=…
import { crearPuenteFalso } from './puente-falso.js';
const q = new URLSearchParams(location.search); const opciones = JSON.parse(q.get('opciones') ?? '{}');
const puente = (window.recordare = await crearPuenteFalso(opciones)); const ajustes = await puente.ajustes.leer(); const raiz = document.getElementById('raiz');
const pieza = q.get('pieza') ?? 'presentacion'; window.eventos = [];
if (pieza === 'presentacion') {
  const { crearPresentacion } = await import('/src/renderer/presentacion/index.js');
  window.presentacion = crearPresentacion(raiz, { puente, ajustes, alConfigurar: () => window.eventos.push('configurar'), alSinContenido: (m) => window.eventos.push(['sinContenido', m]) });
  window.presentacion.iniciar();
} else {
  const p = await import('/src/renderer/paneles/index.js'); const f = pieza === 'asistente' ? p.abrirAsistente : p.abrirAjustes;
  f(raiz, { puente, ajustes, seccion: q.get('seccion') ?? undefined }).then((r) => window.eventos.push(['cerrado', r]));
}
window.listo = true;
