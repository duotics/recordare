// Una carpeta propia de copias, con tope: se borra primero lo que hace más tiempo no se usa.
import fs from 'node:fs';
import path from 'node:path';

export function crearCache({ carpeta, sufijo, tope, ahora }) {
  let ocupado = null; // bytes; se calcula al primer uso
  const ruta = (nombre) => path.join(carpeta, nombre);

  async function listar() {
    const nombres = (await fs.promises.readdir(carpeta)).filter((n) => n.endsWith(sufijo));
    const todos = await Promise.all(nombres.map(async (n) => {
      try { const s = await fs.promises.stat(ruta(n)); return { n, tamano: s.size, uso: s.mtimeMs }; } catch { return null; }
    }));
    return todos.filter(Boolean);
  }

  return {
    carpeta,
    ruta,
    async tocar(nombre) {
      const t = ahora();
      try { await fs.promises.utimes(ruta(nombre), t, t); } catch { /* solo afecta al orden de poda */ }
    },
    /** Tras añadir `recien` (que no se borra). */
    async podar(recien, bytes) {
      ocupado = ocupado === null ? (await listar()).reduce((s, f) => s + f.tamano, 0) : ocupado + bytes;
      if (ocupado <= tope) return;
      const archivos = (await listar()).sort((a, b) => a.uso - b.uso);
      ocupado = archivos.reduce((s, f) => s + f.tamano, 0);
      for (const f of archivos) {
        if (ocupado <= tope) break;
        if (f.n === recien) continue;
        try { await fs.promises.unlink(ruta(f.n)); ocupado -= f.tamano; } catch { /* en uso: otra vez será */ }
      }
    },
  };
}
