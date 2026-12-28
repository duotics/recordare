// Alterna plantillas según la orientación, sin repetir la anterior. Devuelve candidatas en orden de intento.
import { esPanoramica, esPequena, esVertical } from '../geometria.js';
import { barajar } from '../util.js';

export function candidatas(medio, marco, anterior, azar) {
  let lista;
  if (esPanoramica(medio, marco)) lista = ['cine', 'vitral'];
  else if (esPequena(medio, marco)) lista = ['vitral', 'completa'];
  else if (esVertical(medio) && marco.ancho > marco.alto) lista = ['duo', 'duo', 'vitral', 'cine', 'mosaico'];
  else lista = ['cine', 'cine', 'vitral', 'completa', 'mosaico', 'polaroid', 'duo'];
  const orden = [...new Set(barajar(lista, azar))].filter((n) => n !== anterior);
  return [...orden, anterior === 'completa' ? 'cine' : 'completa'];
}
