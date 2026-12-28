// La fila de conversiones de video: una a la vez, a un temporal que solo se renombra si salió bien.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { argumentosVideo, codificadoresDe, correr, prueboDecodificar, sondear } from './ffmpeg.js';

const SIN_ESPACIO = /no space left|disk quota|not enough space|ENOSPC/i;
const SIN_LECTURA = /permission denied|no such file|input\/output error|i\/o error|network|device not ready|resource temporarily/i;
const HOLGURA = 300 * 1024 * 1024;

async function libreEn(carpeta) {
  try { const s = await fs.promises.statfs(carpeta); return Number(s.bavail) * Number(s.bsize); } catch { return Infinity; }
}

export function crearConversion({ herramientas, cache, topeBytes, atascoMs, espacioLibre = libreEn, alTerminar }) {
  const fila = [];
  const hilos = Math.max(1, Math.floor(os.availableParallelism() / 4));
  let actual = null, hijo = null, temporal = null, cerrado = false, codificadores = null;
  const anotar = (h) => { hijo = h; if (cerrado) h.kill('SIGKILL'); };
  const borrar = (ruta) => fs.promises.rm(ruta, { force: true, maxRetries: 3, retryDelay: 100 }).catch(() => {});

  // Restos de una conversión cortada a la mitad.
  try { for (const n of fs.readdirSync(cache.carpeta)) if (n.endsWith('.tmp')) fs.rmSync(path.join(cache.carpeta, n), { force: true }); } catch { /* aún no existe */ }

  async function convertir({ origen, nombre, receta, maximo }) {
    try { await fs.promises.access(origen, fs.constants.R_OK); } catch { return { fallo: 'sin-acceso', detalle: 'No se pudo leer el archivo' }; }
    await fs.promises.mkdir(cache.carpeta, { recursive: true });
    const info = await sondear(herramientas, origen, { alIniciar: anotar });
    if (cerrado) return { fallo: 'cancelado' };
    if (info?.agotado) return { fallo: 'tiempo', detalle: 'El archivo tardó demasiado en responder' };
    if (!info?.video) return { fallo: 'danado', detalle: 'FFmpeg no encontró imagen en el archivo' };

    const segundos = maximo > 0 ? Math.min(maximo, info.duracion || maximo) : info.duracion;
    if (await espacioLibre(cache.carpeta) < Math.min(topeBytes, segundos * 1.5e6) + HOLGURA) return { fallo: 'espacio' };

    codificadores ??= await codificadoresDe(herramientas);
    const intentos = [...(receta === 'audio' ? [{ receta }] : []), ...codificadores.map((codificador) => ({ receta: 'video', codificador }))];
    if (!intentos.length) return { fallo: 'formato', detalle: 'No hay con qué convertir el video' };
    const destino = cache.ruta(nombre);
    temporal = `${destino}.tmp`;
    let ultimo = '';
    for (const intento of intentos) {
      if (cerrado) break;
      const r = await correr(herramientas, argumentosVideo({ origen, destino: temporal, info, maximo, topeBytes, hilos, ...intento }), { atascoMs, alIniciar: anotar });
      if (cerrado) break;
      if (r.codigo === 0 && r.cuadros > 0) {
        try {
          await fs.promises.rename(temporal, destino);
          const { size } = await fs.promises.stat(destino);
          const salida = await sondear(herramientas, destino, { alIniciar: anotar });
          if (!salida?.video) throw new Error('La copia no se puede leer');
          const girada = Math.abs(Math.round(salida.video.giro / 90)) % 2 === 1;
          return { nombre, receta: intento.receta, bytes: size, ancho: girada ? salida.video.alto : salida.video.ancho, alto: girada ? salida.video.ancho : salida.video.alto };
        } catch (e) {
          await borrar(destino);
          ultimo = e.message;
          continue;
        }
      }
      await borrar(temporal);
      ultimo = r.errores.trim().split('\n').at(-1) ?? '';
      if (r.atascado) return { fallo: 'tiempo', detalle: 'La conversión dejó de avanzar' };
      if (SIN_ESPACIO.test(r.errores)) return { fallo: 'espacio' };
      // Los mensajes de lectura solo valen para el original, no para la copia.
      if (SIN_LECTURA.test(r.errores) && !r.errores.includes(nombre)) return { fallo: 'sin-acceso', detalle: ultimo };
    }
    if (cerrado) { await borrar(temporal); return { fallo: 'cancelado' }; }
    const lee = await correr(herramientas, prueboDecodificar(origen), { atascoMs, alIniciar: anotar });
    return lee.codigo === 0 && lee.cuadros > 0
      ? { fallo: 'formato', detalle: `No se pudo convertir: ${ultimo}` }
      : { fallo: 'danado', detalle: `No se pudo decodificar: ${ultimo}` };
  }

  async function seguir() {
    if (actual !== null || cerrado) return;
    const trabajo = fila.shift();
    if (!trabajo) return;
    actual = trabajo.id;
    let resultado;
    try { resultado = await convertir(trabajo); } catch (e) {
      resultado = SIN_ESPACIO.test(`${e.code} ${e.message}`) ? { fallo: 'espacio' } : { fallo: 'tiempo', detalle: e.message };
    }
    hijo = temporal = null;
    actual = null;
    if (cerrado) return;
    try {
      if (resultado.nombre) await cache.podar(resultado.nombre, resultado.bytes);
      if (!cerrado) alTerminar(trabajo, resultado);
    } catch (e) { console.warn('No se pudo anotar una conversión', e); }
    seguir();
  }

  return {
    encolar(trabajo) {
      if (cerrado || actual === trabajo.id || fila.some((t) => t.id === trabajo.id)) return;
      fila.push(trabajo);
      queueMicrotask(seguir);
    },
    /** Mata lo que esté en marcha; el temporal que Windows no deje borrar ahora se borra al volver a abrir. */
    cerrar() {
      cerrado = true;
      fila.length = 0;
      hijo?.kill('SIGKILL');
      if (temporal) { try { fs.rmSync(temporal, { force: true }); } catch { /* aún abierto */ } }
    },
  };
}
