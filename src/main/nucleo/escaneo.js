// Recorre las carpetas elegidas. Solo lista y hace stat: nunca abre un archivo (uno de la nube se descargaría).
import fs from 'node:fs';
import path from 'node:path';
import { dentroDe, ignorado, tipoDe } from './archivos.js';
import { fechaDeNombre, fechaProvisional } from './fechas.js';

const LOTE = 500;
const A_LA_VEZ = 64;
export const ESPERA_SIN_ACCESO = 10 * 60 * 1000;

async function enParalelo(lista, fn) {
  let i = 0;
  const uno = async () => { while (i < lista.length) { const n = i++; await fn(lista[n], n); } };
  await Promise.all(Array.from({ length: Math.min(A_LA_VEZ, lista.length) }, uno));
}

// Algunas unidades virtuales no saben resolver rutas: ahí vale la que se pidió.
const rutaReal = (ruta) => fs.promises.realpath(ruta).catch(() => ruta);
const contiene = (padre, hijo) => hijo === padre || hijo.startsWith(padre.endsWith(path.sep) ? padre : padre + path.sep);

export function crearEscaneo({ almacen, clave, azar, ahora }) {
  const { q, tx } = almacen;
  let generacion = 0;
  let enCurso = Promise.resolve();

  /** Saca de la presentación lo que ya no está en ninguna carpeta elegida (sin perder su historial). */
  function activarSegun(raices) {
    const partes = raices.map((r) => dentroDe(r.clave, r.subcarpetas));
    const condicion = partes.length ? partes.map((p) => p.sql).join(' OR ') : '0';
    const datos = partes.flatMap((p) => p.datos);
    q(`UPDATE archivos SET activo = (${condicion}) WHERE activo <> (${condicion})`).run(...datos, ...datos);
  }

  function esperarCarpeta(claveCarpeta) {
    const p = dentroDe(claveCarpeta);
    q(`UPDATE archivos SET espera = ? WHERE presente = 1 AND activo = 1 AND ${p.sql}`).run(ahora().getTime() + ESPERA_SIN_ACCESO, ...p.datos);
  }

  /** ¿Es de verdad nueva, o la misma que cambió de carpeta o de nombre de carpeta? */
  const yaEstaba = (f) => Boolean(q('SELECT 1 FROM archivos WHERE nombre = ? AND tamano = ? AND mtime = ? AND clave <> ?').get(f.nombre, f.tamano, f.mtime, f.clave));

  function guardar(dir, carpeta, encontrados, resumen, conocida) {
    tx(() => {
      const previas = new Map(q('SELECT id, clave, tamano, mtime, presente, activo, espera FROM archivos WHERE clave IN (SELECT value FROM json_each(?))')
        .all(JSON.stringify(encontrados.map((f) => f.clave))).map((f) => [f.clave, f]));
      const vuelta = almacen.vuelta(), pase = almacen.pase(), hoy = ahora();
      for (const f of encontrados) {
        const previa = previas.get(f.clave);
        const tomada = () => fechaProvisional(f.nombre, f.mtime, hoy);
        const fechada = () => (fechaDeNombre(f.nombre, hoy) ? 1 : 0);
        if (!previa) {
          q(`INSERT OR IGNORE INTO archivos (ruta, clave, dir, nombre, carpeta, tipo, tamano, mtime, tomada, fechada, turno, paso)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
            .run(f.ruta, f.clave, dir, f.nombre, carpeta, tipoDe(f.nombre), f.tamano, f.mtime, tomada(), fechada(), vuelta + azar(), pase);
          if (conocida && !yaEstaba(f)) q('UPDATE archivos SET llegada = ? WHERE clave = ?').run(hoy.getTime(), f.clave);
          resumen.nuevas++;
          continue;
        }
        const cambio = previa.tamano !== f.tamano || previa.mtime !== f.mtime;
        const vuelve = !previa.presente || !previa.activo;
        if (cambio) {
          q(`UPDATE archivos SET tamano = ?, mtime = ?, tomada = ?, fechada = ?, ancho = NULL, alto = NULL, mime = NULL, convertido = NULL,
             apartado = NULL, detalle = NULL, desde = NULL, intentos = 0 WHERE id = ?`).run(f.tamano, f.mtime, tomada(), fechada(), previa.id);
          resumen.cambiadas++;
        }
        if (vuelve) resumen.nuevas++;
        if (cambio || vuelve || previa.espera !== null) {
          q('UPDATE archivos SET presente = 1, activo = 1, espera = NULL, ruta = ?, nombre = ?, carpeta = ? WHERE id = ?').run(f.ruta, f.nombre, carpeta, previa.id);
        }
      }
    });
  }

  /** Marca ausentes los que la base tiene en este directorio y ya no aparecen en él. */
  function retirarFaltantes(dir, presentes, resumen) {
    const enBase = q('SELECT COUNT(*) AS n FROM archivos WHERE dir = ? AND presente = 1').get(dir).n;
    if (!enBase) return;
    const faltan = q('SELECT id, clave FROM archivos WHERE dir = ? AND presente = 1').all(dir).filter((f) => !presentes.has(f.clave));
    if (faltan.length) resumen.quitadas += Number(q('UPDATE archivos SET presente = 0 WHERE id IN (SELECT value FROM json_each(?))').run(JSON.stringify(faltan.map((f) => f.id))).changes);
  }

  async function recorrer(mia, carpetas, alProgreso, cerrado) {
    const inicio = Date.now();
    const resumen = { total: 0, nuevas: 0, cambiadas: 0, quitadas: 0, errores: 0, cancelado: false, ms: 0 };
    const cancelado = () => cerrado() || mia !== generacion;
    const terminar = () => {
      resumen.cancelado = cancelado();
      if (!cerrado()) resumen.total = q('SELECT COUNT(*) AS n FROM archivos WHERE presente = 1 AND activo = 1').get().n;
      resumen.ms = Date.now() - inicio;
      return resumen;
    };
    if (cancelado()) return terminar();

    const raices = (Array.isArray(carpetas) ? carpetas : [])
      .filter((c) => typeof c?.ruta === 'string' && c.ruta.trim() !== '')
      .map((c) => { const ruta = path.resolve(c.ruta); return { ruta, clave: clave(ruta), subcarpetas: c.subcarpetas !== false }; })
      .sort((a, b) => b.subcarpetas - a.subcarpetas || a.clave.length - b.clave.length);
    almacen.escribir('raices', JSON.stringify(raices.map((r) => r.ruta)));
    activarSegun(raices);

    // Lo que trae una carpeta la primera vez no es «nuevo»: solo lo que aparece en ella después.
    const huella = (r) => `${r.clave}|${r.subcarpetas}`;
    const conocidas = new Set(JSON.parse(almacen.leer('conocidas', '[]')));
    const listados = new Set(); // directorios ya leídos: las carpetas que se solapan no se recorren dos veces
    const fallidos = [];
    const arboles = []; // rutas reales ya cubiertas, para no seguir enlaces en bucle
    let encontradas = 0, ultimoAviso = 0;
    const avisar = (carpeta) => {
      const t = Date.now();
      if (!alProgreso || t - ultimoAviso < 200) return;
      ultimoAviso = t;
      try { alProgreso({ encontradas, carpeta }); } catch { /* un oyente roto no detiene el escaneo */ }
    };

    for (const raiz of raices) {
      let real;
      try {
        await fs.promises.readdir(raiz.ruta);
        real = await rutaReal(raiz.ruta);
      } catch {
        if (cancelado()) return terminar();
        resumen.errores++;
        fallidos.push(raiz.clave);
        esperarCarpeta(raiz.clave);
        continue;
      }
      if (raiz.subcarpetas) arboles.push(real);
      const pila = [raiz.ruta];
      while (pila.length) {
        if (cancelado()) return terminar();
        const ruta = pila.pop();
        const dir = clave(ruta);
        if (listados.has(dir)) continue;
        let entradas;
        try {
          entradas = await fs.promises.readdir(ruta, { withFileTypes: true });
        } catch {
          resumen.errores++;
          fallidos.push(dir);
          continue;
        }
        if (cancelado()) return terminar();
        listados.add(dir);
        const carpeta = path.basename(ruta) || ruta.replace(/[\\/]+$/, '');
        const archivos = [];
        for (const e of entradas) {
          if (ignorado(e.name)) continue;
          const completa = path.join(ruta, e.name);
          let esDir = e.isDirectory(), esArchivo = e.isFile();
          if (e.isSymbolicLink()) {
            try {
              const st = await fs.promises.stat(completa);
              esDir = st.isDirectory();
              esArchivo = st.isFile();
              // En Windows, las carpetas de la nube también parecen enlaces: solo lo es si apunta a otra parte.
              if (esDir && await fs.promises.readlink(completa).then(() => true, () => false)) {
                const destino = await rutaReal(completa);
                if (arboles.some((a) => contiene(a, destino) || contiene(destino, a))) continue;
                arboles.push(destino);
              }
            } catch { esArchivo = true; /* enlace roto: que lo cuente el stat */ }
          }
          if (esDir) { if (raiz.subcarpetas) pila.push(completa); }
          else if (esArchivo && tipoDe(e.name)) archivos.push({ ruta: completa, clave: clave(completa), nombre: e.name });
        }

        // Los que fallan al hacer stat siguen contando como presentes: no se toca lo suyo.
        const presentes = new Set(archivos.map((f) => f.clave));
        for (let i = 0; i < archivos.length; i += LOTE) {
          const trozo = archivos.slice(i, i + LOTE);
          const buenos = [];
          await enParalelo(trozo, async (f) => {
            try {
              const st = await fs.promises.stat(f.ruta);
              buenos.push(Object.assign(f, { tamano: st.size, mtime: Math.floor(st.mtimeMs) }));
            } catch { resumen.errores++; }
          });
          if (cancelado()) return terminar();
          guardar(dir, carpeta, buenos, resumen, conocidas.has(huella(raiz)));
          encontradas += trozo.length;
          avisar(carpeta);
          await new Promise(setImmediate);
          if (cancelado()) return terminar();
        }
        retirarFaltantes(dir, presentes, resumen);
        avisar(carpeta);
      }
    }

    // Directorios que la base conoce y ya no existen. Antes se comprueba que la carpeta elegida siga ahí.
    for (const raiz of raices) {
      if (fallidos.includes(raiz.clave)) continue;
      try {
        await fs.promises.readdir(raiz.ruta);
      } catch {
        if (cancelado()) return terminar();
        fallidos.push(raiz.clave);
        resumen.errores++;
        esperarCarpeta(raiz.clave);
      }
    }
    if (cancelado()) return terminar();
    tx(() => {
      for (const { dir } of q('SELECT DISTINCT dir FROM archivos WHERE presente = 1 AND activo = 1').all()) {
        if (listados.has(dir) || fallidos.some((f) => contiene(f, dir))) continue;
        resumen.quitadas += Number(q('UPDATE archivos SET presente = 0 WHERE dir = ? AND presente = 1 AND activo = 1').run(dir).changes);
      }
      // Se olvida la carpeta que se quitó de la lista: si vuelve, lo suyo no es «nuevo». La que falló hoy se conserva.
      almacen.escribir('conocidas', JSON.stringify(raices.filter((r) => !fallidos.includes(r.clave) || conocidas.has(huella(r))).map(huella)));
      almacen.escribir('sincronizada', JSON.stringify({ en: ahora().toISOString(), nuevas: resumen.nuevas }));
    });
    return terminar();
  }

  return {
    /** Una segunda llamada cancela la anterior y empieza cuando aquella suelta la base. */
    escanear(carpetas, { alProgreso } = {}, cerrado) {
      const mia = ++generacion;
      const previo = enCurso;
      const tarea = previo.catch(() => {}).then(() => recorrer(mia, carpetas, alProgreso, cerrado));
      enCurso = tarea;
      return tarea;
    },
    cancelar: () => { generacion++; },
    esperarCarpeta,
  };
}
