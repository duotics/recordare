// Lista la carpeta de música. La interfaz solo recibe identificadores, nunca rutas.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { esMusica, ignorado, mimeDe } from './archivos.js';

const orden = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });

export function crearMusica() {
  const rutas = new Map();

  async function recorrer(dir, partes, visitados, salida) {
    let entradas;
    try {
      const real = await fs.promises.realpath(dir).catch(() => dir); // unidades virtuales que no resuelven rutas
      if (visitados.has(real)) return;
      visitados.add(real);
      entradas = await fs.promises.readdir(dir, { withFileTypes: true });
    } catch { return; }
    for (const e of entradas) {
      if (ignorado(e.name)) continue;
      const ruta = path.join(dir, e.name);
      let esDir = e.isDirectory();
      if (e.isSymbolicLink()) {
        try { esDir = (await fs.promises.stat(ruta)).isDirectory(); } catch { continue; }
      }
      if (esDir) await recorrer(ruta, [...partes, e.name], visitados, salida);
      else if (esMusica(e.name)) salida.push({ ruta, partes: [...partes, e.name] });
    }
  }

  const porPartes = (a, b) => {
    for (let i = 0; i < Math.min(a.partes.length, b.partes.length); i++) {
      const c = orden.compare(a.partes[i], b.partes[i]);
      if (c) return c;
    }
    return a.partes.length - b.partes.length;
  };

  return {
    async listar(carpeta) {
      if (typeof carpeta !== 'string' || !carpeta.trim()) return [];
      const salida = [];
      await recorrer(path.resolve(carpeta), [], new Set(), salida);
      return salida.sort(porPartes).map(({ ruta, partes }) => {
        const id = createHash('sha1').update(ruta).digest('hex').slice(0, 16);
        rutas.set(id, ruta);
        return { id, nombre: path.parse(partes.at(-1)).name };
      });
    },
    archivo(id) {
      const ruta = rutas.get(id);
      return ruta ? { ruta, mime: mimeDe(ruta) } : null;
    },
  };
}
