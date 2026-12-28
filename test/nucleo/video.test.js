// Videos y fotos que Chromium no abre: copias convertidas, sin tocar nunca el original.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { identificar, medidas, tipoDe } from '../../src/main/nucleo/archivos.js';
import { buscarFfmpeg, codificadoresDe, correr, medidasSalida, recetaDe } from '../../src/main/nucleo/ffmpeg.js';
import { codificarJpeg } from '../../src/main/nucleo/jpeg.js';
import { banco, disponibles, jpegCon, PEDIDO, ver } from './apoyo.js';

const herramientas = buscarFfmpeg();
const H264 = herramientas && (await codificadoresDe(herramientas))[0];
const conFfmpeg = { skip: !herramientas && !process.env.CI && 'no hay FFmpeg (node scripts/ffmpeg.mjs, o instalar el del sistema)', timeout: 90_000 };

const ff = (...a) => execFileSync(herramientas.ffmpeg, ['-v', 'error', '-y', ...a]);
const probar = (ruta) => JSON.parse(execFileSync(herramientas.ffprobe, ['-v', 'error', '-of', 'json', '-show_format', '-show_streams', ruta]));
const codecs = (ruta) => probar(ruta).streams.map((s) => s.codec_name);
const porNombre = (n, nombre) => disponibles(n).find((e) => e.nombre === nombre);
const copias = (b) => { try { return fs.readdirSync(path.join(b.dir, 'datos', 'cache-videos')); } catch { return []; } };

async function hasta(condicion, ms = 60_000) {
  const fin = Date.now() + ms;
  while (!condicion()) {
    assert.ok(Date.now() < fin, 'no llegó a cumplirse');
    await new Promise((r) => setTimeout(r, 50));
  }
}
const convertido = (n) => hasta(() => n.estadisticas({}).convirtiendo === 0);

/** Video de prueba dentro de la carpeta de fotos. */
function video(b, nombre, { codec = ['-c:v', 'mpeg4'], audio = ['-c:a', 'aac'], tamano = '320x240', segundos = 1, extra = [] } = {}) {
  const ruta = path.join(b.fotos, nombre);
  ff('-f', 'lavfi', '-i', `testsrc2=s=${tamano}:r=25:d=${segundos}`, ...(audio ? ['-f', 'lavfi', '-i', `sine=440:d=${segundos}`, ...audio] : []),
    ...codec, '-pix_fmt', 'yuv420p', '-shortest', ...extra, ruta);
  return ruta;
}

/** TIFF sin comprimir o «RAW» de mentira: directorios encadenados a mano. */
function tiff(directorios) {
  const trozos = [Buffer.from('II*\0\x08\0\0\0', 'latin1')];
  let largo = 8;
  const sitios = [];
  const reservar = (b) => { const en = largo; trozos.push(b); largo += b.length; return en; };
  // los directorios van primero; sus datos, detrás
  for (const d of directorios) sitios.push({ d, en: reservar(Buffer.alloc(2 + d.length * 12 + 4)), b: trozos.at(-1) });
  sitios.forEach(({ d, b }) => {
    b.writeUInt16LE(d.length, 0);
    d.forEach(([marca, tipo, valor], i) => {
      const p = 2 + i * 12;
      const v = typeof valor === 'function' ? valor(sitios.map((s) => s.en), reservar) : valor;
      b.writeUInt16LE(marca, p); b.writeUInt16LE(tipo, p + 2); b.writeUInt32LE(1, p + 4);
      if (tipo === 3) b.writeUInt16LE(v, p + 8); else b.writeUInt32LE(v, p + 8);
    });
  });
  return Buffer.concat(trozos);
}

test('extensiones nuevas y firmas de los formatos viejos', () => {
  for (const n of ['a.avi', 'a.WMV', 'a.mts', 'a.m2ts', 'a.3gp', 'a.flv', 'a.mpg', 'a.m2v', 'a.mod', 'a.tod', 'a.dv', 'a.ogv']) assert.equal(tipoDe(n), 'video', n);
  for (const n of ['a.tif', 'a.tiff', 'a.dng', 'a.cr2', 'a.nef', 'a.arw']) assert.equal(tipoDe(n), 'foto', n);
  for (const n of ['a.ts', 'a.vob']) assert.equal(tipoDe(n), null, n);
  const con = (...bytes) => { const b = Buffer.alloc(400); for (const [en, v] of bytes) b.set(v, en); return b; };
  assert.equal(identificar(con([0, [0, 0, 1, 0xb3]]), 'a.m2v'), 'video/mpeg');
  assert.equal(identificar(con([0, [0x47]], [188, [0x47]]), 'a.tod'), 'video/mp2t');
  assert.equal(identificar(con([4, [0x47]], [196, [0x47]]), 'a.mts'), 'video/mp2t');
  assert.equal(identificar(con([0, [0x1f, 7, 0]]), 'a.dv'), 'video/dv');
  assert.equal(identificar(con([0, [...Buffer.from('OggS')]]), 'a.ogv'), 'video/ogg');
  assert.equal(identificar(Buffer.from('export const a = 1;\n'.repeat(20)), 'modulo.mts'), null);
});

test('un .mts que es código TypeScript no es un video dañado: no sale, no se cuenta y no se anota', async (t) => {
  const b = banco(t);
  b.crear('config.mts', 'export default {};\n'.repeat(40));
  const n = await b.abrir();
  await n.escanear(b.carpetas);
  const e = porNombre(n, 'config.mts');
  assert.deepEqual(await n.preparar(e.id), { id: e.id, saltar: true });
  assert.equal(porNombre(n, 'config.mts'), undefined);
  assert.equal(n.problematicos().length, 0);
  assert.equal(n.estadisticas({}).videos, 0);
});

test('qué hay que convertir y a qué medidas', () => {
  const de = (formato, codec, audio) => recetaDe({ formato, video: { codec }, audio: audio ? [{ codec: audio }] : [] });
  const mp4 = 'mov,mp4,m4a,3gp,3g2,mj2';
  assert.equal(de(mp4, 'h264', 'aac'), null);
  assert.equal(de(mp4, 'hevc', 'aac'), null, 'HEVC lo decide la interfaz: depende de la tarjeta');
  assert.equal(de(mp4, 'h264', 'pcm_s16le'), null);
  assert.equal(de('matroska,webm', 'vp9', 'opus'), null);
  for (const malo of ['ac3', 'eac3', 'dts', 'mp2', 'alac', 'amr_nb', 'adpcm_ima_qt']) assert.equal(de('matroska,webm', 'h264', malo), 'audio', malo);
  assert.equal(de('matroska,webm', 'vp8', 'ac3'), 'video', 'VP8 no cabe en MP4');
  for (const [formato, codec] of [[mp4, 'mpeg4'], [mp4, 'prores'], [mp4, 'h263'], [mp4, 'mjpeg'], ['ogg', 'theora'], ['avi', 'h264'], ['mpegts', 'h264'], ['asf', 'wmv2']]) {
    assert.equal(de(formato, codec, null), 'video', `${formato} ${codec}`);
  }
  const m = (ancho, alto, sar = 1, giro = 0) => Object.values(medidasSalida({ ancho, alto, sar, giro }));
  assert.deepEqual(m(3840, 2160), [1920, 1080]);
  assert.deepEqual(m(3840, 2160, 1, -90), [1080, 1920]);
  assert.deepEqual(m(1440, 1080, 4 / 3), [1920, 1080]);
  assert.deepEqual(m(720, 576, 64 / 45), [1024, 576]);
  assert.deepEqual(m(320, 240), [320, 240], 'sin ampliar');
});

test('AVI: mientras se convierte no se ofrece ni cuenta; luego vuelve en la misma vuelta como MP4 H.264', conFfmpeg, async (t) => {
  const b = banco(t);
  const original = video(b, 'viejo.avi', { audio: ['-c:a', 'pcm_s16le'] });
  const antes = fs.readFileSync(original);
  b.crear('foto.jpg', jpegCon());
  const n = await b.listo();
  const id = porNombre(n, 'viejo.avi').id;
  assert.deepEqual(await n.preparar(id), { id, saltar: true });
  assert.equal(porNombre(n, 'viejo.avi'), undefined);
  let s = n.estadisticas({});
  assert.deepEqual([s.convirtiendo, s.total, s.vistas, s.problematicos, s.vuelta.pendientes], [1, 2, 0, 0, 2]);
  // lo demás se ve, incluso repitiendo, sin que la vuelta se cierre sin el video
  for (let i = 0; i < 3; i++) { const [e] = n.siguientes(1, PEDIDO); assert.equal(e.nombre, 'foto.jpg'); ver(n, e); }
  assert.equal(n.estadisticas({}).vuelta.numero, 1);
  await convertido(n);
  const [e] = n.siguientes(1, PEDIDO);
  assert.equal(e.nombre, 'viejo.avi');
  const listo = await n.preparar(e.id);
  assert.deepEqual([listo.ancho, listo.alto], [320, 240]);
  assert.match(listo.url, /^medio:\/\/archivo\/\d+\?c=/, 'otra URL: Chromium no debe reusar lo que leyó del original');
  const s2 = n.archivoServible(id);
  assert.equal(s2.mime, 'video/mp4');
  assert.equal(path.dirname(s2.ruta), path.join(b.dir, 'datos', 'cache-videos'));
  assert.deepEqual(codecs(s2.ruta), ['h264', 'aac']);
  assert.deepEqual(copias(b).filter((x) => x.endsWith('.tmp')), []);
  assert.deepEqual(fs.readFileSync(original), antes, 'el original no se toca');
  ver(n, listo);
  assert.equal(n.estadisticas({}).vuelta.numero, 1);
});

test('si solo falla el sonido, la imagen se copia tal cual', conFfmpeg, async (t) => {
  const b = banco(t);
  const original = video(b, 'pelicula.mkv', { codec: ['-c:v', H264], audio: ['-c:a', 'ac3'] });
  const n = await b.listo();
  const id = porNombre(n, 'pelicula.mkv').id;
  assert.equal((await n.preparar(id)).saltar, true);
  await convertido(n);
  await n.preparar(id);
  const copia = n.archivoServible(id).ruta;
  assert.deepEqual(codecs(copia), ['h264', 'aac']);
  const huella = (ruta) => execFileSync(herramientas.ffmpeg, ['-v', 'error', '-i', ruta, '-map', '0:v', '-c', 'copy', '-bsf:v', 'h264_mp4toannexb', '-f', 'framemd5', '-'])
    .toString().split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split(',').at(-1).trim());
  assert.deepEqual(huella(copia).slice(1), huella(original).slice(1), 'la imagen no se volvió a codificar');
});

test('anamórfico y rotado salen derechos y con píxel cuadrado', conFfmpeg, async (t) => {
  const b = banco(t);
  video(b, 'ancho.avi', { tamano: '720x576', extra: ['-aspect', '16:9'], audio: null });
  const recto = video(b, 'tmp.mp4', { codec: ['-c:v', 'mpeg4'], audio: null });
  ff('-display_rotation', '90', '-i', recto, '-c', 'copy', path.join(b.fotos, 'girado.mp4'));
  fs.rmSync(recto);
  const n = await b.listo();
  for (const [nombre, medida] of [['ancho.avi', [1024, 576]], ['girado.mp4', [240, 320]]]) {
    const id = porNombre(n, nombre).id;
    await n.preparar(id);
    await convertido(n);
    const e = await n.preparar(id);
    assert.deepEqual([e.ancho, e.alto], medida, nombre);
    const [v] = probar(n.archivoServible(id).ruta).streams;
    assert.deepEqual([v.width, v.height, v.sample_aspect_ratio, v.side_data_list?.[0]?.rotation], [...medida, '1:1', undefined], nombre);
  }
});

test('HDR (HLG) pasa a SDR', conFfmpeg, async (t) => {
  const b = banco(t);
  video(b, 'hdr.mp4', { audio: null, extra: ['-vf', 'setparams=color_primaries=bt2020:color_trc=arib-std-b67:colorspace=bt2020nc,format=yuv420p'] });
  const n = await b.listo();
  const id = porNombre(n, 'hdr.mp4').id;
  await n.preparar(id);
  await convertido(n);
  await n.preparar(id);
  const [v] = probar(n.archivoServible(id).ruta).streams;
  assert.deepEqual([v.codec_name, v.pix_fmt, v.color_transfer, v.color_primaries], ['h264', 'yuv420p', 'bt709', 'bt709']);
});

test('la interfaz no puede con un video: se convierte en vez de apartarlo; si tampoco, se aparta', conFfmpeg, async (t) => {
  const b = banco(t);
  video(b, 'hevc.mp4', { codec: ['-c:v', H264] }); // hace de HEVC en un equipo sin decodificador
  const n = await b.listo();
  const id = porNombre(n, 'hevc.mp4').id;
  assert.ok((await n.preparar(id)).url);
  n.reportarProblema(id, { motivo: 'formato', detalle: 'videoWidth 0' });
  assert.equal(n.problematicos(9).length, 0);
  assert.equal(n.estadisticas({}).convirtiendo, 1);
  assert.equal(porNombre(n, 'hevc.mp4'), undefined);
  n.reportarProblema(id, { motivo: 'formato' }); // un aviso repetido no la aparta
  await convertido(n);
  assert.notEqual((await n.preparar(id)).url, `medio://archivo/${id}`);
  assert.match(n.archivoServible(id).ruta, /\.evc\.mp4$/);
  // si desaparece la copia, no se sirve el original que ya se sabe que no va, y se rehace
  fs.rmSync(n.archivoServible(id).ruta);
  assert.equal(n.archivoServible(id), null);
  n.reportarProblema(id, { motivo: 'danado' });
  assert.equal(n.problematicos(9).length, 0);
  b.reloj.ahora = new Date(b.reloj.ahora.getTime() + 11 * 60_000);
  assert.equal((await n.preparar(id)).saltar, true);
  await convertido(n);
  n.reportarProblema(id, { motivo: 'formato' }); // ni la copia: ya no queda nada que probar
  assert.equal(n.problematicos(9)[0].motivo, 'formato');
});

test('lo que FFmpeg tampoco puede queda como dañado; un archivo que es solo sonido, como formato', conFfmpeg, async (t) => {
  const b = banco(t);
  b.crear('roto.avi', Buffer.concat([Buffer.from('RIFF\0\0\0\0AVI LIST', 'latin1'), Buffer.alloc(4000, 7)]));
  const entero = video(b, 'entero.mp4', { codec: ['-c:v', H264] });
  b.crear('cortado.mp4', fs.readFileSync(entero).subarray(0, 2000)); // sin el índice, que va al final
  fs.rmSync(entero);
  ff('-f', 'lavfi', '-i', 'sine=d=1', '-c:a', 'aac', path.join(b.fotos, 'voz.3gp'));
  const n = await b.listo();
  const ids = Object.fromEntries(disponibles(n).map((e) => [e.nombre, e.id]));
  assert.equal(await n.preparar(ids['voz.3gp']), null);
  // como hoy: estos dos los intenta la interfaz, que dice que no puede
  for (const [nombre, motivo] of [['roto.avi', 'formato'], ['cortado.mp4', 'danado']]) {
    await n.preparar(ids[nombre]);
    n.reportarProblema(ids[nombre], { motivo });
  }
  await convertido(n);
  const fuera = Object.fromEntries(n.problematicos(9).map((p) => [p.nombre, p.motivo]));
  assert.deepEqual(fuera, { 'voz.3gp': 'formato', 'roto.avi': 'danado', 'cortado.mp4': 'danado' });
});

test('sin FFmpeg todo sigue como antes', async (t) => {
  const b = banco(t);
  b.crear('a.mp4', Buffer.concat([Buffer.from([0, 0, 0, 32]), Buffer.from('ftypisom'), Buffer.alloc(200)]));
  b.crear('b.tif', tiff([[[0x100, 3, 1]]]));
  const n = await b.listo({ ffmpeg: null });
  const a = porNombre(n, 'a.mp4').id;
  assert.ok((await n.preparar(a)).url);
  n.reportarProblema(a, { motivo: 'formato' });
  assert.equal(await n.preparar(porNombre(n, 'b.tif').id), null);
  assert.deepEqual(n.problematicos(9).map((p) => p.motivo), ['formato', 'formato']);
});

test('no convierte más de lo que se va a mostrar, y rehace si se pide más', conFfmpeg, async (t) => {
  const b = banco(t);
  video(b, 'largo.avi', { segundos: 6 });
  let maximo = 2;
  const n = await b.listo({ maximoSegundos: () => maximo });
  const id = porNombre(n, 'largo.avi').id;
  const dura = async () => {
    if ((await n.preparar(id)).saltar) { await convertido(n); await n.preparar(id); }
    return Number(probar(n.archivoServible(id).ruta).format.duration);
  };
  assert.ok((await dura()) < 2.5);
  maximo = 1;
  assert.ok((await n.preparar(id)).url, 'la copia de 2 s sirve para 1 s');
  maximo = 0;
  assert.equal((await n.preparar(id)).saltar, true);
  assert.ok((await dura()) > 5.5);
});

test('las copias tienen tope y se va la que hace más que no se usa', conFfmpeg, async (t) => {
  const b = banco(t);
  for (const x of ['a', 'b', 'c']) video(b, `${x}.avi`, { segundos: 2 });
  let n = await b.listo();
  const id = (x) => porNombre(n, `${x}.avi`).id;
  const ids = Object.fromEntries(['a', 'b', 'c'].map((x) => [x, id(x)]));
  const tras = async (x) => {
    b.reloj.ahora = new Date(b.reloj.ahora.getTime() + 60_000);
    if ((await n.preparar(ids[x])).saltar) { await convertido(n); await n.preparar(ids[x]); }
  };
  await tras('a');
  const peso = fs.statSync(n.archivoServible(ids.a).ruta).size;
  n.cerrar();
  n = await b.abrir({ topeVideosBytes: Math.round(peso * 2.4) });
  await tras('b');
  await tras('a');
  await tras('c');
  assert.deepEqual(['a', 'b', 'c'].filter((x) => n.archivoServible(ids[x])), ['a', 'c']);
  assert.equal(copias(b).length, 2);
});

test('disco lleno: no es culpa del archivo; se salta y se reintenta después', conFfmpeg, async (t) => {
  const b = banco(t);
  video(b, 'a.avi');
  let libre = 0;
  const n = await b.listo({ espacioLibre: async () => libre });
  const id = porNombre(n, 'a.avi').id;
  await n.preparar(id);
  await convertido(n);
  assert.equal(n.problematicos(9).length, 0);
  assert.deepEqual(disponibles(n), []);
  assert.deepEqual(copias(b), []);
  libre = 1e12;
  b.reloj.ahora = new Date(b.reloj.ahora.getTime() + 11 * 60_000);
  assert.equal(disponibles(n).length, 1);
  await n.preparar(id);
  await convertido(n);
  assert.ok((await n.preparar(id)).url);
});

test('cerrar a media conversión no deja una copia a medias, y al volver se pide otra vez', conFfmpeg, async (t) => {
  const b = banco(t);
  video(b, 'grande.avi', { tamano: '1920x1080', segundos: 20, codec: ['-c:v', 'mpeg4', '-q:v', '3'] });
  let n = await b.listo();
  const id = porNombre(n, 'grande.avi').id;
  await n.preparar(id);
  await hasta(() => copias(b).some((x) => x.endsWith('.tmp')));
  n.cerrar();
  await new Promise((r) => setTimeout(r, 1500));
  assert.deepEqual(copias(b).filter((x) => x.endsWith('.mp4')), []);
  n = await b.abrir();
  assert.deepEqual(copias(b), [], 'los restos se borran al abrir');
  assert.equal(n.estadisticas({}).convirtiendo, 0);
  assert.equal(porNombre(n, 'grande.avi').id, id);
  assert.equal((await n.preparar(id)).saltar, true);
});

test('un FFmpeg atascado se mata', { timeout: 20_000 }, async () => {
  const inicio = Date.now();
  const r = await correr({ ffmpeg: process.execPath }, ['-e', 'console.log("frame=1"); setInterval(() => {}, 1000)'], { atascoMs: 600 });
  assert.equal(r.atascado, true);
  assert.ok(Date.now() - inicio < 5000);
});

test('Live Photo: el video corto junto a su foto no sale aparte; sin la foto, sí', conFfmpeg, async (t) => {
  const b = banco(t);
  const marca = ['-movflags', 'use_metadata_tags', '-metadata', 'com.apple.quicktime.content.identifier=ABC-123'];
  video(b, 'IMG_1.MOV', { codec: ['-c:v', H264], extra: marca });
  b.crear('IMG_1.jpg', jpegCon());
  video(b, 'IMG_2.MOV', { codec: ['-c:v', H264], extra: marca }); // sin foto
  video(b, 'IMG_3.MOV', { codec: ['-c:v', H264] }); // mismo nombre que una foto, pero un video cualquiera
  b.crear('IMG_3.jpg', jpegCon());
  video(b, 'IMG_4.MOV', { codec: ['-c:v', H264], segundos: 10, extra: marca }); // demasiado largo
  b.crear('IMG_4.jpg', jpegCon());
  const n = await b.listo();
  const resultados = {};
  for (const e of disponibles(n)) resultados[e.nombre] = await n.preparar(e.id);
  assert.equal(resultados['IMG_1.MOV'].saltar, true);
  for (const x of ['IMG_1.jpg', 'IMG_2.MOV', 'IMG_3.MOV', 'IMG_4.MOV']) assert.ok(resultados[x].url, x);
  assert.equal(porNombre(n, 'IMG_1.MOV'), undefined);
  const s = n.estadisticas({});
  assert.deepEqual([s.total, s.videos, s.problematicos, s.vuelta.pendientes], [6, 3, 0, 6]);
});

test('TIFF: se ve como JPEG, derecho', conFfmpeg, async (t) => {
  const b = banco(t);
  const pixeles = (_d, reservar) => reservar(Buffer.alloc(16 * 8 * 3, 160));
  const bits = (_d, reservar) => reservar(Buffer.from([8, 0, 8, 0, 8, 0]));
  const ruta = b.crear('escaneo.tif', Buffer.alloc(0));
  const datos = tiff([[[0x100, 3, 16], [0x101, 3, 8], [0x102, 3, bits], [0x103, 3, 1], [0x106, 3, 2], [0x111, 4, pixeles], [0x112, 3, 6], [0x115, 3, 3], [0x116, 3, 8], [0x117, 4, 16 * 8 * 3]]]);
  datos.writeUInt32LE(3, 8 + 2 + 2 * 12 + 4); // tres muestras de 8 bits
  fs.writeFileSync(ruta, datos);
  const n = await b.listo();
  const id = porNombre(n, 'escaneo.tif').id;
  assert.equal(n.archivoServible(id), null, 'sin preparar no hay qué servir');
  const e = await n.preparar(id);
  assert.deepEqual([e.ancho, e.alto], [8, 16]);
  const s = n.archivoServible(id);
  assert.equal(s.mime, 'image/jpeg');
  assert.deepEqual(medidas(fs.readFileSync(s.ruta), 'image/jpeg'), { ancho: 8, alto: 16 });
  assert.deepEqual(fs.readFileSync(ruta), datos);
});

test('RAW: se muestra la vista previa grande que trae dentro, con su orientación', async (t) => {
  const b = banco(t);
  const jpeg = (ancho, alto) => codificarJpeg(new Uint8ClampedArray(ancho * alto * 4).fill(90), ancho, alto);
  const grande = jpeg(1200, 800), chica = jpeg(160, 120);
  const raw = (previa) => tiff([
    [[0x103, 3, 7], [0x106, 3, 6], [0x111, 4, (_d, r) => r(chica)], [0x112, 3, 6], [0x117, 4, chica.length], [0x14a, 4, (d) => d[1]]],
    [[0x103, 3, 7], [0x106, 3, 6], [0x111, 4, (_d, r) => r(previa)], [0x117, 4, previa.length]],
  ]);
  b.crear('a.dng', raw(grande));
  b.crear('sin-previa.nef', raw(chica));
  const n = await b.listo({ ffmpeg: null });
  const a = porNombre(n, 'a.dng').id;
  const e = await n.preparar(a);
  assert.deepEqual([e.ancho, e.alto], [800, 1200]);
  const servido = fs.readFileSync(n.archivoServible(a).ruta);
  assert.equal(n.archivoServible(a).mime, 'image/jpeg');
  assert.equal(servido.toString('latin1', 6, 10), 'Exif');
  assert.equal(servido.readUInt16BE(30), 6);
  assert.deepEqual(medidas(servido, 'image/jpeg'), { ancho: 1200, alto: 800 });
  assert.equal(await n.preparar(porNombre(n, 'sin-previa.nef').id), null);
  assert.equal(n.problematicos(9)[0].motivo, 'formato');
});
