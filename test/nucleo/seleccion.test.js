import assert from 'node:assert/strict';
import { test } from 'node:test';
import { banco, disponibles, mostrar, PEDIDO, ver } from './apoyo.js';

const ids = (lista) => lista.map((e) => e.id);
const distintos = (lista) => new Set(ids(lista)).size;
const vuelta = (n) => n.estadisticas({}).vuelta;
const nombre = (anio, mes, dia, i = 0) => `IMG_${anio}${String(mes).padStart(2, '0')}${String(dia).padStart(2, '0')}_1000${String(i).padStart(2, '0')}.jpg`;

test('vuelta justa: 500 archivos salen una vez cada uno, aun cerrando a la mitad', async (t) => {
  const b = banco(t);
  for (let i = 0; i < 500; i++) b.crear(`c${i % 7}/f${i}.jpg`);
  let n = await b.listo();
  const antes = mostrar(n, 250);
  assert.deepEqual([vuelta(n).numero, vuelta(n).mostradas, vuelta(n).pendientes], [1, 250, 250]);
  n.siguientes(5, PEDIDO); // pedido y no visto: no cuenta
  n.cerrar();
  n = await b.abrir();
  const despues = mostrar(n, 250);
  assert.equal(distintos([...antes, ...despues]), 500);
  assert.equal(vuelta(n).pendientes, 0);
  const segunda = mostrar(n, 500);
  assert.equal(distintos(segunda), 500);
  assert.equal(vuelta(n).numero, 2);
  assert.ok(!ids(segunda.slice(0, 8)).includes(despues.at(-1).id), 'no repite la última al empezar otra vuelta');
});

test('lo agregado después de 3 vueltas entra una sola vez, sin ponerse al día', async (t) => {
  const b = banco(t);
  for (let i = 0; i < 40; i++) b.crear(`f${i}.jpg`);
  const n = await b.listo();
  mostrar(n, 120 + 10);
  for (let i = 0; i < 10; i++) b.crear(`nueva${i}.jpg`);
  await n.escanear(b.carpetas, {});
  assert.equal(vuelta(n).numero, 4);
  assert.equal(vuelta(n).pendientes, 40);
  const resto = mostrar(n, 40);
  assert.equal(distintos(resto), 40);
  assert.equal(resto.filter((e) => e.nombre.startsWith('nueva')).length, 10);
  assert.equal(vuelta(n).pendientes, 0);
});

test('lo pedido y no visto sigue disponible; «evitar» se respeta; con 1 y 2 archivos funciona', async (t) => {
  const b = banco(t);
  b.crear('a.jpg');
  const n = await b.listo();
  const [a] = n.siguientes(5, PEDIDO);
  assert.equal(a.nombre, 'a.jpg');
  assert.equal(n.siguientes(5, PEDIDO).length, 1);
  assert.deepEqual(n.siguientes(5, { ...PEDIDO, evitar: [a.id] }), []);
  assert.equal(mostrar(n, 6).length, 6);
  b.crear('b.jpg');
  await n.escanear(b.carpetas, {});
  const vistos = mostrar(n, 20);
  assert.equal(vistos.length, 20);
  for (const e of vistos) assert.ok(e);
  assert.ok(vistos.every((e, i) => i === 0 || e.id !== vistos[i - 1].id), 'con dos, alternan');
});

test('repetir: false termina en []', async (t) => {
  const b = banco(t);
  for (let i = 0; i < 9; i++) b.crear(`f${i}.jpg`);
  for (const orden of ['aleatorio', 'nuevas', 'continuo']) {
    const n = await b.listo();
    n.borrarHistorial();
    const vistos = mostrar(n, 100, { orden, repetir: false });
    assert.equal(vistos.length, 9, orden);
    assert.equal(distintos(vistos), 9, orden);
    assert.deepEqual(n.siguientes(3, { ...PEDIDO, orden, repetir: false }), [], orden);
    n.cerrar();
  }
});

test('dentro de la vuelta, una de cada tres prefiere las nunca vistas', async (t) => {
  const b = banco(t);
  for (let i = 0; i < 90; i++) b.crear(`vieja${i}.jpg`);
  const n = await b.listo();
  mostrar(n, 90);
  for (let i = 0; i < 30; i++) b.crear(`nueva${i}.jpg`);
  await n.escanear(b.carpetas, {});
  n.reiniciarVuelta();
  const primeras = mostrar(n, 60).filter((e) => e.nombre.startsWith('nueva')).length;
  assert.ok(primeras >= 22, `salieron ${primeras} de 30 nunca vistas en las primeras 60 de 120`);
});

test('separa las de la misma carpeta y mismo día', async (t) => {
  const b = banco(t);
  for (let c = 0; c < 6; c++) for (let i = 0; i < 40; i++) b.crear(`c${c}/${nombre(2020, c + 1, 5, i)}`);
  const n = await b.listo();
  const vistos = mostrar(n, 150);
  const seguidas = vistos.filter((e, i) => i && e.carpeta === vistos[i - 1].carpeta).length;
  assert.ok(seguidas <= 6, `${seguidas} seguidas de la misma carpeta (al azar serían unas 25)`);
});

test('favoritas: una vez extra por vuelta y nunca antes de la mitad', async (t) => {
  const b = banco(t);
  for (let i = 0; i < 100; i++) b.crear(`f${i}.jpg`);
  const n = await b.listo();
  const favoritas = disponibles(n).slice(0, 8).map((e) => n.marcar(e.id, { favorita: true }));
  assert.ok(favoritas.every((f) => f.favorita));
  const cola = [];
  const porVuelta = new Map();
  for (let i = 0; i < 345; i++) {
    const [e] = mostrar(n, 1, {}, cola);
    const v = vuelta(n).numero; // la vuelta en la que contó esta vista
    porVuelta.set(v, [...(porVuelta.get(v) ?? []), e.id]);
  }
  for (let v = 1; v <= 3; v++) {
    const vistos = porVuelta.get(v);
    const veces = new Map();
    for (const id of vistos) veces.set(id, (veces.get(id) ?? 0) + 1);
    assert.equal(veces.size, 100, `vuelta ${v}`);
    const dobles = [...veces].filter(([, c]) => c > 1);
    assert.ok(dobles.every(([id, c]) => c === 2 && favoritas.some((f) => f.id === id)), `vuelta ${v}`);
    assert.ok(dobles.length >= 7, `vuelta ${v}: ${dobles.length} favoritas repetidas`);
    for (const [id] of dobles) {
      const segunda = vistos.lastIndexOf(id);
      assert.ok(segunda >= 50, `la extra salió en la posición ${segunda}`);
    }
  }
});

test('nuevas: solo nunca vistas, primero con preferencia por las recientes; luego sigue al azar', async (t) => {
  const b = banco(t);
  for (let i = 0; i < 200; i++) b.crear(nombre(2000 + Math.floor(i / 20), 1 + (i % 12), 1 + (i % 28), i % 60));
  const n = await b.listo();
  const antiguas = mostrar(n, 30);
  const vistos = mostrar(n, 170, { orden: 'nuevas' });
  assert.equal(distintos([...antiguas, ...vistos]), 200);
  const anio = (lista) => lista.reduce((s, e) => s + Number(e.tomada.slice(0, 4)), 0) / lista.length;
  assert.ok(anio(vistos.slice(0, 40)) - anio(vistos.slice(-40)) > 2, 'las primeras son más recientes');
  assert.equal(mostrar(n, 10, { orden: 'nuevas' }).length, 10);
});

test('continuo: por fecha, retoma tras cerrar y vuelve al inicio', async (t) => {
  const b = banco(t);
  for (const i of [5, 1, 9, 3, 7, 0, 8, 2, 6, 4]) b.crear(nombre(2010 + i, 1, 1));
  b.crear('clip_20150601.mp4');
  let n = await b.listo();
  const primero = mostrar(n, 4, { orden: 'continuo' });
  n.cerrar();
  n = await b.abrir();
  const resto = mostrar(n, 7 + 3, { orden: 'continuo' });
  const fechas = [...primero, ...resto].map((e) => e.tomada);
  assert.deepEqual(fechas.slice(0, 11), [...fechas.slice(0, 11)].sort());
  assert.equal(new Set(fechas.slice(0, 11)).size, 11);
  assert.deepEqual(fechas.slice(11), fechas.slice(0, 3));
});

test('tipos, ocultas y reinicios', async (t) => {
  const b = banco(t);
  for (let i = 0; i < 5; i++) { b.crear(`f${i}.jpg`); b.crear(`v${i}.mp4`); }
  const n = await b.listo();
  assert.ok(disponibles(n, { tipos: { fotos: false, videos: true } }).every((e) => e.tipo === 'video'));
  assert.ok(mostrar(n, 12, { tipos: { fotos: true, videos: false } }).every((e) => e.tipo === 'foto'));
  const [e] = disponibles(n);
  n.marcar(e.id, { oculta: true });
  assert.ok(!ids(disponibles(n)).includes(e.id));
  assert.deepEqual(ids(n.ocultas(10)), [e.id]);
  let s = n.estadisticas({});
  assert.deepEqual([s.total, s.fotos, s.videos, s.ocultas], [10, 5, 5, 1]);
  n.reiniciarVuelta();
  s = n.estadisticas({});
  assert.equal(s.vuelta.pendientes, 9);
  assert.ok(s.vistas > 0);
  n.marcar(disponibles(n)[0].id, { favorita: true });
  n.borrarHistorial();
  s = n.estadisticas({});
  assert.deepEqual([s.vistas, s.nuncaVistas, s.vuelta.numero, s.vuelta.pendientes, s.favoritas, s.ocultas], [0, 10, 1, 9, 1, 1]);
  assert.deepEqual(n.recientes(10), []);
  assert.equal(n.marcar(99999, { favorita: true }), null);
  assert.equal(n.registrarVista({ id: 99999 }), null);
});

test('recuerdos: el mismo día de otros años, ampliando a ±3 y ±7 si hay menos de 12', async (t) => {
  const b = banco(t, { hoy: new Date(2026, 7, 10, 9) });
  for (let i = 0; i < 14; i++) b.crear(nombre(2015 + (i % 5), 8, 10, i));
  for (let i = 0; i < 14; i++) b.crear(nombre(2018, 8, 13, i));
  for (let i = 0; i < 14; i++) b.crear(nombre(2018, 8, 17, i));
  for (let i = 0; i < 40; i++) b.crear(nombre(2018, 3, 3, i));
  b.crear(nombre(2026, 8, 10, 1)); // de este año: no es un recuerdo
  const n = await b.listo();
  const dias = () => new Set(n.siguientes(10, { ...PEDIDO, orden: 'recuerdos' }).map((e) => e.tomada.slice(0, 10).replace(/^201\d-/, '')));
  assert.deepEqual([...dias()], ['08-10']);
  const vistos = mostrar(n, 14, { orden: 'recuerdos' });
  assert.equal(distintos(vistos), 14, 'los recuerdos rotan');
  b.reloj.ahora = new Date(2026, 7, 14, 9); // nada el 14: ±3 junta los del 13 y 17
  assert.ok([...dias()].every((d) => d === '08-13' || d === '08-17'));
  b.reloj.ahora = new Date(2026, 7, 22, 9); // ±3 vacío, ±7 llega al 17
  assert.deepEqual([...dias()], ['08-17']);
  b.reloj.ahora = new Date(2026, 5, 1, 9); // nada cerca: como aleatorio
  assert.equal(n.siguientes(10, { ...PEDIDO, orden: 'recuerdos' }).length, 10);
});

test('recuerdos: medianoche, fin de año y 29 de febrero', async (t) => {
  const b = banco(t, { hoy: new Date(2026, 11, 31, 23, 59, 50) });
  for (let i = 0; i < 12; i++) { b.crear(nombre(2019, 12, 31, i)); b.crear(nombre(2019, 1, 1, i)); b.crear(nombre(2024, 2, 29, i)); b.crear(nombre(2019, 3, 1, i)); }
  const n = await b.listo();
  const dias = () => [...new Set(n.siguientes(8, { ...PEDIDO, orden: 'recuerdos' }).map((e) => e.tomada.slice(5, 10)))].sort();
  assert.deepEqual(dias(), ['12-31']);
  ver(n, disponibles(n)[0]);
  b.reloj.ahora = new Date(2027, 0, 1, 0, 0, 10);
  assert.deepEqual(dias(), ['01-01']);
  ver(n, disponibles(n)[0]);
  assert.deepEqual(n.estadisticas({}).porDia.slice(-2), [{ dia: '2026-12-31', vistas: 1 }, { dia: '2027-01-01', vistas: 1 }]);
  b.reloj.ahora = new Date(2028, 1, 29, 9);
  assert.deepEqual(dias(), ['02-29']);
  b.reloj.ahora = new Date(2027, 1, 28, 9); // año sin 29: el 28 también lo recuerda
  assert.deepEqual(dias(), ['02-29']);
  b.reloj.ahora = new Date(2028, 1, 28, 9); // año bisiesto: el 28 no adelanta el 29, así que amplía a ±3
  assert.ok(dias().includes('03-01'));
});

test('estadísticas: 30 días y recientes', async (t) => {
  const b = banco(t);
  for (let i = 0; i < 4; i++) b.crear(`f${i}.jpg`);
  const n = await b.listo();
  const vistos = mostrar(n, 3);
  const s = n.estadisticas({ tipos: { fotos: true, videos: true } });
  assert.equal(s.porDia.length, 30);
  assert.deepEqual(s.porDia.at(-1), { dia: '2026-12-28', vistas: 3 });
  assert.equal(s.porDia[0].dia, '2026-11-29');
  assert.deepEqual([s.total, s.vistas, s.nuncaVistas], [4, 3, 1]);
  const r = n.recientes(2);
  assert.deepEqual(ids(r), ids([vistos[2], vistos[1]]));
  assert.equal(r[0].vistaEn, b.reloj.ahora.toISOString());
  assert.equal(r[0].ultimaVista, b.reloj.ahora.toISOString());
});
