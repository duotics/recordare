const NOMBRES = ['fundido', 'deslizar', 'zoom', 'desenfoque'];
const curva = 'cubic-bezier(.45, .05, .2, 1)';
let anterior = '';

export function elegirTransicion(nombre, azar = Math.random) {
  if (nombre !== 'variada') return nombre;
  const otras = NOMBRES.filter((n) => n !== anterior);
  return (anterior = otras[Math.floor(azar() * otras.length)]);
}

// La escena nueva siempre entra por encima de la anterior, que sigue opaca: nunca se ve el fondo vacío.
function cuadros(nombre, direccion) {
  if (nombre === 'deslizar') {
    return [
      [{ transform: `translateX(${direccion * 100}%)` }, { transform: 'translateX(0)' }],
      [{ transform: 'translateX(0)' }, { transform: `translateX(${-direccion * 22}%)` }],
    ];
  }
  if (nombre === 'zoom') {
    return [[{ opacity: 0, transform: 'scale(1.12)' }, { opacity: 1, transform: 'scale(1)' }], [{ transform: 'scale(1)' }, { transform: 'scale(1.05)' }]];
  }
  if (nombre === 'desenfoque') {
    return [
      [{ opacity: 0, filter: 'blur(28px)' }, { opacity: 1, filter: 'blur(0px)' }],
      [{ filter: 'blur(0px)', transform: 'scale(1)' }, { filter: 'blur(20px)', transform: 'scale(1.08)' }],
    ];
  }
  return [[{ opacity: 0 }, { opacity: 1 }], null];
}

/** -> { hecho: Promise, terminar() } */
export function transicionar(nueva, vieja, { nombre, ms, direccion = 1 }) {
  const reducido = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [entra, sale] = cuadros(reducido ? 'fundido' : nombre, direccion);
  const opciones = { duration: ms, easing: curva, fill: 'both', id: 'transicion' };
  const animaciones = [nueva.animate(entra, opciones)];
  if (vieja && sale) animaciones.push(vieja.animate(sale, opciones));
  let resolver;
  const hecho = new Promise((r) => { resolver = r; });
  let acabada = false;
  const terminar = () => {
    if (acabada) return;
    acabada = true;
    for (const a of animaciones) a.cancel();
    clearTimeout(reloj);
    resolver();
  };
  const reloj = setTimeout(terminar, ms); // no depende de que la ventana esté pintando
  return { hecho, terminar };
}
