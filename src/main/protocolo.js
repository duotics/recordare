// app://recordare/…  sirve la interfaz.  medio://archivo/<id>, medio://miniatura/<id> y medio://musica/<id> sirven los del usuario.
// La interfaz solo conoce identificadores: nunca puede pedir una ruta del disco.
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';

export const ORIGEN = 'app://recordare';
export const ESQUEMAS = [
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
  { scheme: 'medio', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
];
const CSP = [
  "default-src 'none'", "script-src 'self'", "style-src 'self'", "img-src 'self' medio: blob: data:",
  "media-src 'self' medio:", "connect-src 'self' medio:", "font-src 'self'", "base-uri 'none'", "form-action 'none'", "frame-src 'none'",
].join('; ');
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const PERMITIDAS = ['src/renderer/', 'src/shared/'];
const vacia = (status, extra = {}) => new Response(null, { status, headers: extra });

export function atenderApp(raizApp) {
  return async (peticion) => {
    try {
      const { pathname } = new URL(peticion.url);
      const relativa = path.posix.normalize(decodeURIComponent(pathname)).replace(/^\/+/, '');
      if (relativa.includes('\\') || !PERMITIDAS.some((p) => relativa.startsWith(p))) return vacia(404);
      const cuerpo = await fs.promises.readFile(path.join(raizApp, relativa));
      return new Response(cuerpo, { headers: {
        'content-type': TIPOS[path.extname(relativa)] ?? 'application/octet-stream',
        'content-security-policy': CSP, 'x-content-type-options': 'nosniff', 'cache-control': 'no-cache' } });
    } catch { return vacia(404); }
  };
}

/** Interpreta «Range: bytes=…». undefined = sin rango; null = rango imposible. */
export function leerRango(cabecera, total) {
  if (!cabecera) return undefined;
  const m = /^bytes=(\d*)-(\d*)$/.exec(cabecera.trim());
  if (!m || (m[1] === '' && m[2] === '')) return undefined;
  if (m[1] === '') { const n = Number(m[2]); return n > 0 && total > 0 ? [Math.max(0, total - n), total - 1] : null; }
  const inicio = Number(m[1]); const fin = m[2] === '' ? total - 1 : Math.min(Number(m[2]), total - 1);
  return inicio < total && inicio <= fin ? [inicio, fin] : null;
}

/** miniaturaDe(ruta) -> Promise<Buffer JPEG>; la pone el proceso principal con la caché de miniaturas de Windows. */
export function atenderMedios(nucleo, { miniaturaDe } = {}) {
  return async (peticion) => {
    const comunes = { 'access-control-allow-origin': ORIGEN, 'accept-ranges': 'bytes', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' };
    try {
      const url = new URL(peticion.url); const id = decodeURIComponent(url.pathname.slice(1));
      if (url.hostname === 'miniatura') {
        const ruta = miniaturaDe && nucleo.rutaDe(Number(id));
        const jpeg = ruta ? await miniaturaDe(ruta) : null;
        return jpeg?.length ? new Response(jpeg, { headers: { ...comunes, 'content-type': 'image/jpeg' } }) : vacia(404, comunes);
      }
      const archivo = url.hostname === 'archivo' ? nucleo.archivoServible(Number(id)) : url.hostname === 'musica' ? nucleo.archivoMusica(id) : null;
      if (!archivo) return vacia(404, comunes);
      const { size: total } = await fs.promises.stat(archivo.ruta);
      const cabeceras = { ...comunes, 'content-type': archivo.mime };
      const rango = leerRango(peticion.headers.get('range'), total);
      if (rango === null) return vacia(416, { ...cabeceras, 'content-range': `bytes */${total}` });
      const [inicio, fin] = rango ?? [0, total - 1];
      cabeceras['content-length'] = String(Math.max(0, fin - inicio + 1));
      if (rango) cabeceras['content-range'] = `bytes ${inicio}-${fin}/${total}`;
      if (total === 0) return new Response(null, { headers: cabeceras });
      const flujo = fs.createReadStream(archivo.ruta, { start: inicio, end: fin });
      peticion.signal?.addEventListener('abort', () => flujo.destroy(), { once: true });
      await new Promise((ok, mal) => { flujo.once('open', ok); flujo.once('error', mal); });
      flujo.on('error', () => {}); // el fallo ya llega a la interfaz como lectura cortada
      return new Response(Readable.toWeb(flujo), { status: rango ? 206 : 200, headers: cabeceras });
    } catch { return vacia(404, comunes); }
  };
}
