// Lee y guarda los ajustes en un JSON. Escritura atómica: un corte de luz no los deja a medias.
import fs from 'node:fs';
import path from 'node:path';
import { normalizarAjustes, mezclarAjustes } from '../shared/ajustes-base.js';

export function crearAlmacenAjustes(ruta) {
  let actuales;
  try {
    actuales = normalizarAjustes(JSON.parse(fs.readFileSync(ruta, 'utf8')));
  } catch (e) {
    if (e.code !== 'ENOENT') {
      try { fs.copyFileSync(ruta, `${ruta}.danado`); } catch { /* sin copia: igual se sigue con los de fábrica */ }
    }
    actuales = normalizarAjustes({});
  }
  return {
    leer: () => structuredClone(actuales),
    guardar(cambio) {
      const nuevos = mezclarAjustes(actuales, cambio);
      fs.mkdirSync(path.dirname(ruta), { recursive: true });
      const temporal = `${ruta}.tmp`;
      const f = fs.openSync(temporal, 'w');
      try { fs.writeSync(f, JSON.stringify(nuevos, null, 2)); fs.fsyncSync(f); } finally { fs.closeSync(f); }
      fs.renameSync(temporal, ruta);
      actuales = nuevos;
      return structuredClone(actuales);
    },
  };
}
