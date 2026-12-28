// Los próximos 5 elementos, ya decodificados (o decodificándose) antes de que les toque.
import { cargar, liberar } from './cargar.js';

const TAMANO = 5;
const A_LA_VEZ = 2;
export const FALLOS_SEGUIDOS = 20;

export function crearCola({ puente, tiempos, enPantalla }) {
  let entradas = [];
  // Ya salió de la cola y el núcleo aún no sabe qué pasó (ni vista, ni descartada): no se puede volver a pedir.
  const enMano = new Set();
  const saltados = new Set(); // desde la última que sí cargó; el núcleo no debería ofrecerlos dos veces
  let fallos = 0;
  let version = 0;
  let llenando = null;
  let cargando = 0;

  const sacar = (entrada) => { const i = entradas.indexOf(entrada); if (i >= 0) entradas.splice(i, 1); };

  function entrada(elemento, medio = null) {
    const e = { elemento, medio, promesa: medio ? Promise.resolve(medio) : null, descartada: false };
    e.cargar = () => (e.promesa ??= preparar(e));
    return e;
  }

  async function preparar(e) {
    cargando++;
    try {
      const listo = await puente.presentacion.preparar(e.elemento.id);
      if (!listo) { fallos++; sacar(e); return null; } // el núcleo ya lo anotó
      // ahora no toca (esperando su copia, o parte de una Live Photo): ni es un fallo ni cuenta como visto
      if (listo.saltar) {
        if (saltados.has(listo.id)) fallos++; // si aun así vuelve, que no haya un bucle sin pausa
        saltados.add(listo.id);
        sacar(e);
        return null;
      }
      const medio = await cargar(listo, tiempos);
      if (e.descartada) { liberar(medio); return null; }
      fallos = 0;
      saltados.clear();
      e.medio = medio;
      return medio;
    } catch (error) {
      if (e.descartada) return null;
      fallos++;
      sacar(e);
      if (error?.motivo) {
        const { id } = e.elemento;
        enMano.add(id);
        Promise.resolve(puente.presentacion.problema({ id, motivo: error.motivo, detalle: error.detalle }))
          .catch(() => {}).finally(() => enMano.delete(id));
      }
      return null;
    } finally {
      cargando--;
      queueMicrotask(precargar);
    }
  }

  function precargar() {
    for (let i = 0; i < entradas.length && cargando < A_LA_VEZ && fallos < FALLOS_SEGUIDOS; i++) {
      const e = entradas[i];
      // un video preparado ocupa un decodificador: solo el que sigue
      if (!e.promesa && (e.elemento.tipo === 'foto' || i === 0)) e.cargar();
    }
  }

  // «urgente»: hay que entregar algo ya, así que si no queda nada nuevo se admite repetir
  function llenar(urgente = false) {
    if (llenando || entradas.length >= TAMANO) return llenando ?? Promise.resolve();
    const v = version;
    const pedido = (async () => {
      const faltan = TAMANO - entradas.length;
      const evitar = [...new Set([...entradas.map((e) => e.elemento.id), ...enMano, ...enPantalla()])];
      let lista = await puente.presentacion.siguientes(faltan, evitar);
      // biblioteca muy chica: primero se repite lo ya registrado; en último caso, lo que sea
      if (!lista.length && urgente && !entradas.length && evitar.length) {
        const pendientes = [...enMano];
        lista = await puente.presentacion.siguientes(faltan, pendientes);
        if (!lista.length && pendientes.length) lista = await puente.presentacion.siguientes(faltan, []);
      }
      if (v === version) entradas.push(...lista.map((x) => entrada(x)));
    })().finally(() => { if (llenando === pedido) llenando = null; precargar(); });
    return (llenando = pedido);
  }

  return {
    /** -> { medio } | { sin: 'vacio' | 'fallos' } */
    async tomar() {
      for (;;) {
        if (fallos >= FALLOS_SEGUIDOS) { fallos = 0; return { sin: 'fallos' }; }
        if (!entradas.length) {
          await llenar();
          if (!entradas.length) await llenar(true);
          if (!entradas.length) return { sin: 'vacio' };
        }
        const e = entradas[0];
        const medio = await e.cargar();
        if (entradas[0] !== e) continue;
        entradas.shift();
        if (!medio) continue;
        enMano.add(medio.elemento.id); // antes de pedir más
        llenar().catch(() => {});
        return { medio };
      }
    },
    /** Fotos de la cola que acompañan a la que se va a mostrar (plantillas de varias). */
    async acompanantes(sirve, maximo, seguidas) {
      const tomados = [];
      await llenar().catch(() => {});
      for (const e of [...entradas]) {
        if (tomados.length >= maximo || fallos >= FALLOS_SEGUIDOS) break;
        if (e.elemento.tipo !== 'foto') { if (seguidas) break; continue; }
        const medio = await e.cargar();
        if (!medio || !entradas.includes(e)) continue;
        if (sirve(medio)) { sacar(e); enMano.add(medio.elemento.id); tomados.push(medio); } else if (seguidas) break;
      }
      llenar().catch(() => {});
      return tomados;
    },
    devolver(medios) {
      for (const m of medios) enMano.delete(m.elemento.id);
      entradas.unshift(...medios.filter((m) => !m.liberado).map((m) => entrada(m.elemento, m)));
    },
    /** El núcleo ya lo sabe (vista, problema) o se saltó antes de contar: se puede volver a ofrecer. */
    soltar(id) { enMano.delete(id); },
    /** Vuelve a estar en pantalla sin haber contado: fuera de la cola y en mano. */
    retomar(id) { this.quitar(id); enMano.add(id); },
    quitar(id) {
      for (const e of entradas.filter((x) => x.elemento.id === id)) { e.descartada = true; liberar(e.medio); sacar(e); }
    },
    vaciar() {
      version++;
      llenando = null;
      fallos = 0;
      for (const e of entradas) { e.descartada = true; liberar(e.medio); }
      entradas = [];
    },
    get largo() { return entradas.length; },
  };
}
