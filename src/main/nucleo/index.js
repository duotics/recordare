// El cerebro de Recordare. API en docs/contratos.md («Núcleo» y «Continuidad»).
import fs from 'node:fs';
import path from 'node:path';
import { crearClave } from './archivos.js';
import { abrirBd, crearAlmacen } from './bd.js';
import { crearEscaneo, ESPERA_SIN_ACCESO } from './escaneo.js';
import { diaLocal } from './fechas.js';
import { crearMusica } from './musica.js';
import { crearPreparacion } from './preparar.js';
import { crearSeleccion } from './seleccion.js';
import { buscarFfmpeg } from './ffmpeg.js';
import { crearVideos } from './videos.js';

const MOTIVOS = ['danado', 'formato', 'tiempo', 'sin-acceso'];
const INTENTOS_DE_TIEMPO = 3;

const elemento = (f) => ({
  // Chromium guarda en memoria lo leído de una URL: al pasar del original a su copia tiene que cambiar.
  id: f.id, tipo: f.tipo, url: `medio://archivo/${f.id}${f.tipo === 'video' && f.convertido ? `?c=${f.convertido.slice(0, 32)}` : ''}`,
  nombre: f.nombre, carpeta: f.carpeta,
  // la fecha de modificación solo ordena: no se enseña
  tomada: (f.fechada && f.tomada) || null, ancho: f.ancho, alto: f.alto,
  favorita: Boolean(f.favorita), vistas: f.vistas, ultimaVista: f.ultima_vista,
  nueva: f.llegada !== null && f.vistas === 0,
});
const tope = (n, defecto = 100) => (Number.isFinite(n) && n >= 0 ? Math.floor(n) : defecto);

async function leerDelDisco(ruta, maximo) {
  const flujo = fs.createReadStream(ruta, { end: maximo - 1, highWaterMark: 1024 * 1024 });
  for await (const _ of flujo) { /* basta con que se pueda leer */ }
}

// maximoSegundos: () => lo que se muestra de cada video (0 = entero), para no convertir de más.
// Lo que va después de eso es para las pruebas.
export async function crearNucleo({ rutaBd, carpetaCache, azar = Math.random, ahora = () => new Date(), maximoSegundos,
  limiteMs = 20_000, topeCacheBytes = 2 * 1024 ** 3, guionHeic, leerEntero = leerDelDisco,
  ffmpeg = buscarFfmpeg(), carpetaVideos = path.join(path.dirname(carpetaCache), 'cache-videos'),
  topeVideosBytes = 5 * 1024 ** 3, atascoMs, espacioLibre }) {
  const bd = abrirBd(rutaBd, ahora);
  const almacen = crearAlmacen(bd);
  const { q } = almacen;
  const clave = crearClave(process.platform);
  let cerrado = false;
  const estaCerrado = () => cerrado;

  const escaneo = crearEscaneo({ almacen, clave, azar, ahora });
  const seleccion = crearSeleccion({ almacen, azar, ahora });
  const musica = crearMusica();
  const fila = (id) => q('SELECT * FROM archivos WHERE id = ?').get(id);
  const liberarEsperas = () => q('UPDATE archivos SET espera = NULL WHERE espera IS NOT NULL AND espera <= ?').run(ahora().getTime());

  /** Si la carpeta elegida entera dejó de responder (disco desconectado), no se prueban sus archivos uno a uno. */
  async function revisarCarpetaDe(f) {
    for (const raiz of JSON.parse(almacen.leer('raices', '[]'))) {
      const c = clave(raiz);
      if (f.dir !== c && !f.dir.startsWith(c + path.sep)) continue;
      try { await fs.promises.access(raiz); } catch { if (!cerrado) escaneo.esperarCarpeta(c); }
    }
  }

  /** Una foto de la nube que se corta a media descarga parece dañada. Si el disco no la entrega entera, no se culpa al archivo. */
  async function confirmarLectura(f) {
    let reloj;
    try {
      // Con límite: una unidad de red colgada dejaría a preparar() sin responder y la presentación quieta.
      await Promise.race([leerEntero(f.ruta, f.tipo === 'video' ? 8 * 1024 * 1024 : Infinity),
        new Promise((_, mal) => { reloj = setTimeout(mal, limiteMs); })]);
    } catch {
      if (cerrado) return;
      q('UPDATE archivos SET apartado = NULL, detalle = NULL, desde = NULL, intentos = 0, espera = ? WHERE id = ? AND apartado IS NOT NULL')
        .run(ahora().getTime() + ESPERA_SIN_ACCESO, f.id);
    } finally {
      clearTimeout(reloj);
    }
  }

  /** Devuelve una promesa que solo sirve para esperar las comprobaciones posteriores. */
  function reportarProblema(id, { motivo, detalle } = {}, deLaInterfaz = false) {
    if (cerrado) return Promise.resolve();
    const f = fila(id);
    if (!f || f.apartado) return Promise.resolve();
    let causa = MOTIVOS.includes(motivo) ? motivo : 'tiempo';
    // La interfaz no distingue «no se puede leer» de «está roto»: se comprueba antes de apartar.
    if (causa !== 'sin-acceso') {
      try { fs.statSync(f.ruta); } catch { causa = 'sin-acceso'; }
      if (f.tipo === 'video' ? videos?.falta(f) : f.convertido && !fs.existsSync(path.join(carpetaCache, f.convertido))) causa = 'sin-acceso';
    }
    // Un video que la interfaz no abre aún tiene una oportunidad: la copia de FFmpeg.
    if (deLaInterfaz && f.tipo === 'video' && (causa === 'formato' || causa === 'danado') && videos?.rehacer(f)) return Promise.resolve();
    return apartar(id, { motivo: causa, detalle });
  }

  /** Aplica el fallo ya decidido (también es por donde entran los de la conversión). */
  function apartar(id, { motivo: causa, detalle }) {
    const f = !cerrado && fila(id);
    if (!f || f.apartado) return Promise.resolve();
    if (causa === 'sin-acceso') {
      q('UPDATE archivos SET espera = ? WHERE id = ?').run(ahora().getTime() + ESPERA_SIN_ACCESO, id);
      return revisarCarpetaDe(f).catch(() => {});
    }
    const intentos = f.intentos + 1;
    const fuera = causa !== 'tiempo' || intentos >= INTENTOS_DE_TIEMPO;
    q('UPDATE archivos SET intentos = ?, apartado = ?, detalle = ?, desde = ? WHERE id = ?')
      .run(intentos, fuera ? causa : null, String(detalle ?? '').slice(0, 300), fuera ? ahora().toISOString() : null, id);
    return fuera ? confirmarLectura(f) : Promise.resolve();
  }

  const videos = ffmpeg ? crearVideos({ almacen, herramientas: ffmpeg, carpeta: carpetaVideos, ahora, limiteMs, topeBytes: topeVideosBytes, atascoMs,
    espacioLibre, maximoSegundos, apartar, reportar: reportarProblema, cerrado: estaCerrado }) : null;
  const preparacion = crearPreparacion({ almacen, carpetaCache, ahora, limiteMs, topeCacheBytes, guionHeic, herramientas: ffmpeg, videos,
    problema: reportarProblema, cerrado: estaCerrado });

  return {
    escanear: (carpetas, opciones) => escaneo.escanear(carpetas, opciones, estaCerrado),

    siguientes(n, opciones) {
      liberarEsperas();
      return seleccion.siguientes(n, opciones).map(elemento);
    },

    async preparar(id) {
      if (cerrado) return null;
      const f = await preparacion.preparar(id);
      if (!f || cerrado) return null;
      // «saltar»: ahora no se ofrece (esperando su copia, o es de una Live Photo); no es un fallo ni una vista.
      return f.saltar ? f : elemento(f);
    },

    archivoServible(id) {
      const f = !cerrado && fila(id);
      return f ? preparacion.servible(f) : null;
    },

    registrarVista(vista) {
      return seleccion.registrar(vista) ? elemento(fila(vista.id)) : null;
    },

    marcar(id, { favorita, oculta } = {}) {
      if (!fila(id)) return null;
      if (typeof favorita === 'boolean') q('UPDATE archivos SET favorita = ? WHERE id = ?').run(favorita ? 1 : 0, id);
      if (typeof oculta === 'boolean') q('UPDATE archivos SET oculta = ? WHERE id = ?').run(oculta ? 1 : 0, id);
      return elemento(fila(id));
    },

    reportarProblema(id, datos) { reportarProblema(id, datos, true); },

    problematicos(limite) {
      return q('SELECT * FROM archivos WHERE apartado IS NOT NULL AND presente = 1 AND activo = 1 ORDER BY desde DESC, id DESC LIMIT ?')
        .all(tope(limite))
        .map((f) => ({ ...elemento(f), motivo: f.apartado, detalle: f.detalle, desde: f.desde, intentos: f.intentos }));
    },

    reintentar(ids) {
      const sql = 'UPDATE archivos SET apartado = NULL, detalle = NULL, desde = NULL, intentos = 0, espera = NULL, receta = NULL, convertido = NULL WHERE apartado IS NOT NULL';
      if (ids === 'todos') return Number(q(`${sql} AND presente = 1 AND activo = 1`).run().changes);
      return Number(q(`${sql} AND id IN (SELECT value FROM json_each(?))`).run(JSON.stringify(Array.isArray(ids) ? ids : [])).changes);
    },

    rutaDe: (id) => fila(id)?.ruta ?? null,

    estadisticas({ tipos } = {}) {
      const lista = [tipos?.fotos !== false && 'foto', tipos?.videos !== false && 'video'].filter(Boolean);
      const vuelta = almacen.vuelta();
      const grupos = q(`SELECT tipo, COUNT(*) AS total, SUM(vistas > 0) AS vistas, SUM(favorita) AS favoritas, SUM(oculta) AS ocultas,
          SUM(apartado IS NOT NULL) AS problematicos,
          SUM(oculta = 0 AND apartado IS NULL) AS elegibles,
          SUM(oculta = 0 AND apartado IS NULL AND turno < ?) AS pendientes
          FROM archivos WHERE presente = 1 AND activo = 1 AND vivo = 0 AND tipo IN (SELECT value FROM json_each(?)) GROUP BY tipo`)
        .all(vuelta + 1, JSON.stringify(lista));
      const sumar = (campo) => grupos.reduce((s, g) => s + g[campo], 0);
      const de = (tipo) => grupos.find((g) => g.tipo === tipo)?.total ?? 0;
      const hoy = ahora();
      const dias = Array.from({ length: 30 }, (_, i) => diaLocal(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 29 + i, 12)));
      const porDia = new Map(q('SELECT dia, COUNT(*) AS n FROM historial WHERE dia >= ? GROUP BY dia').all(dias[0]).map((d) => [d.dia, d.n]));
      const total = sumar('total'), pendientes = sumar('pendientes');
      const convirtiendo = q(`SELECT COUNT(*) AS n FROM archivos WHERE convirtiendo = 1 AND presente = 1 AND activo = 1 AND oculta = 0
        AND apartado IS NULL AND tipo IN (SELECT value FROM json_each(?))`).get(JSON.stringify(lista)).n;
      return {
        convirtiendo,
        total, fotos: de('foto'), videos: de('video'),
        vistas: sumar('vistas'), nuncaVistas: total - sumar('vistas'),
        favoritas: sumar('favoritas'), ocultas: sumar('ocultas'), problematicos: sumar('problematicos'),
        vuelta: { numero: vuelta, mostradas: sumar('elegibles') - pendientes, pendientes },
        porDia: dias.map((dia) => ({ dia, vistas: porDia.get(dia) ?? 0 })),
        sincronizada: JSON.parse(almacen.leer('sincronizada', 'null')), // { en, nuevas } o null
      };
    },

    recientes(limite) {
      return q(`SELECT a.*, h.en AS vista_en FROM historial h JOIN archivos a ON a.id = h.archivo
          WHERE a.presente = 1 AND a.activo = 1 ORDER BY h.id DESC LIMIT ?`).all(tope(limite))
        .map((f) => ({ ...elemento(f), vistaEn: f.vista_en }));
    },

    ocultas(limite) {
      return q('SELECT * FROM archivos WHERE oculta = 1 AND presente = 1 AND activo = 1 ORDER BY nombre LIMIT ?').all(tope(limite)).map(elemento);
    },

    reiniciarVuelta: () => seleccion.reiniciar(),
    borrarHistorial: () => seleccion.borrarHistorial(),
    listarMusica: (carpeta) => musica.listar(carpeta),
    archivoMusica: (id) => musica.archivo(id),

    cerrar() {
      if (cerrado) return;
      cerrado = true;
      escaneo.cancelar();
      preparacion.cerrar();
      videos?.cerrar();
      bd.close();
    },
  };
}
