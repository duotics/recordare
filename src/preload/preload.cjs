// Puente entre la interfaz y el proceso principal. La forma está en docs/contratos.md.
const { contextBridge, ipcRenderer } = require('electron');
const pedir = (canal) => (...datos) => ipcRenderer.invoke(canal, ...datos);
const oir = (canal) => (cb) => {
  const f = (_e, dato) => cb(dato);
  ipcRenderer.on(canal, f);
  return () => ipcRenderer.removeListener(canal, f);
};
const grupo = (nombre, acciones) => Object.fromEntries(acciones.map((a) => [a, pedir(`${nombre}.${a}`)]));

contextBridge.exposeInMainWorld('recordare', {
  ajustes: { ...grupo('ajustes', ['leer', 'guardar']), alCambiar: oir('ajustes.cambio') },
  carpetas: grupo('carpetas', ['elegir', 'sugeridas']),
  biblioteca: {
    ...grupo('biblioteca', ['escanear', 'estadisticas', 'recientes', 'ocultas', 'problematicos', 'reintentar', 'marcar', 'abrirUbicacion', 'reiniciarVuelta', 'borrarHistorial']),
    alProgreso: oir('biblioteca.progreso'),
  },
  presentacion: grupo('presentacion', ['siguientes', 'preparar', 'vista', 'problema']),
  musica: grupo('musica', ['lista']),
  ventana: { ...grupo('ventana', ['estado', 'completa', 'minimizar', 'cerrar']), alCambiar: oir('ventana.cambio') },
  app: grupo('app', ['info', 'abrir']),
});
