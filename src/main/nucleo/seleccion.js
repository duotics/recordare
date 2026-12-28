// Qué mostrar. Pedir no cuenta: solo registrar la vista mueve la vuelta.
//  - Vuelta justa: cada archivo tiene «turno» = vuelta en que le toca + azar. Pendiente: turno < vuelta+1.
//  - Continuo: «paso» = pase en que le toca. Pendiente: paso = pase.
import { diaLocal, fechaLocal } from './fechas.js';

const CANDIDATAS = 8;
const MINIMO_RECUERDOS = 12;

export function crearSeleccion({ almacen, azar, ahora }) {
  const { q, tx } = almacen;
  const ofrecidos = new Map(); // id -> cómo se ofreció, hasta que se ve
  let ultimosTipos = ['foto', 'video'];
  let cuenta = 0;

  const json = (s) => JSON.stringify([...s]);
  const sorteo = (lista) => lista[Math.floor(azar() * lista.length)];
  const NO_EN = 'id NOT IN (SELECT value FROM json_each(?))';

  const contar = (tipos, extra = '', ...datos) => Object.fromEntries(tipos.map((t) => [t,
    q(`SELECT COUNT(*) AS n FROM archivos INDEXED BY i_turno WHERE listo = 1 AND tipo = ? ${extra}`).get(t, ...datos).n]));
  const suma = (o) => Object.values(o).reduce((a, b) => a + b, 0);
  const tipoAlAzar = (pesos) => {
    let r = azar() * suma(pesos);
    for (const [t, n] of Object.entries(pesos)) { r -= n; if (n > 0 && r < 0) return t; }
    return Object.keys(pesos).find((t) => pesos[t] > 0);
  };
  const ultimasVistas = (n) => q('SELECT archivo FROM historial ORDER BY id DESC LIMIT ?').all(n).map((f) => f.archivo);
  const huecoPara = (total) => (total > 1 ? Math.max(1, Math.min(8, Math.floor(total / 4))) : 0);
  /** Alguna de esta vuelta está esperando su copia convertida: la vuelta no se cierra sin ella. */
  const esperaCopia = (tipos, vuelta) => tipos.includes('video') && Boolean(q(`SELECT 1 FROM archivos INDEXED BY i_convirtiendo
      WHERE convirtiendo = 1 AND turno < ? AND presente = 1 AND activo = 1 AND oculta = 0 AND apartado IS NULL LIMIT 1`).get(vuelta + 1));

  /** Primer archivo desde un punto al azar del tramo [desde, hasta), dando la vuelta si hace falta. */
  function sondear(tipo, desde, hasta, fuera, soloNuevas = false) {
    const sql = `SELECT * FROM archivos INDEXED BY ${soloNuevas ? 'i_nueva_turno' : 'i_turno'}
      WHERE listo = 1 AND tipo = ? ${soloNuevas ? 'AND nueva = 1' : ''} AND turno >= ? AND turno < ? AND ${NO_EN} ORDER BY turno LIMIT 1`;
    const r = desde + azar() * Math.min(1, hasta - desde);
    return q(sql).get(tipo, r, hasta, fuera) ?? q(sql).get(tipo, desde, hasta, fuera);
  }

  function candidatas(pesos, desde, hasta, fuera, soloNuevas) {
    const salida = new Map();
    for (let i = 0; i < CANDIDATAS; i++) {
      const tipo = tipoAlAzar(pesos);
      const f = tipo && sondear(tipo, desde, hasta, fuera, soloNuevas);
      if (f) salida.set(f.id, f);
    }
    return [...salida.values()];
  }

  /** Las que aparecieron después en una carpeta ya conocida y nunca se han visto, de la última en llegar hacia atrás. */
  const llegadas = (c) => c.tipos.flatMap((t) => q(`SELECT * FROM archivos
      WHERE tipo = ? AND llegada IS NOT NULL AND vistas = 0 AND listo = 1 AND turno < ? AND ${NO_EN} ORDER BY llegada DESC LIMIT ?`)
    .all(t, almacen.vuelta() + 1, json(c.excluidos), CANDIDATAS));

  /** La que menos se parece (carpeta y día) a las últimas mostradas. */
  function distinta(lista, anteriores) {
    let mejor, puntos = Infinity;
    for (const f of lista) {
      const p = anteriores.reduce((s, a, i) => s + ((a.dir === f.dir) + (a.tomada.slice(0, 10) === f.tomada.slice(0, 10))) / (i + 1), 0);
      if (p < puntos) { puntos = p; mejor = f; }
    }
    return mejor;
  }

  function contextoInicial(evitar) {
    const porId = new Map(q('SELECT id, dir, tomada FROM archivos WHERE id IN (SELECT value FROM json_each(?))').all(json(evitar.slice(-4))).map((f) => [f.id, f]));
    const vistas = q('SELECT a.dir, a.tomada FROM historial h JOIN archivos a ON a.id = h.archivo ORDER BY h.id DESC LIMIT 4').all();
    return [...evitar.slice(-4).reverse().map((id) => porId.get(id)).filter(Boolean), ...vistas];
  }

  function agregar(c, fila, marca = {}) {
    c.elegidos.push(fila);
    c.excluidos.add(fila.id);
    c.anteriores.unshift(fila);
    c.anteriores.length = Math.min(c.anteriores.length, 6);
    ofrecidos.delete(fila.id);
    ofrecidos.set(fila.id, { orden: c.orden, ...marca });
    if (ofrecidos.size > 2000) ofrecidos.delete(ofrecidos.keys().next().value);
  }

  /** Favoritas que aún deben su salida extra de la vuelta (a partir de la mitad), salvo las `hueco` recién vistas. */
  function favoritasConExtra(tipos, vuelta, total, sinVer, hueco) {
    if ((total - sinVer) * 2 < total) return [];
    const recientes = new Set(ultimasVistas(hueco));
    return tipos.flatMap((t) => q(`SELECT * FROM archivos INDEXED BY i_favorita
        WHERE favorita = 1 AND listo = 1 AND tipo = ? AND extra < ? AND turno >= ? LIMIT 500`).all(t, vuelta, vuelta + 1))
      .filter((f) => !recientes.has(f.id));
  }

  function aleatorio(c) {
    let vuelta = almacen.vuelta();
    const total = suma(contar(c.tipos));
    if (!total) return;
    let pendientes = contar(c.tipos, 'AND turno < ?', vuelta + 1);
    let sinVer = suma(pendientes);
    const deben = (hueco) => favoritasConExtra(c.tipos, vuelta, total, sinVer, hueco);
    if (!sinVer && !deben(Math.min(1, huecoPara(total))).length) {
      if (!c.repetir) return;
      if (!esperaCopia(c.tipos, vuelta)) { // si no, se adelantan de la siguiente hasta que llegue
        almacen.avanzarVuelta();
        vuelta = almacen.vuelta();
        pendientes = contar(c.tipos, 'AND turno < ?', vuelta + 1);
        sinVer = suma(pendientes);
      }
    }
    // Lo que ya está en cola se descuenta buscándolo por id, sin recorrer el índice.
    for (const f of q('SELECT tipo FROM archivos WHERE id IN (SELECT value FROM json_each(?)) AND listo = 1 AND turno < ?').all(json(c.excluidos), vuelta + 1)) {
      if (pendientes[f.tipo] > 0) pendientes[f.tipo]--;
    }

    let extras = [], alCierre = null;
    while (c.elegidos.length < c.n) {
      const quedan = suma(pendientes);
      // Sin nada más que elegir, las extras ya no guardan distancia: irán detrás de lo que está en cola.
      if (alCierre !== !quedan) {
        alCierre = !quedan;
        const hueco = !alCierre ? huecoPara(total) : c.excluidos.size ? 0 : Math.min(1, huecoPara(total));
        extras = deben(hueco).filter((f) => !c.excluidos.has(f.id));
      }
      if (extras.length && azar() * (quedan + extras.length) < extras.length) {
        const [f] = extras.splice(Math.floor(azar() * extras.length), 1);
        agregar(c, f, { extra: true });
        continue;
      }
      if (quedan) {
        const fuera = json(c.excluidos);
        // Una de cada tres: las recién llegadas y, si no hay, las que nunca se han visto.
        let lista = [];
        if (cuenta++ % 3 === 0) { lista = llegadas(c); if (!lista.length) lista = candidatas(pendientes, vuelta, vuelta + 1, fuera, true); }
        if (!lista.length) lista = candidatas(pendientes, vuelta, vuelta + 1, fuera);
        if (lista.length) {
          const f = distinta(lista, c.anteriores);
          pendientes[f.tipo]--;
          agregar(c, f);
          continue;
        }
        for (const t of c.tipos) pendientes[t] = 0;
        continue;
      }
      if (!c.repetir) return;
      // Ya están todas pedidas: se adelantan de la vuelta siguiente, sin repetir la que se acaba de ver.
      const siguientes = contar(c.tipos, 'AND turno >= ?', vuelta + 1);
      if (!suma(siguientes)) return;
      let lista = candidatas(siguientes, vuelta + 1, vuelta + 2, json([...c.excluidos, ...ultimasVistas(huecoPara(total))]));
      if (!lista.length) lista = candidatas(siguientes, vuelta + 1, vuelta + 2, json(c.excluidos));
      if (!lista.length) return;
      agregar(c, distinta(lista, c.anteriores), { vueltaSiguiente: true });
    }
  }

  function nuevas(c) {
    const vuelta = almacen.vuelta();
    let pesos;
    while (c.elegidos.length < c.n) {
      const fuera = json(c.excluidos);
      let lista = cuenta++ % 3 === 0 ? llegadas(c) : [];
      if (lista.length) { /* primero las recién llegadas */ } else if (azar() < 0.6) {
        const recientes = c.tipos.flatMap((t) => q(`SELECT * FROM archivos INDEXED BY i_nueva_fecha
          WHERE listo = 1 AND tipo = ? AND nueva = 1 AND ${NO_EN} ORDER BY tomada DESC LIMIT 40`).all(t, fuera));
        for (let i = 0; i < CANDIDATAS && recientes.length; i++) lista.push(recientes.splice(Math.floor(azar() * recientes.length), 1)[0]);
      } else {
        pesos ??= Object.fromEntries(c.tipos.map((t) => [t,
          q('SELECT COUNT(*) AS n FROM archivos INDEXED BY i_nueva_turno WHERE listo = 1 AND tipo = ? AND nueva = 1').get(t).n]));
        lista = candidatas(pesos, vuelta, vuelta + 1, fuera, true);
      }
      if (!lista.length) break;
      agregar(c, distinta(lista, c.anteriores));
    }
    if (c.elegidos.length < c.n) aleatorio(c);
  }

  const porFecha = (a, b) => (a.tomada < b.tomada ? -1 : a.tomada > b.tomada ? 1 : a.nombre < b.nombre ? -1 : a.nombre > b.nombre ? 1 : a.id - b.id);
  const delPase = (c, paso, cuantas) => c.tipos.flatMap((t) => q(`SELECT * FROM archivos INDEXED BY i_paso
      WHERE listo = 1 AND tipo = ? AND paso = ? AND ${NO_EN} ORDER BY tomada, nombre, id LIMIT ?`).all(t, paso, json(c.excluidos), cuantas))
    .sort(porFecha).slice(0, cuantas);
  const quedanEnPase = (tipos, paso) => tipos.some((t) => q('SELECT 1 FROM archivos INDEXED BY i_paso WHERE listo = 1 AND tipo = ? AND paso = ? LIMIT 1').get(t, paso));

  function continuo(c) {
    if (!quedanEnPase(c.tipos, almacen.pase())) {
      if (!c.repetir || !suma(contar(c.tipos))) return;
      almacen.avanzarPase();
    }
    const pase = almacen.pase();
    for (const f of delPase(c, pase, c.n)) agregar(c, f);
    if (c.repetir && c.elegidos.length < c.n) {
      for (const f of delPase(c, pase + 1, c.n - c.elegidos.length)) agregar(c, f, { paseSiguiente: true });
    }
  }

  /** «Un día como hoy» de otros años: el mismo día, ±3 o ±7, lo primero que junte suficientes. */
  function filtroRecuerdos(tipos) {
    const hoy = ahora();
    const mes = hoy.getMonth(), dia = hoy.getDate();
    const haceUnMes = new Date(hoy.getTime() - 30 * 864e5);
    const tope = [`${hoy.getFullYear()}-01-01`, fechaLocal(haceUnMes)].sort()[0];
    let filtro = null;
    for (const margen of [0, 3, 7]) {
      // Año 2000 de referencia: es bisiesto, así el 29 de febrero entra en la ventana.
      const dias = [];
      for (let k = -margen; k <= margen; k++) dias.push(diaLocal(new Date(2000, mes, dia + k, 12)).slice(5));
      if (margen === 0 && mes === 1 && dia === 28 && new Date(hoy.getFullYear(), 1, 29).getMonth() !== 1) dias.push('02-29');
      const datos = [JSON.stringify(dias), tope];
      const hay = tipos.reduce((s, t) => s + q(`SELECT COUNT(*) AS n FROM archivos INDEXED BY i_mmdd
        WHERE listo = 1 AND tipo = ? AND mmdd IN (SELECT value FROM json_each(?)) AND fechada = 1 AND tomada < ?`).get(t, ...datos).n, 0);
      if (hay) filtro = datos;
      if (hay >= MINIMO_RECUERDOS) break;
    }
    return filtro;
  }

  function recuerdos(c) {
    const filtro = filtroRecuerdos(c.tipos);
    if (filtro) {
      const vuelta = almacen.vuelta();
      const azarPropio = 'turno - CAST(turno AS INTEGER)';
      const lista = c.tipos.flatMap((t) => q(`SELECT * FROM archivos INDEXED BY i_mmdd
          WHERE listo = 1 AND tipo = ? AND mmdd IN (SELECT value FROM json_each(?)) AND fechada = 1 AND tomada < ?
          AND turno < ? AND ${NO_EN} ORDER BY vistas, ${azarPropio} LIMIT ?`)
        .all(t, ...filtro, c.repetir ? 1e15 : vuelta + 1, json(c.excluidos), c.n + CANDIDATAS))
        .sort((a, b) => a.vistas - b.vistas || (a.turno % 1) - (b.turno % 1));
      while (c.elegidos.length < c.n && lista.length) {
        // Primero las menos vistas: la variedad se busca solo entre iguales.
        const f = distinta(lista.filter((x) => x.vistas === lista[0].vistas).slice(0, CANDIDATAS), c.anteriores);
        lista.splice(lista.indexOf(f), 1);
        agregar(c, f);
      }
    }
    if (c.elegidos.length < c.n) aleatorio(c);
  }

  const MODOS = { aleatorio, nuevas, continuo, recuerdos };

  return {
    siguientes(n, { orden = 'aleatorio', tipos, repetir = true, evitar = [] } = {}) {
      const lista = [tipos?.fotos !== false && 'foto', tipos?.videos !== false && 'video'].filter(Boolean);
      if (!(n >= 1) || !lista.length) return [];
      const modo = MODOS[orden] ? orden : 'aleatorio';
      ultimosTipos = lista;
      const c = { n: Math.floor(n), tipos: lista, repetir, orden: modo, elegidos: [], excluidos: new Set(evitar), anteriores: contextoInicial(evitar) };
      tx(() => MODOS[modo](c));
      return c.elegidos;
    },

    /** Anota que se vio. Devuelve false si el archivo no existe. */
    registrar({ id, sesion, duracionMs, completa, plantilla }) {
      const fila = q('SELECT id FROM archivos WHERE id = ?').get(id);
      if (!fila) return false;
      const marca = ofrecidos.get(id);
      ofrecidos.delete(id);
      tx(() => {
        // Se vio una adelantada y ya no quedaba nada pendiente: empieza la vuelta (o el pase) siguiente.
        if (marca?.vueltaSiguiente && !suma(contar(ultimosTipos, 'AND turno < ?', almacen.vuelta() + 1))
          && !esperaCopia(ultimosTipos, almacen.vuelta())) almacen.avanzarVuelta();
        if (marca?.paseSiguiente && !quedanEnPase(ultimosTipos, almacen.pase())) almacen.avanzarPase();
        const vuelta = almacen.vuelta(), pase = almacen.pase(), cuando = ahora();
        q('INSERT INTO historial (archivo, sesion, en, dia, duracion, completa, plantilla) VALUES (?, ?, ?, ?, ?, ?, ?)')
          .run(id, sesion ?? null, cuando.toISOString(), diaLocal(cuando), Math.round(duracionMs) || 0, completa ? 1 : 0, plantilla ?? null);
        q(`UPDATE archivos SET vistas = vistas + 1, ultima_vista = ?, turno = ?, intentos = CASE WHEN apartado IS NULL THEN 0 ELSE intentos END,
           espera = NULL, extra = COALESCE(?, extra), paso = COALESCE(?, paso) WHERE id = ?`)
          .run(cuando.toISOString(), vuelta + 1 + azar(), marca?.extra ? vuelta : null, marca?.orden === 'continuo' ? pase + 1 : null, id);
      });
      return true;
    },

    reiniciar() {
      tx(() => { almacen.avanzarVuelta(); almacen.avanzarPase(); });
      ofrecidos.clear();
    },

    borrarHistorial() {
      tx(() => {
        q('DELETE FROM historial').run();
        almacen.escribir('vuelta', 1);
        almacen.escribir('pase', 1);
        // La fracción de «turno» ya es azar: basta con devolver la parte entera a 1.
        q('UPDATE archivos SET vistas = 0, ultima_vista = NULL, extra = 0, paso = 1, turno = 1 + (turno - CAST(turno AS INTEGER))').run();
      });
      ofrecidos.clear();
      cuenta = 0;
    },
  };
}
