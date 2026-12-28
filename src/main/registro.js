// Registro local de fallos (nada sale del equipo). Dos archivos de 1 MB como máximo.
import fs from 'node:fs';
import path from 'node:path';

export function crearRegistro(carpeta) {
  const ruta = path.join(carpeta, 'registro.log');
  return (texto, error) => {
    try {
      fs.mkdirSync(carpeta, { recursive: true });
      if (fs.existsSync(ruta) && fs.statSync(ruta).size > 1_000_000) fs.renameSync(ruta, `${ruta}.1`);
      fs.appendFileSync(ruta, `${new Date().toISOString()} ${texto}${error ? ` — ${error.stack ?? error}` : ''}\n`);
    } catch { /* el registro nunca debe causar un fallo */ }
  };
}
