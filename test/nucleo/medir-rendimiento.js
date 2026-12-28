// Medición manual con 100 000 archivos (no corre con npm test):  node test/nucleo/medir-rendimiento.js [carpeta]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { crearNucleo } from '../../src/main/nucleo/index.js';

const TOTAL = 100_000;
const dir = fs.mkdtempSync(path.join(process.argv[2] ?? os.tmpdir(), 'recordare-100k-'));
const fotos = path.join(dir, 'fotos');
const dos = (n) => String(n).padStart(2, '0');
for (let c = 0; c < 500; c++) {
  const carpeta = path.join(fotos, `c${c}`);
  fs.mkdirSync(carpeta, { recursive: true });
  for (let i = 0; i < TOTAL / 500; i++) {
    const n = c * 200 + i;
    fs.writeFileSync(path.join(carpeta, `IMG_${2010 + (c % 16)}${dos(1 + (n % 12))}${dos(1 + (n % 28))}_${n}.${n % 20 ? 'jpg' : 'mp4'}`), '');
  }
}

const rutaBd = path.join(dir, 'bitacora.db');
const nucleo = await crearNucleo({ rutaBd, carpetaCache: path.join(dir, 'cache') });
const carpetas = [{ ruta: fotos, subcarpetas: true }];
const tipos = { fotos: true, videos: true };
const ms = (t) => `${(performance.now() - t).toFixed(1)} ms`;

/** Escanea midiendo cuánto llega a estar bloqueado el hilo principal. */
async function escanear(titulo) {
  let antes = performance.now(), peor = 0;
  const latido = setInterval(() => { const t = performance.now(); peor = Math.max(peor, t - antes - 5); antes = t; }, 5);
  const t = performance.now();
  const r = await nucleo.escanear(carpetas, {});
  clearInterval(latido);
  console.log(`${titulo}: ${ms(t)}, peor bloqueo ${peor.toFixed(0)} ms`, `(total ${r.total}, nuevas ${r.nuevas}, quitadas ${r.quitadas})`);
}

function medir(titulo, veces, fn) {
  const tiempos = [];
  for (let i = 0; i < veces; i++) { const t = performance.now(); fn(i); tiempos.push(performance.now() - t); }
  tiempos.sort((a, b) => a - b);
  console.log(`${titulo.padEnd(44)} mediana ${tiempos[veces >> 1].toFixed(2).padStart(7)} ms · p95 ${tiempos[Math.floor(veces * 0.95)].toFixed(2).padStart(7)} ms · máx ${tiempos.at(-1).toFixed(2).padStart(7)} ms`);
}

function escenario(titulo) {
  for (const orden of ['aleatorio', 'nuevas', 'continuo', 'recuerdos']) {
    let cola = [];
    const pedir = () => cola.push(...nucleo.siguientes(5 - cola.length, { orden, tipos, repetir: true, evitar: cola.map((e) => e.id) }));
    medir(`${titulo} · ${orden} · siguientes`, 100, () => {
      pedir();
      const e = cola.shift();
      nucleo.registrarVista({ id: e.id, sesion: 'x', duracionMs: 1, completa: true, plantilla: 'cine' });
    });
    medir(`${titulo} · ${orden} · pedir 5 de golpe`, 50, () => nucleo.siguientes(5, { orden, tipos, repetir: true, evitar: cola.map((e) => e.id) }));
  }
  medir(`${titulo} · estadisticas`, 30, () => nucleo.estadisticas({ tipos }));
}

await escanear('primer escaneo');
await escanear('escaneo sin cambios');
escenario('nada visto');

const directo = new DatabaseSync(rutaBd);
directo.exec(`UPDATE archivos SET turno = turno + 1, vistas = 1, paso = 2 WHERE id % 10 <> 0;
  UPDATE archivos SET favorita = 1 WHERE id % 100 = 7;`);
escenario('90 % visto, 1000 favoritas');
directo.exec('UPDATE archivos SET turno = (SELECT CAST(valor AS INTEGER) FROM (SELECT 1 AS valor) ) + 1.5, extra = 1 WHERE turno < 2');
let t = performance.now();
nucleo.siguientes(5, { orden: 'aleatorio', tipos, repetir: true, evitar: [] });
console.log(`cambio de vuelta (una vez por vuelta): ${ms(t)}`);
directo.close();
t = performance.now(); nucleo.reiniciarVuelta(); console.log(`reiniciarVuelta (a mano): ${ms(t)}`);
t = performance.now(); nucleo.borrarHistorial(); console.log(`borrarHistorial (a mano): ${ms(t)}`);
await escanear('escaneo sin cambios, al final');
console.log(`base: ${(fs.statSync(rutaBd).size / 1e6).toFixed(0)} MB`);
nucleo.cerrar();
t = performance.now();
(await crearNucleo({ rutaBd, carpetaCache: path.join(dir, 'cache') })).cerrar();
console.log(`abrir la base: ${ms(t)}`);
fs.rmSync(dir, { recursive: true, force: true });
