// Lista larga: pide de a 60 y amplía al acercarse al final. La API solo admite «los primeros n».
import { h } from './dom.js';

const PASO = 60;

export function listaPaginada({ etiqueta, pedir, clave, fila, vacio, raizScroll, alContar }) {
  const ul = h('ul', { clase: 'pn-lista', 'aria-label': etiqueta });
  const mensaje = h('div', { clase: 'pn-vacio', role: 'status' }, 'Cargando…');
  const mas = h('button', { type: 'button', clase: 'boton pn-mas', hidden: true, onclick: () => cargar(cuantos + PASO) }, 'Ver más');
  const nodo = h('div', { clase: 'pn-bloque' }, mensaje, ul, mas);
  const filas = new Map();
  let cuantos = 0;
  let cargando = false;
  let vivo = true;

  const observador = new IntersectionObserver((entradas) => {
    if (entradas.some((e) => e.isIntersecting) && !mas.hidden) cargar(cuantos + PASO);
  }, { root: raizScroll, rootMargin: '300px' });

  function revisarVacio() {
    const sinNada = ul.children.length === 0 && mas.hidden;
    mensaje.hidden = !sinNada;
    if (sinNada) mensaje.replaceChildren(...[vacio].flat());
    alContar?.(ul.children.length);
  }

  function quitar(li) {
    for (const [k, v] of filas) if (v === li) filas.delete(k);
    li.remove();
    revisarVacio();
    // Se vació lo cargado pero quedan más: traerlos.
    if (!ul.children.length && !mas.hidden) cargar(cuantos);
  }

  async function cargar(n) {
    if (cargando || !vivo) return;
    cargando = true;
    try {
      const datos = await pedir(n);
      if (!vivo) return;
      cuantos = n;
      const vistas = new Set();
      let posicion = 0;
      for (const item of datos) {
        const k = clave(item);
        if (vistas.has(k)) continue;
        vistas.add(k);
        let li = filas.get(k);
        if (!li) filas.set(k, (li = fila(item)));
        if (ul.children[posicion] !== li) ul.insertBefore(li, ul.children[posicion] ?? null);
        posicion++;
      }
      for (const [k, li] of filas) if (!vistas.has(k)) { li.remove(); filas.delete(k); }
      mas.hidden = datos.length < n;
      revisarVacio();
      // Si el botón sigue a la vista, volver a observar dispara otra carga.
      observador.unobserve(mas);
      if (!mas.hidden) observador.observe(mas);
    } catch {
      mensaje.hidden = false;
      mensaje.textContent = 'No se pudo cargar la lista.';
    } finally {
      cargando = false;
    }
  }

  cargar(PASO);
  return {
    nodo,
    quitar,
    recargar: () => cargar(cuantos || PASO),
    destruir: () => { vivo = false; observador.disconnect(); },
  };
}
