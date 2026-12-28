// Lo que se habla con FFmpeg: dónde está, qué trae un archivo, qué le falta para que Chromium lo abra y cómo convertirlo.
// Siempre en proceso aparte, con prioridad baja y sin permiso para salir del disco.
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** El que viaja con la app; en Linux (desarrollo), el del sistema. null = no hay: todo sigue sin conversión. */
export function buscarFfmpeg({ plataforma = process.platform, recursos = process.resourcesPath, entorno = process.env } = {}) {
  const exe = plataforma === 'win32' ? '.exe' : '';
  const carpetas = plataforma === 'win32'
    ? [recursos && path.join(recursos, 'ffmpeg'), path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../recursos/ffmpeg')]
    : (entorno.PATH ?? '').split(path.delimiter);
  for (const carpeta of carpetas) {
    if (!carpeta) continue;
    const ffmpeg = path.join(carpeta, `ffmpeg${exe}`), ffprobe = path.join(carpeta, `ffprobe${exe}`);
    if (fs.existsSync(ffmpeg) && fs.existsSync(ffprobe)) return { ffmpeg, ffprobe };
  }
  return null;
}

// Un archivo disfrazado de video (una lista de reproducción, p. ej.) no puede hacer que FFmpeg abra la red ni otros archivos.
const FORMATOS = 'mov,matroska,webm,avi,asf,mpeg,mpegts,mpegvideo,flv,live_flv,ogg,dv,tiff_pipe';
const SEGURO = ['-protocol_whitelist', 'file', '-format_whitelist', FORMATOS];

const numero = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const razon = (v, d = 1) => { const [a, b] = String(v ?? '').split(/[:/]/).map(Number); return a > 0 && b > 0 ? a / b : d; };

/** Qué hay dentro del archivo; null si no se pudo saber, { agotado: true } si no respondió a tiempo. */
export function sondear({ ffprobe }, ruta, { limiteMs = 20_000, alIniciar } = {}) {
  return new Promise((resolver) => {
    const hijo = execFile(ffprobe, ['-v', 'error', ...SEGURO, '-of', 'json', '-show_format', '-show_streams', '-i', `file:${ruta}`],
      { timeout: limiteMs, killSignal: 'SIGKILL', windowsHide: true, maxBuffer: 8 * 1024 * 1024 }, (error, salida) => {
        if (error) return resolver(error.killed ? { agotado: true } : null);
        try { resolver(leerSondeo(JSON.parse(salida))); } catch { resolver(null); }
      });
    alIniciar?.(hijo);
  });
}

export function leerSondeo({ streams = [], format = {} }) {
  const v = streams.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic);
  const audio = streams.filter((s) => s.codec_type === 'audio').map((s) => ({ indice: s.index, codec: s.codec_name ?? '' }));
  const giro = v ? numero(v.side_data_list?.find((d) => d.rotation !== undefined)?.rotation ?? v.tags?.rotate) : 0;
  return {
    formato: format.format_name ?? '',
    duracion: numero(format.duration),
    etiquetas: format.tags ?? {},
    audio,
    video: v ? {
      indice: v.index, codec: v.codec_name ?? '', ancho: numero(v.width), alto: numero(v.height), sar: razon(v.sample_aspect_ratio),
      giro, campo: v.field_order ?? 'unknown', fps: razon(v.avg_frame_rate, 30),
      transferencia: v.color_transfer, primarias: v.color_primaries, matriz: v.color_space, rango: v.color_range,
    } : null,
  };
}

// Medido en Electron 45 (Windows). HEVC depende de la tarjeta: eso lo dice la interfaz al intentarlo.
const CONTENEDORES = /(^|,)(mov|matroska|ogg)(,|$)/;
const VIDEO_QUE_ABRE = ['h264', 'hevc', 'vp8', 'vp9', 'av1'];
const VIDEO_COPIABLE = ['h264', 'hevc', 'vp9', 'av1']; // los que caben en un MP4
const AUDIO_QUE_ABRE = /^(aac|mp3|opus|vorbis|flac|pcm_(u8|s16le|s16be|s24le|s32le|f32le|alaw|mulaw))$/;

/** null = Chromium lo abre tal cual; 'audio' = basta con rehacer el sonido; 'video' = hay que convertirlo entero. */
export function recetaDe({ formato, video, audio }) {
  if (!video) return null;
  const sonido = !audio.length || AUDIO_QUE_ABRE.test(audio[0].codec);
  if (CONTENEDORES.test(formato) && VIDEO_QUE_ABRE.includes(video.codec)) return sonido ? null : (VIDEO_COPIABLE.includes(video.codec) ? 'audio' : 'video');
  return 'video';
}

const par = (n) => Math.max(16, Math.round(n / 2) * 2);

/** Medidas de salida: derechas, con píxel cuadrado y como mucho 1920×1080 (o 1080×1920), sin ampliar. */
export function medidasSalida({ ancho, alto, sar, giro }) {
  let w = ancho * sar, h = alto;
  if (Math.abs(Math.round(giro / 90)) % 2 === 1) [w, h] = [h, w];
  const k = Math.min(1, 1920 / Math.max(w, h), 1080 / Math.min(w, h));
  return { ancho: par(w * k), alto: par(h * k) };
}

function filtros(video, { ancho, alto }) {
  const lista = [];
  if (video.campo !== 'progressive') lista.push('bwdif=mode=send_frame:deint=interlaced'); // solo toca los cuadros entrelazados
  if (video.transferencia === 'arib-std-b67' || video.transferencia === 'smpte2084') {
    // HDR a SDR sin que salga lavado ni apagado.
    const primarias = video.primarias ?? 'bt2020', matriz = video.matriz ?? 'bt2020nc', rango = video.rango === 'pc' ? 'full' : 'limited';
    const blanco = video.transferencia === 'arib-std-b67' ? 300 : 203; // HLG a 300 iguala el brillo con que lo pinta Chromium
    lista.push(`zscale=w=${ancho}:h=${alto}:tin=${video.transferencia}:pin=${primarias}:min=${matriz}:rin=${rango}:t=linear:npl=${blanco}`,
      'format=gbrpf32le', 'zscale=p=bt709', 'tonemap=tonemap=mobius:desat=0', 'zscale=t=bt709:m=bt709:r=limited',
      'setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709'); // sin esto la copia puede salir sin etiquetar
  } else lista.push(`scale=${ancho}:${alto}:out_range=tv`);
  lista.push('format=yuv420p', 'setsar=1');
  return lista.join(',');
}

/** El primero es el preferido; el siguiente, la reserva. libx264 solo existe en el FFmpeg del sistema (desarrollo). */
export const CODIFICADORES = ['h264_mf', 'libopenh264', 'libx264'];

export function codificadoresDe({ ffmpeg }) {
  return new Promise((resolver) => {
    execFile(ffmpeg, ['-hide_banner', '-encoders'], { timeout: 20_000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (error, salida) => {
      if (error) return resolver([]);
      resolver(CODIFICADORES.filter((c) => new RegExp(`\\s${c}\\s`).test(salida)));
    });
  });
}

export function argumentosVideo({ origen, destino, info, receta, codificador, maximo, topeBytes, hilos }) {
  const { video } = info;
  const audio = info.audio.find((a) => a.codec && a.codec !== 'unknown');
  const salida = medidasSalida(video);
  const fps = Math.min(video.fps || 30, 60);
  const bits = Math.round(Math.min(12e6, Math.max(1e6, salida.ancho * salida.alto * fps * 0.13)));
  return [
    '-nostdin', '-hide_banner', '-v', 'error', '-y', '-nostats', '-progress', 'pipe:1',
    '-filter_threads', `${hilos}`, '-threads', `${hilos}`, '-fflags', '+genpts', ...SEGURO, '-i', `file:${origen}`,
    '-map', `0:${video.indice}`, ...(audio ? ['-map', `0:${audio.indice}`] : []), '-sn', '-dn', '-map_metadata', '-1',
    ...(receta === 'audio'
      ? ['-c:v', 'copy', ...(video.codec === 'hevc' ? ['-tag:v', 'hvc1'] : [])]
      : ['-vf', filtros(video, salida), '-c:v', codificador, '-b:v', `${bits}`, '-fpsmax', '60', '-threads', `${hilos}`,
        ...(codificador === 'libopenh264' ? ['-slices', `${hilos}`] : [])]),
    ...(audio ? ['-c:a', 'aac', '-b:a', '160k', '-ac', '2'] : []),
    ...(maximo > 0 ? ['-t', `${maximo}`] : []),
    '-fs', `${topeBytes}`, '-movflags', '+faststart', '-f', 'mp4', `file:${destino}`,
  ];
}

const GIRAR = { 2: 'hflip', 3: 'hflip,vflip', 4: 'vflip', 5: 'transpose=0', 6: 'transpose=1', 7: 'transpose=3', 8: 'transpose=2' };

/** Una foto que Chromium no abre (TIFF) pasa a JPEG, ya derecha según su orientación EXIF. */
export function argumentosFoto({ origen, destino, orientacion, lado }) {
  const giro = GIRAR[orientacion];
  return [
    '-nostdin', '-hide_banner', '-v', 'error', '-y', '-nostats', '-progress', 'pipe:1',
    '-protocol_whitelist', 'file', '-f', 'tiff_pipe', '-noautorotate', '-i', `file:${origen}`, '-frames:v', '1',
    '-vf', `${giro ? `${giro},` : ''}scale=w='min(${lado},iw)':h='min(${lado},ih)':force_original_aspect_ratio=decrease:out_range=pc,format=yuvj420p`,
    '-q:v', '3', '-f', 'mjpeg', `file:${destino}`,
  ];
}

export const prueboDecodificar = (origen) => ['-nostdin', '-v', 'error', '-progress', 'pipe:1', ...SEGURO, '-i', `file:${origen}`, '-map', '0:V:0', '-frames:v', '1', '-f', 'null', '-'];

/** Ejecuta FFmpeg y lo vigila: si deja de avanzar, se mata. Nunca rechaza. */
export function correr({ ffmpeg }, args, { atascoMs = 120_000, alIniciar } = {}) {
  return new Promise((resolver) => {
    let hijo;
    try {
      hijo = spawn(ffmpeg, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    } catch (e) {
      return resolver({ codigo: -1, errores: e.message, cuadros: 0, atascado: false });
    }
    try { os.setPriority(hijo.pid, os.constants.priority.PRIORITY_LOW); } catch { /* sin permiso: sigue igual */ }
    let errores = '', cuadros = 0, marca = '', avance = Date.now(), atascado = false;
    const vigia = setInterval(() => {
      if (Date.now() - avance < atascoMs) return;
      atascado = true;
      hijo.kill('SIGKILL');
    }, Math.min(1000, atascoMs / 4));
    hijo.stdout.setEncoding('utf8').on('data', (t) => {
      const ultimo = (campo) => [...t.matchAll(new RegExp(`^${campo}=(.*)$`, 'gm'))].at(-1)?.[1];
      cuadros = Math.max(cuadros, numero(ultimo('frame')));
      const nueva = `${ultimo('frame')}|${ultimo('out_time_us')}|${ultimo('total_size')}`;
      if (nueva !== marca) { marca = nueva; avance = Date.now(); }
    });
    hijo.stderr.setEncoding('utf8').on('data', (t) => { errores = (errores + t).slice(-4000); });
    const fin = (codigo) => { clearInterval(vigia); resolver({ codigo, errores, cuadros, atascado }); };
    hijo.once('error', (e) => { errores += e.message; fin(-1); });
    hijo.once('close', (codigo) => fin(codigo ?? -1));
    alIniciar?.(hijo);
  });
}
