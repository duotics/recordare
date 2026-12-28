// Banco de pruebas de la interfaz: servidor local + Chromium sin ventana.
// Uso en un guion:
//   import { abrirBanco } from '../apoyo/banco.mjs';
//   const b = await abrirBanco({ muestras, ancho: 1920, alto: 1080 });
//   await b.pagina.goto(b.url('/test/apoyo/banco.html'));  …  await b.cerrar();
// Si falta libnspr4/libnss3 en el sistema, se buscan en ~/.cache/recordare-nss (paquetes libnspr4 y libnss3 extraídos con dpkg -x).
// Este Chromium no trae H.264: para videos usa los .webm de las muestras.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
import { fileURLToPath } from 'node:url'; import { chromium } from 'playwright-core';
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png', '.heic': 'image/heic', '.mp4': 'video/mp4', '.mov': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg' };
export const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: data: medio:; media-src 'self' medio:; connect-src 'self' medio:; font-src 'self'";
const andar = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? andar(path.join(d, e.name)) : [path.join(d, e.name)]));
function navegador() {
  const base = path.join(os.homedir(), '.cache/ms-playwright');
  const dir = fs.readdirSync(base).filter((d) => d.startsWith('chromium_headless_shell')).sort().at(-1);
  return andar(path.join(base, dir)).find((f) => ['headless_shell', 'chrome-headless-shell'].includes(path.basename(f)));
}
export async function abrirBanco({ muestras, ancho = 1920, alto = 1080 } = {}) {
  const fotos = muestras ? andar(path.join(muestras, 'fotos')) : []; const musica = muestras ? andar(path.join(muestras, 'musica')) : [];
  const servidor = http.createServer((q, r) => {
    const u = new URL(q.url, 'http://x'); const p = decodeURIComponent(u.pathname);
    if (p === '/api/biblioteca') {
      r.setHeader('content-type', 'application/json');
      return r.end(JSON.stringify({
        elementos: fotos.map((f, i) => ({ id: i + 1, tipo: /\.(mp4|mov|webm)$/i.test(f) ? 'video' : 'foto', url: `/medio/archivo/${i + 1}`, nombre: path.basename(f), carpeta: path.basename(path.dirname(f)), tomada: '2024-08-10T15:22:00', ancho: null, alto: null, favorita: i % 9 === 0, vistas: i % 4, ultimaVista: null })),
        musica: musica.map((f, i) => ({ id: `m${i}`, nombre: path.basename(f), url: `/medio/musica/${i}` })) }));
    }
    const m = p.match(/^\/medio\/(archivo|musica)\/(\d+)$/);
    const ruta = m ? (m[1] === 'archivo' ? fotos[m[2] - 1] : musica[m[2]]) : path.join(RAIZ, path.normalize(p));
    if (!ruta || (!m && !ruta.startsWith(RAIZ)) || !fs.existsSync(ruta) || fs.statSync(ruta).isDirectory()) { r.statusCode = 404; return r.end(); }
    const total = fs.statSync(ruta).size; const h = { 'content-type': MIME[path.extname(ruta).toLowerCase()] ?? 'application/octet-stream', 'accept-ranges': 'bytes', 'content-security-policy': CSP };
    const g = /^bytes=(\d+)-(\d*)$/.exec(q.headers.range ?? '');
    if (g && +g[1] < total) { const a = +g[1], b = g[2] ? Math.min(+g[2], total - 1) : total - 1; r.writeHead(206, { ...h, 'content-range': `bytes ${a}-${b}/${total}`, 'content-length': b - a + 1 }); return fs.createReadStream(ruta, { start: a, end: b }).pipe(r); }
    r.writeHead(200, { ...h, 'content-length': total }); fs.createReadStream(ruta).pipe(r);
  });
  await new Promise((s) => servidor.listen(0, '127.0.0.1', s));
  const nav = await chromium.launch({ executablePath: navegador(), args: ['--autoplay-policy=no-user-gesture-required'],
    ignoreDefaultArgs: ['--disable-dev-shm-usage'], // con esa opción Chromium llena /tmp, que en WSL es memoria
    env: { ...process.env, LD_LIBRARY_PATH: [path.join(os.homedir(), '.cache/recordare-nss'), process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') } });
  const pagina = await nav.newPage({ viewport: { width: ancho, height: alto } }); const errores = [];
  pagina.on('pageerror', (e) => errores.push(String(e))); pagina.on('console', (c) => c.type() === 'error' && errores.push(c.text()));
  return { pagina, errores, url: (p) => `http://127.0.0.1:${servidor.address().port}${p}`, cerrar: async () => { await nav.close(); servidor.closeAllConnections(); servidor.close(); } };
}
