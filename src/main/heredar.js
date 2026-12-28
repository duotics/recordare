// La app se llamó Evocario hasta la 0.1.0: la primera vez, copia sus ajustes y su bitácora. No toca los originales.
import fs from 'node:fs';
import path from 'node:path';

const ANTERIOR = 'Evocario';
const ARCHIVOS = ['bitacora.db', 'bitacora.db-wal', 'bitacora.db-shm', 'ajustes.json']; // los ajustes al final: son la señal de «ya se copió»

/** Devuelve true si copió algo. Nunca lanza: sin herencia, la app empieza de cero. */
export function heredar(datos, viejos = path.join(path.dirname(datos), ANTERIOR)) {
  try {
    if (fs.existsSync(path.join(datos, 'ajustes.json')) || !fs.existsSync(path.join(viejos, 'ajustes.json'))) return false;
    fs.mkdirSync(datos, { recursive: true });
    for (const nombre of ARCHIVOS) {
      const origen = path.join(viejos, nombre);
      if (fs.existsSync(origen)) fs.copyFileSync(origen, path.join(datos, nombre));
    }
    return true;
  } catch { return false; }
}
