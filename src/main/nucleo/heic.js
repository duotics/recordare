// Un solo hilo y una conversión a la vez. Si se cuelga o se cae, se reemplaza.
import { Worker } from 'node:worker_threads';

export function crearConversorHeic({ limiteMs, guion = new URL('./heic-trabajador.js', import.meta.url) }) {
  let hilo = null;
  let cola = Promise.resolve();
  let cerrado = false;

  function ejecutar(trabajo) {
    if (cerrado) return Promise.resolve({ fallo: 'sin-acceso' });
    hilo ??= new Worker(guion);
    const actual = hilo;
    actual.ref();
    return new Promise((resolver) => {
      const fin = (salida, matar) => {
        clearTimeout(reloj);
        actual.off('message', alMensaje).off('error', alError).off('exit', alSalir);
        if (matar) {
          if (hilo === actual) hilo = null;
          actual.on('error', () => {});
          actual.terminate();
        } else actual.unref();
        resolver(salida);
      };
      const alMensaje = (m) => fin(m);
      const alError = () => fin({ fallo: 'formato' }, true);
      const alSalir = () => fin({ fallo: cerrado ? 'sin-acceso' : 'formato' }, true);
      const reloj = setTimeout(() => fin({ fallo: 'tiempo' }, true), limiteMs);
      actual.on('message', alMensaje).on('error', alError).on('exit', alSalir);
      actual.postMessage(trabajo);
    });
  }

  return {
    convertir(trabajo) {
      const tarea = cola.then(() => ejecutar(trabajo));
      cola = tarea.catch(() => {});
      return tarea;
    },
    cerrar() {
      cerrado = true;
      hilo?.terminate();
      hilo = null;
    },
  };
}
