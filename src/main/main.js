import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as electron from 'electron';
import { crearAlmacenAjustes } from './ajustes.js';
import { heredar } from './heredar.js';
import { atenderInterfaz } from './ipc.js';
import { crearNucleo } from './nucleo/index.js';
import { ESQUEMAS, ORIGEN, atenderApp, atenderMedios } from './protocolo.js';
import { crearRegistro } from './registro.js';
import { crearSincronizacion } from './sincronizar.js';

const { app, BrowserWindow, Menu, nativeImage, powerSaveBlocker, protocol, screen, session } = electron;
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OCULTA = process.env.RECORDARE_OCULTA === '1'; // pruebas: ventana fuera de la pantalla y sin foco

if (process.env.RECORDARE_DATOS) app.setPath('userData', path.resolve(process.env.RECORDARE_DATOS));
const datos = app.getPath('userData');
const registro = crearRegistro(datos);
process.on('uncaughtException', (e) => registro('Excepción no atendida', e));
process.on('unhandledRejection', (e) => registro('Promesa rechazada', e));

protocol.registerSchemesAsPrivileged(ESQUEMAS);
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.setAppUserModelId('dev.duotics.recordare');

let ventana = null;
if (!app.requestSingleInstanceLock()) app.quit();
else {
  if (!process.env.RECORDARE_DATOS) heredar(datos);
  app.on('second-instance', () => { if (ventana) { if (ventana.isMinimized()) ventana.restore(); ventana.focus(); } });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(iniciar).catch((e) => { registro('No se pudo iniciar', e); app.exit(1); });
}

async function iniciar() {
  Menu.setApplicationMenu(null);
  const almacen = crearAlmacenAjustes(path.join(datos, 'ajustes.json'));
  const nucleo = await crearNucleo({ rutaBd: path.join(datos, 'bitacora.db'), carpetaCache: path.join(datos, 'cache-fotos'), maximoSegundos: () => almacen.leer().video.maximoSegundos });
  protocol.handle('app', atenderApp(RAIZ));
  protocol.handle('medio', atenderMedios(nucleo, {
    miniaturaDe: async (ruta) => (await nativeImage.createThumbnailFromPath(ruta, { width: 256, height: 256 })).toJPEG(82),
  }));
  session.defaultSession.setPermissionRequestHandler((_w, permiso, decidir) => decidir(permiso === 'fullscreen'));

  // Pantalla encendida solo mientras la ventana se ve
  let bloqueo = null;
  const ajustarPantalla = () => {
    const quiere = almacen.leer().ventana.pantallaEncendida && ventana && !ventana.isDestroyed() && ventana.isVisible() && !ventana.isMinimized();
    if (quiere && bloqueo === null) bloqueo = powerSaveBlocker.start('prevent-display-sleep');
    if (!quiere && bloqueo !== null) { powerSaveBlocker.stop(bloqueo); bloqueo = null; }
  };
  const ajustarInicio = () => { if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: almacen.leer().ventana.iniciarConWindows }); };

  let canal;
  let enCurso = null;
  const escanear = () => {
    const este = recorrer().finally(() => { if (enCurso === este) enCurso = null; });
    return (enCurso = este);
  };
  const recorrer = async () => {
    const { carpetas } = almacen.leer();
    canal.avisar('biblioteca.progreso', { activo: true, encontradas: 0, carpeta: '' });
    let ultimo = 0; let resumen = null;
    try {
      resumen = await nucleo.escanear(carpetas, { alProgreso: (p) => { ultimo = p.encontradas; canal.avisar('biblioteca.progreso', { activo: true, ...p }); } });
      return resumen;
    } finally {
      if (!resumen?.cancelado) canal.avisar('biblioteca.progreso', { activo: false, encontradas: resumen?.total ?? ultimo, carpeta: '', resumen });
    }
  };
  const sincronizacion = crearSincronizacion({ escanear: () => enCurso ?? escanear(), alFallar: (e) => registro('Sincronización', e) });
  const alGuardarAjustes = (antes, despues) => {
    ajustarPantalla();
    if (antes.ventana.iniciarConWindows !== despues.ventana.iniciarConWindows) ajustarInicio();
    if (despues.configurado && JSON.stringify(antes.carpetas) !== JSON.stringify(despues.carpetas)) escanear().catch((e) => registro('Escaneo', e));
    sincronizacion.ajustar(despues.configurado && despues.sincronizar);
  };
  canal = atenderInterfaz({ electron, nucleo, almacen, ventana: () => ventana, escanear, alGuardarAjustes, registro });

  const { ventana: preferida, configurado } = almacen.leer();
  const area = screen.getPrimaryDisplay().workAreaSize;
  ventana = new BrowserWindow({
    width: OCULTA ? 1920 : Math.min(1440, area.width), height: OCULTA ? 1080 : Math.min(860, area.height), minWidth: Math.min(720, area.width), minHeight: Math.min(480, area.height),
    ...(OCULTA && { x: -10000, y: -10000, skipTaskbar: true, frame: false, enableLargerThanScreen: true, focusable: false }),
    show: false, title: 'Recordare', backgroundColor: '#0b0d12', autoHideMenuBar: true, icon: path.join(RAIZ, 'recursos/icono.png'),
    webPreferences: { preload: path.join(RAIZ, 'src/preload/preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false, backgroundThrottling: !OCULTA },
  });
  ventana.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  ventana.webContents.on('will-navigate', (e) => e.preventDefault());
  ventana.webContents.on('will-attach-webview', (e) => e.preventDefault());
  for (const ev of ['enter-full-screen', 'leave-full-screen', 'maximize', 'unmaximize']) ventana.on(ev, () => canal.avisar('ventana.cambio', canal.estadoVentana()));
  for (const ev of ['show', 'hide', 'minimize', 'restore']) ventana.on(ev, ajustarPantalla);
  ventana.once('ready-to-show', () => {
    if (OCULTA) return ventana.showInactive();
    if (configurado && preferida.alAbrir === 'completa') ventana.setFullScreen(true);
    else if (!configurado || preferida.alAbrir === 'maximizada') ventana.maximize();
    ventana.show();
  });

  // Continuidad: si la interfaz se cae (p. ej. un archivo que revienta el decodificador), se anota y se recarga sola.
  const caidas = [];
  const recuperar = (motivo) => {
    registro(`Interfaz caída: ${motivo}`);
    const id = canal.ultimoPreparado();
    if (id) nucleo.reportarProblema(id, { motivo: 'tiempo', detalle: `La interfaz se cerró al abrirlo (${motivo})` });
    const ahora = Date.now(); caidas.push(ahora);
    const recientes = caidas.filter((t) => ahora - t < 5 * 60 * 1000).length;
    setTimeout(() => { if (ventana && !ventana.isDestroyed()) ventana.webContents.reload(); }, Math.min(60_000, 500 * 2 ** (recientes - 1)));
  };
  ventana.webContents.on('render-process-gone', (_e, d) => { if (d.reason !== 'clean-exit') recuperar(d.reason); });
  let congelada = null;
  ventana.on('unresponsive', () => { congelada ??= setTimeout(() => { congelada = null; ventana?.webContents.forcefullyCrashRenderer(); }, 20_000); });
  ventana.on('responsive', () => { clearTimeout(congelada); congelada = null; });
  ventana.on('closed', () => { ventana = null; ajustarPantalla(); });

  await ventana.loadURL(`${ORIGEN}/src/renderer/index.html`);
  if (configurado) { ajustarInicio(); sincronizacion.ajustar(almacen.leer().sincronizar); }
  app.on('will-quit', () => { sincronizacion.parar(); nucleo.cerrar(); });
}
