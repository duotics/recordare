// Atiende lo que pide la interfaz. Todo dato que llega se valida: ids enteros, límites acotados.
import { randomUUID } from 'node:crypto';
import { ORIGEN } from './protocolo.js';

// Lo único que la app abre fuera, y solo cuando alguien pulsa el enlace.
const ENLACES = { duotics: 'https://duotics.dev', proyecto: 'https://github.com/duotics/recordare', descargas: 'https://github.com/duotics/recordare/releases/latest' };

const entero = (v) => { const n = Number(v); if (!Number.isSafeInteger(n) || n < 1) throw new TypeError('Identificador no válido'); return n; };
const limite = (v, max, d) => (Number.isFinite(v) ? Math.min(max, Math.max(1, Math.floor(v))) : d);
const lista = (v) => (Array.isArray(v) ? v.slice(0, 500).map(entero) : []);

export function atenderInterfaz({ electron, nucleo, almacen, ventana, escanear, alGuardarAjustes, registro }) {
  const { ipcMain, dialog, shell, app } = electron;
  const sesion = randomUUID();
  const estado = { preparando: null };
  const conMiniatura = (elementos) => elementos.map((e) => ({ ...e, miniatura: `medio://miniatura/${e.id}` }));
  const avisar = (canal, dato) => { const v = ventana(); if (v && !v.isDestroyed()) v.webContents.send(canal, dato); };
  const estadoVentana = () => { const v = ventana(); return { completa: v?.isFullScreen() ?? false, maximizada: v?.isMaximized() ?? false }; };

  const acciones = {
    'ajustes.leer': () => almacen.leer(),
    'ajustes.guardar': (cambio) => {
      const antes = almacen.leer(); const despues = almacen.guardar(cambio);
      alGuardarAjustes(antes, despues); avisar('ajustes.cambio', despues);
      return despues;
    },
    'carpetas.elegir': async ({ titulo, multiple } = {}) => {
      const r = await dialog.showOpenDialog(ventana(), {
        title: typeof titulo === 'string' ? titulo.slice(0, 120) : 'Elegir carpeta', buttonLabel: 'Elegir',
        properties: ['openDirectory', 'dontAddToRecent', ...(multiple ? ['multiSelections'] : [])] });
      return r.canceled ? [] : r.filePaths;
    },
    'carpetas.sugeridas': () => [['Imágenes', 'pictures'], ['Videos', 'videos'], ['Música', 'music']]
      .flatMap(([nombre, clave]) => { try { return [{ nombre, ruta: app.getPath(clave) }]; } catch { return []; } }),
    'biblioteca.escanear': () => escanear(),
    'biblioteca.estadisticas': () => nucleo.estadisticas({ tipos: almacen.leer().tipos }),
    'biblioteca.recientes': (n) => conMiniatura(nucleo.recientes(limite(n, 1000, 60))),
    'biblioteca.ocultas': (n) => conMiniatura(nucleo.ocultas(limite(n, 1000, 60))),
    'biblioteca.problematicos': (n) => conMiniatura(nucleo.problematicos(limite(n, 1000, 60))),
    'biblioteca.reintentar': (ids) => nucleo.reintentar(ids === 'todos' ? 'todos' : lista(ids)),
    'biblioteca.marcar': (id, { favorita, oculta } = {}) => nucleo.marcar(entero(id), {
      ...(typeof favorita === 'boolean' && { favorita }), ...(typeof oculta === 'boolean' && { oculta }) }),
    'biblioteca.abrirUbicacion': (id) => { const ruta = nucleo.rutaDe(entero(id)); if (ruta) shell.showItemInFolder(ruta); return Boolean(ruta); },
    'biblioteca.reiniciarVuelta': () => nucleo.reiniciarVuelta(),
    'biblioteca.borrarHistorial': () => nucleo.borrarHistorial(),
    'presentacion.siguientes': (n, evitar) => { const { orden, tipos, repetir } = almacen.leer(); return nucleo.siguientes(limite(n, 20, 5), { orden, tipos, repetir, evitar: lista(evitar) }); },
    'presentacion.preparar': (id) => { estado.preparando = entero(id); return nucleo.preparar(estado.preparando); },
    'presentacion.vista': (v = {}) => nucleo.registrarVista({ id: entero(v.id), sesion, duracionMs: limite(v.duracionMs, 864e5, 1), completa: v.completa === true, plantilla: String(v.plantilla ?? '').slice(0, 30) }),
    'presentacion.problema': (p = {}) => nucleo.reportarProblema(entero(p.id), { motivo: p.motivo, detalle: String(p.detalle ?? '').slice(0, 300) }),
    'musica.lista': async () => { const { carpeta } = almacen.leer().musica; return carpeta ? (await nucleo.listarMusica(carpeta)).map((m) => ({ ...m, url: `medio://musica/${encodeURIComponent(m.id)}` })) : []; },
    'ventana.estado': estadoVentana,
    'ventana.completa': (valor) => { const v = ventana(); v.setFullScreen(typeof valor === 'boolean' ? valor : !v.isFullScreen()); return v.isFullScreen(); },
    'ventana.minimizar': () => ventana().minimize(),
    'ventana.cerrar': () => ventana().close(),
    'app.info': () => ({ version: app.getVersion() }),
    'app.abrir': async (cual) => { if (!Object.hasOwn(ENLACES, cual)) throw new TypeError('Enlace no permitido'); await shell.openExternal(ENLACES[cual]); },
  };
  for (const [canal, accion] of Object.entries(acciones)) {
    ipcMain.handle(canal, async (evento, ...datos) => {
      if (!evento.senderFrame?.url.startsWith(`${ORIGEN}/`)) throw new Error('Origen no permitido');
      try { return await accion(...datos); } catch (e) { registro(`Fallo en ${canal}`, e); throw new Error(`No se pudo completar ${canal}`); }
    });
  }
  return { avisar, estadoVentana, ultimoPreparado: () => estado.preparando };
}
