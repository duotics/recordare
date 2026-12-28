export const AMPLIACION_MAXIMA = 1.6; // una foto pequeña no se estira más que esto (en píxeles reales)

/** Mete ancho×alto dentro de maxAncho×maxAlto sin recortar. `limitada`: no llena porque sería estirarla demasiado. */
export function encajar(medio, maxAncho, maxAlto, dpr = 1, tope = AMPLIACION_MAXIMA) {
  const cabe = Math.min(maxAncho / medio.ancho, maxAlto / medio.alto);
  const escala = Math.min(cabe, tope / dpr);
  return { ancho: medio.ancho * escala, alto: medio.alto * escala, limitada: escala < cabe - 1e-6 };
}

export const proporcion = (m) => m.ancho / m.alto;
export const esVertical = (m) => m.alto > m.ancho * 1.05;
export const esHorizontal = (m) => m.ancho > m.alto * 1.05;
export const esPanoramica = (m, marco) => proporcion(m) > Math.max(2.2, (marco.ancho / marco.alto) * 1.3);
export const esPequena = (m, marco) => {
  const r = encajar(m, marco.ancho, marco.alto, marco.dpr);
  return r.limitada && r.ancho * r.alto < marco.ancho * marco.alto * 0.45;
};

export function ubicar(el, x, y, ancho, alto) {
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  el.style.width = `${ancho}px`;
  el.style.height = `${alto}px`;
}
