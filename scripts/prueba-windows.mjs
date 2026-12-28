// Prueba de punta a punta en Windows con la app real (o el .exe instalado). La ventana queda fuera de la pantalla.
// Lo llama: npm run win:captura -- --muestras=<carpeta en WSL> [--exe=<ruta de Recordare.exe>] [--solo=videos,heic]
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import { chromium } from 'playwright-core';
const arg = (n) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const AQUI = path.resolve(import.meta.dirname, '..'); const MUESTRAS = path.join(AQUI, 'datos-muestras'); const SALIDA = path.join(AQUI, 'capturas');
const EXE = arg('exe') ?? path.join(AQUI, 'node_modules/electron/dist/electron.exe'); const espera = (ms) => new Promise((r) => setTimeout(r, ms));
fs.rmSync(SALIDA, { recursive: true, force: true }); fs.mkdirSync(SALIDA, { recursive: true });
const fallos = []; const ver = (nombre, ok, dato = '') => { console.log(`${ok ? 'ok   ' : 'FALLA'} ${nombre}${dato !== '' ? ` — ${typeof dato === 'string' ? dato : JSON.stringify(dato)}` : ''}`); if (!ok) fallos.push(nombre); };
let puerto = 9410 + Math.floor(Math.random() * 400);
async function abrir(nombre, ajustes, { limpiar = true } = {}) {
  const datos = path.join(AQUI, `datos-${nombre}`); if (limpiar) fs.rmSync(datos, { recursive: true, force: true }); fs.mkdirSync(datos, { recursive: true });
  if (ajustes) fs.writeFileSync(path.join(datos, 'ajustes.json'), JSON.stringify(ajustes));
  const p = ++puerto; const t0 = Date.now();
  const proc = spawn(EXE, [...(arg('exe') ? [] : [AQUI]), `--remote-debugging-port=${p}`], { env: { ...process.env, RECORDARE_OCULTA: '1', RECORDARE_DATOS: datos }, stdio: 'ignore' });
  let nav; for (let i = 0; i < 80 && !nav; i++) { try { nav = await chromium.connectOverCDP(`http://127.0.0.1:${p}`); } catch { await espera(250); } }
  if (!nav) { proc.kill(); throw new Error(`${nombre}: no abrió`); }
  let pag; for (let i = 0; i < 40 && !pag; i++) { pag = nav.contexts()[0]?.pages().find((x) => x.url().startsWith('app://')); if (!pag) await espera(150); }
  const errores = []; pag.on('pageerror', (e) => errores.push(String(e))); pag.on('console', (c) => c.type() === 'error' && errores.push(c.text()));
  return { pag, errores, datos, t0, foto: (n) => pag.screenshot({ path: path.join(SALIDA, `${n}.jpg`), type: 'jpeg', quality: 82 }),
    registro: () => { try { return fs.readFileSync(path.join(datos, 'registro.log'), 'utf8'); } catch { return ''; } },
    cerrar: async () => { const fin = new Promise((r) => proc.once('exit', r)); await pag.evaluate(() => window.recordare.ventana.cerrar()).catch(() => {}); if (await Promise.race([fin.then(() => false), espera(5000).then(() => true)])) { proc.kill(); return false; } return true; } };
}
const base = { configurado: true, carpetas: [{ ruta: path.join(MUESTRAS, 'fotos'), subcarpetas: true }], segundos: 3, plantilla: 'completa', transicion: 'fundido', video: { sonido: false, maximoSegundos: 3 }, musica: { activa: true, carpeta: path.join(MUESTRAS, 'musica') }, ventana: { alAbrir: 'ventana', pantallaEncendida: false } };

async function primeraVez() {
  const a = await abrir('primera', null); await a.pag.waitForSelector('#paneles button:visible', { timeout: 10_000 }); await espera(900); await a.foto('asistente');
  ver('primera vez: aparece el asistente', (await a.pag.locator('#paneles').innerText()).trim().length > 20);
  ver('primera vez: sin errores', a.errores.length === 0, a.errores.slice(0, 3)); ver('primera vez: cierra sola', await a.cerrar());
}
async function presentacion() {
  const a = await abrir('presentacion', base); await a.pag.waitForFunction(() => document.querySelector('#presentacion img, #presentacion video'), null, { timeout: 15_000 });
  ver('presentación: primera foto', true, `${Date.now() - a.t0} ms desde que se lanzó`); await espera(1500); await a.foto('presentacion-1');
  await espera(24_000); await a.foto('presentacion-2');
  const r = await a.pag.evaluate(async () => ({ e: await recordare.biblioteca.estadisticas(), p: (await recordare.biblioteca.problematicos(50)).map((x) => `${x.nombre}:${x.motivo}`), v: (await recordare.biblioteca.recientes(50)).map((x) => x.nombre), m: (await recordare.musica.lista()).length }));
  ver('presentación: cuenta la biblioteca', r.e.total + r.e.problematicos >= 35, { total: r.e.total, problematicos: r.e.problematicos });
  ver('presentación: registra vistas sin repetir', r.v.length >= 4 && new Set(r.v).size === r.v.length, r.v); ver('presentación: lee la música', r.m === 3, r.m);
  ver('presentación: cierra sola', await a.cerrar());
  const b = await abrir('presentacion', null, { limpiar: false }); await espera(5500);
  const s = await b.pag.evaluate(async () => (await recordare.biblioteca.recientes(50)).map((x) => x.nombre));
  ver('al reabrir recuerda y no repite', s.length >= r.v.length && new Set(s).size === s.length, `${r.v.length} → ${s.length}`);
  ver('presentación: registro sin fallos', a.registro() === '', a.registro().slice(0, 600)); await b.cerrar();
}
async function danados() {
  const a = await abrir('danados', { ...base, segundos: 3, carpetas: [{ ruta: path.join(MUESTRAS, 'fotos/Danados'), subcarpetas: true }, { ruta: path.join(MUESTRAS, 'fotos/Raros'), subcarpetas: true }] });
  await espera(30_000); await a.foto('danados');
  const r = await a.pag.evaluate(async () => ({ p: (await recordare.biblioteca.problematicos(50)).map((x) => `${x.nombre}:${x.motivo}`), v: (await recordare.biblioteca.recientes(50)).map((x) => x.nombre), visible: Boolean(document.querySelector('#presentacion img, #presentacion video')) }));
  ver('dañados: la presentación sigue', r.visible && r.v.length >= 4, r.v); ver('dañados: quedan anotados', r.p.length >= 7, r.p); ver('dañados: la foto cortada no se muestra', !r.v.includes('truncada.jpg'), r.v); ver('dañados: ninguno sano apartado', !r.p.some((x) => /pequena|panoramica|girada|ñandú/.test(x)), r.p);
  await a.cerrar();
}
async function heic() { // en el .exe instalado, el conversor corre desde dentro del paquete
  const a = await abrir('heic', { ...base, carpetas: [{ ruta: path.join(MUESTRAS, 'fotos/Raros'), subcarpetas: true }] });
  await espera(4000);
  const r = await a.pag.evaluate(async () => { const e = (await recordare.presentacion.siguientes(20, [])).find((x) => x.nombre === 'iphone.heic'); if (!e) return 'no se ofreció'; const p = await recordare.presentacion.preparar(e.id); if (!p) return 'no se preparó'; const i = new Image(); i.src = p.url; await i.decode(); return `${i.naturalWidth}x${i.naturalHeight}`; });
  ver('HEIC: se convierte y se ve', /^\d+x\d+$/.test(r), r); await a.cerrar();
}
async function videos() {
  const a = await abrir('videos', { ...base, tipos: { fotos: false, videos: true }, carpetas: [{ ruta: path.join(MUESTRAS, 'fotos/Videos'), subcarpetas: true }] });
  await a.pag.waitForFunction(() => { const v = document.querySelector('#presentacion video'); return v && v.currentTime > 0.5; }, null, { timeout: 20_000 }).then(() => ver('video: H.264/WebM avanza', true), () => ver('video: H.264/WebM avanza', false));
  await a.foto('video'); await espera(12_000); const n = await a.pag.evaluate(async () => (await recordare.biblioteca.recientes(20)).map((x) => x.nombre)); ver('video: pasa al siguiente', n.length >= 2, n); ver('video: ninguno apartado', (await a.pag.evaluate(async () => (await recordare.biblioteca.problematicos(9)).length)) === 0);
  await a.cerrar();
}
async function cierre() { // lo que está en pantalla al cerrar también cuenta como visto
  const a = await abrir('cierre', { ...base, segundos: 60, musica: { activa: false } }); await a.pag.waitForFunction(() => document.querySelector('#presentacion img, #presentacion video'), null, { timeout: 15_000 }); await espera(4000); await a.cerrar();
  const b = await abrir('cierre', null, { limpiar: false }); const v = await b.pag.evaluate(async () => (await recordare.biblioteca.recientes(10)).map((x) => x.nombre));
  ver('cierre: la foto en pantalla quedó anotada', v.length === 1, v); await b.cerrar();
}
async function unvideo() { // un solo video: al terminar vuelve a empezar
  const a = await abrir('unvideo', { ...base, musica: { activa: false }, video: { sonido: false, maximoSegundos: 0 }, carpetas: [{ ruta: path.join(MUESTRAS, 'unvideo'), subcarpetas: true }] });
  await a.pag.waitForFunction(() => document.querySelector('#presentacion video'), null, { timeout: 15_000 }); await espera(14_000);
  const t = []; for (let i = 0; i < 6; i++) { t.push(await a.pag.evaluate(() => { const x = [...document.querySelectorAll('#presentacion video')].at(-1); return x ? Math.round(x.currentTime * 10) / 10 : null; })); await espera(700); }
  ver('un video: sigue en marcha tras dos vueltas', new Set(t).size >= 4, t); ver('un video: registro sin fallos', a.registro() === '', a.registro().slice(0, 600)); await a.cerrar();
}
async function extremos() { // 1×1, CMYK, GIF animado y una foto de 400 megapíxeles
  const a = await abrir('extremos', { ...base, segundos: 3, orden: 'continuo', musica: { activa: false }, carpetas: [{ ruta: path.join(MUESTRAS, 'extremos'), subcarpetas: true }] });
  await a.pag.waitForFunction(() => document.querySelector('#presentacion img'), null, { timeout: 25_000 });
  for (let i = 0; i < 6; i++) { await espera(3500); await a.foto(`extremos-${i}`); }
  const r = await a.pag.evaluate(async () => ({ v: (await recordare.biblioteca.recientes(20)).map((x) => x.nombre), p: (await recordare.biblioteca.problematicos(9)).map((x) => `${x.nombre}:${x.motivo}`) }));
  ver('extremos: las cuatro se muestran', new Set(r.v).size === 4, r.v); ver('extremos: ninguna apartada', r.p.length === 0, r.p); ver('extremos: registro sin fallos', a.registro() === '', a.registro().slice(0, 600)); await a.cerrar();
}
async function arranque() { // solo con --solo=arranque: medir con otras copias abiertas no sirve
  const t = []; for (let i = 0; i < 3; i++) { const a = await abrir('arranque', i ? null : base, { limpiar: !i }); await a.pag.waitForFunction(() => document.querySelector('#presentacion img, #presentacion video'), null, { timeout: 15_000 }); t.push(Date.now() - a.t0); await espera(1200); await a.cerrar(); }
  ver('arranque: primera foto en menos de 5 s', t.at(-1) < 5000, t.map((x) => `${x} ms`));
}
const todos = { primeraVez, presentacion, danados, heic, videos, cierre, unvideo, extremos, arranque }; const solo = arg('solo')?.split(',') ?? Object.keys(todos).filter((n) => n !== 'arranque');
const casos = Object.fromEntries(solo.map((n) => [n, todos[n]]));
const r = await Promise.allSettled(Object.entries(casos).map(async ([n, f]) => { try { await f(); } catch (e) { ver(`${n}: terminó`, false, String(e).slice(0, 300)); } }));
console.log(fallos.length ? `\n${fallos.length} fallas` : '\nTodo bien'); process.exit(fallos.length ? 1 : 0);
