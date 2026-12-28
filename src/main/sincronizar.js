// Busca cambios en las carpetas cada cierto rato. Se pregunta en vez de vigilar: un vigilante no avisa en unidades
// de red o de la nube, y mantiene abierta la carpeta (Windows no dejaría expulsar una memoria USB).
const MINIMO = 3 * 60_000;
const MAXIMO = 60 * 60_000;
const AL_ABRIR = 2500;

/** Cuanto más tarda en recorrerlas, menos seguido lo hace: como mucho, el 1 % del tiempo. */
export const cadaCuanto = (ms) => Math.min(MAXIMO, Math.max(MINIMO, ms * 100));

/** `escanear` -> resumen con `ms`. Devuelve { ajustar(activa), parar() }. */
export function crearSincronizacion({ escanear, alFallar }) {
  let reloj = null;
  let activa = false;
  const programar = (ms) => {
    clearTimeout(reloj);
    reloj = setTimeout(async () => {
      let r = null;
      try { r = await escanear(); } catch (e) { alFallar(e); }
      if (activa) programar(cadaCuanto(r?.ms ?? 0));
    }, ms);
  };
  const parar = () => { activa = false; clearTimeout(reloj); reloj = null; };
  return {
    ajustar(quiere) {
      if (quiere === activa) return;
      if (!quiere) return parar();
      activa = true;
      programar(AL_ABRIR);
    },
    parar,
  };
}
