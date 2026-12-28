// Paneles de Recordare: asistente de la primera vez y ajustes. Contrato en docs/contratos.md.
import { montarAsistente } from './asistente.js';
import { montarAjustes } from './ajustes.js';

// Una sola instancia por raíz: pedirla de nuevo (tecla C repetida) devuelve la que ya está abierta.
const abiertos = new WeakMap();
function unaVez(raiz, montar) {
  if (abiertos.has(raiz)) return abiertos.get(raiz);
  const promesa = montar().finally(() => abiertos.delete(raiz));
  abiertos.set(raiz, promesa);
  return promesa;
}

export function abrirAsistente(raiz, { puente, ajustes }) {
  return unaVez(raiz, () => montarAsistente(raiz, { puente, ajustes }));
}

export function abrirAjustes(raiz, { puente, ajustes, seccion }) {
  return unaVez(raiz, () => montarAjustes(raiz, { puente, ajustes, seccion }));
}
