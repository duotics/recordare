// Deja un archivo listo para mostrarse, o explica por qué no se puede (ver «Continuidad» en los contratos).

export class Fallo extends Error {
  constructor(motivo, detalle) {
    super(detalle);
    this.motivo = motivo;
    this.detalle = detalle;
  }
}

function conLimite(promesa, ms) {
  let reloj;
  const limite = new Promise((_, mal) => { reloj = setTimeout(() => mal(new Fallo('tiempo', 'No terminó de cargar a tiempo')), ms); });
  return Promise.race([promesa, limite]).finally(() => clearTimeout(reloj));
}

/** Lee los primeros bytes: distingue «no se puede leer» de «se lee, pero está mal». */
async function sondear(url) {
  const control = new AbortController();
  const reloj = setTimeout(() => control.abort(), 8000);
  try {
    const r = await fetch(url, { headers: { Range: 'bytes=0-31' }, cache: 'no-store', signal: control.signal });
    if (r.status === 416) return { legible: true, cabeza: new Uint8Array() };
    if (!r.ok) return { legible: false, estado: r.status };
    const lector = r.body?.getReader();
    const { value } = lector ? await lector.read() : {};
    lector?.cancel().catch(() => {});
    return { legible: true, cabeza: (value ?? new Uint8Array()).subarray(0, 32) };
  } catch {
    return { legible: false };
  } finally {
    clearTimeout(reloj);
  }
}

const texto = (bytes, desde, hasta) => String.fromCharCode(...bytes.subarray(desde, hasta));

async function falloDeFoto({ url, ancho, alto }) {
  const s = await sondear(url);
  if (!s.legible) return new Fallo('sin-acceso', `No se pudo leer${s.estado ? ` (${s.estado})` : ''}`);
  const c = s.cabeza;
  if (!c.length) return new Fallo('danado', 'Archivo vacío');
  const heic = texto(c, 4, 8) === 'ftyp' && /^(heic|heix|hevc|mif1|msf1|avif)/.test(texto(c, 8, 12));
  const tiff = /^(II\*\0|MM\0\*)/.test(texto(c, 0, 4));
  if (heic || tiff) return new Fallo('formato', 'Formato de foto que este equipo no abre');
  // Chromium no abre fotos de cientos de megapíxeles (panorámicas, escaneos): están sanas.
  if (ancho * alto > 100e6) return new Fallo('formato', 'Foto demasiado grande para este equipo');
  return new Fallo('danado', 'No se pudo decodificar la imagen');
}

export async function falloDeVideo(video, url) {
  const codigo = video.error?.code;
  const mensaje = video.error?.message ?? '';
  if (codigo === 3) return new Fallo('danado', `No se pudo decodificar el video. ${mensaje}`.trim());
  const s = await sondear(url);
  if (!s.legible || codigo === 2 || codigo === 1) return new Fallo('sin-acceso', 'No se pudo leer el video');
  const c = s.cabeza;
  if (!c.length) return new Fallo('danado', 'Archivo vacío');
  // Contenedores sanos que Chromium no abre: AVI, WMV, FLV y MPEG
  const ajeno = /^(RIFF|FLV|0&\xb2u|\0\0\x01\xba)/.test(texto(c, 0, 4));
  if (!ajeno && /COULD_NOT_OPEN|COULD_NOT_PARSE|open context failed/i.test(mensaje)) return new Fallo('danado', 'El archivo de video está incompleto o no es un video');
  return new Fallo('formato', 'Formato o códec de video que este equipo no abre');
}

async function cargarFoto(elemento, tiempos) {
  const img = new Image();
  img.crossOrigin = 'anonymous'; // antes de src: se leen sus píxeles para el color
  img.decoding = 'async';
  img.alt = '';
  img.draggable = false;
  img.src = elemento.url;
  try {
    await conLimite(img.decode(), tiempos.fotoLimite);
    if (!img.naturalWidth) throw new Error('sin medidas');
  } catch (error) {
    img.removeAttribute('src');
    throw error instanceof Fallo ? error : await falloDeFoto(elemento);
  }
  return { elemento, tipo: 'foto', nodo: img, ancho: img.naturalWidth, alto: img.naturalHeight };
}

async function cargarVideo(elemento, tiempos) {
  const video = document.createElement('video');
  video.crossOrigin = 'anonymous';
  video.preload = 'auto';
  video.muted = true;
  video.playsInline = true;
  video.disableRemotePlayback = true;
  let soltar;
  const listo = new Promise((bien, mal) => {
    const datos = () => bien();
    const error = () => mal(new Error('video'));
    video.addEventListener('loadeddata', datos, { once: true });
    video.addEventListener('error', error, { once: true });
    soltar = () => { video.removeEventListener('loadeddata', datos); video.removeEventListener('error', error); };
  });
  video.src = elemento.url;
  const medio = { elemento, tipo: 'video', nodo: video, ancho: 0, alto: 0 };
  try {
    await conLimite(listo, tiempos.videoSinDatos);
    if (!video.videoWidth) throw new Fallo('formato', 'El video no tiene una imagen que este equipo pueda abrir');
  } catch (error) {
    const fallo = error instanceof Fallo ? error : await falloDeVideo(video, elemento.url);
    liberar(medio);
    throw fallo;
  } finally {
    soltar();
  }
  medio.ancho = video.videoWidth;
  medio.alto = video.videoHeight;
  return medio;
}

export const cargar = (elemento, tiempos) => (elemento.tipo === 'video' ? cargarVideo : cargarFoto)(elemento, tiempos);

/** Suelta la memoria de un medio que ya no se ve. */
export function liberar(medio) {
  if (!medio || medio.liberado) return;
  medio.liberado = true;
  const n = medio.nodo;
  if (medio.tipo === 'video') {
    n.pause();
    n.removeAttribute('src');
    n.load();
  } else n.removeAttribute('src');
  n.remove();
}
