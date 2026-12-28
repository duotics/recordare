// El requisito central: un archivo malo nunca detiene la presentación ni deja un hueco negro.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { prepararBanco, RAPIDO } from './apoyo.js';

const MALOS = ['basura.mp4', 'basura.png', 'basura.webm', 'cortado.mp4', 'falsa.heic', 'solo-cabecera.jpg', 'texto.jpg', 'vacia.jpg', 'vacio.mp4'];
const SANA = 'IMG_20240808_007.jpg';
const OTRA = 'IMG_20250416_005.jpg';
let b, p;
before(async () => { b = await prepararBanco(); p = b.pagina; });
after(() => b.cerrar());

/** Luz media (0-255) de una captura, medida en la propia página. */
const luz = async () => {
  const png = (await p.screenshot({ type: 'jpeg', quality: 50 })).toString('base64');
  return p.evaluate(async (datos) => {
    const bytes = Uint8Array.from(atob(datos), (c) => c.charCodeAt(0));
    const mapa = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }));
    const lienzo = new OffscreenCanvas(64, 36);
    const ctx = lienzo.getContext('2d');
    ctx.drawImage(mapa, 0, 0, 64, 36);
    const d = ctx.getImageData(0, 0, 64, 36).data;
    let suma = 0;
    for (let i = 0; i < d.length; i += 4) suma += (d[i] + d[i + 1] + d[i + 2]) / 3;
    return suma / (64 * 36);
  }, png);
};

test('cada archivo dañado intercalado: se aparta, sigue y nunca hay hueco negro', { timeout: 60000 }, async () => {
  await b.abrir({ tiempos: RAPIDO, ajustes: { plantilla: 'completa' }, intercalar: true });
  await b.asentada(); // la primera entra desde el fondo: ese fundido no es un hueco
  await p.evaluate(() => window.vigilarHuecos());
  const luces = [];
  for (let i = 0; i < 14; i++) { await p.waitForTimeout(160); luces.push(await luz()); }
  await p.waitForFunction((n) => new Set(window.registro.problemas.map((x) => x.nombre)).size >= n, MALOS.length);
  await p.waitForFunction(() => window.huecos.escenas.size >= 8);
  const problemas = await b.registro('problemas');
  for (const nombre of MALOS) assert.ok(problemas.some((x) => x.nombre === nombre), `no se anotó ${nombre}`);
  assert.equal(problemas.length, MALOS.length, 'cada uno se anota una sola vez');
  for (const x of problemas) assert.equal(x.motivo, x.nombre === 'falsa.heic' ? 'formato' : 'danado', x.nombre);
  const h = await p.evaluate(() => ({ cuadros: window.huecos.cuadros, malos: window.huecos.malos }));
  assert.ok(h.cuadros > 60, 'el vigilante no llegó a mirar');
  assert.equal(h.malos, 0, `${h.malos} de ${h.cuadros} cuadros sin imagen`);
  assert.ok(Math.min(...luces) > 25, `captura casi negra: ${Math.min(...luces).toFixed(1)}`);
  assert.deepEqual((await b.eventos()), []);
  b.sinErrores();
});

test('solo dañados: avisa una vez, sin bucle apretado, y se recupera con iniciar()', { timeout: 40000 }, async () => {
  await b.abrir({ tiempos: RAPIDO, lista: MALOS });
  await p.waitForFunction(() => window.eventos.length > 0);
  assert.deepEqual((await b.eventos())[0], ['sinContenido', 'vacio']);
  await p.waitForTimeout(1200);
  const pedidos = await p.evaluate(() => window.pedidos.length);
  assert.ok(pedidos < 25, `pidió ${pedidos} veces`);
  assert.equal((await b.eventos()).length, 1);
  assert.equal(await p.locator('#raiz img, #raiz video').count(), 0, 'app.js usa esto para saber que no hay contenido');
  b.sinErrores();
});

test('biblioteca vacía: espera creciente; iniciar() reintenta ya y sin duplicar temporizadores', { timeout: 40000 }, async () => {
  await b.abrir({ tiempos: { ...RAPIDO, esperaInicial: 200, esperaMaxima: 30000 }, iniciar: false });
  await p.evaluate(() => { window.forzarVacio = true; window.presentacion.iniciar(); });
  await p.waitForFunction(() => window.eventos.length === 1);
  await p.waitForFunction(() => window.presentacion._estado().espera >= 1600, null, { timeout: 10000 });
  const huecos = await p.evaluate(() => window.pedidos.slice(1).map((t, i) => t - window.pedidos[i]).filter((d) => d > 50));
  assert.ok(huecos.length >= 3 && huecos.at(-1) > huecos[0] * 2.5, `no crece: ${huecos.map(Math.round)}`);
  // app.js llama a iniciar() muchas veces mientras se escanea
  const antes = await p.evaluate(() => window.pedidos.length);
  const despues = await p.evaluate(async () => {
    for (let i = 0; i < 20; i++) window.presentacion.iniciar();
    await new Promise((r) => setTimeout(r, 120));
    return window.pedidos.length;
  });
  assert.ok(despues > antes && despues - antes <= 3, `${despues - antes} pedidos por 20 llamadas`);
  await p.evaluate(() => { window.forzarVacio = false; window.presentacion.iniciar(); });
  await p.waitForSelector('.pr-escena img', { timeout: 2000 });
  assert.equal((await b.eventos()).length, 1);
  b.sinErrores();
});

test('«repetir» apagado y vuelta completa: el motivo es «fin»', { timeout: 30000 }, async () => {
  await b.abrir({ tiempos: RAPIDO, iniciar: false, ajustes: { repetir: false } });
  await p.evaluate(() => {
    window.forzarVacio = true;
    window.recordare.biblioteca.estadisticas = async () => ({ total: 30, vuelta: { pendientes: 0 } });
    window.presentacion.iniciar();
  });
  await p.waitForFunction(() => window.eventos.length === 1);
  assert.deepEqual(await b.eventos(), [['sinContenido', 'fin']]);
});

test('disco desconectado: 20 fallos seguidos → «fallos», como «sin-acceso» (nunca se aparta)', { timeout: 40000 }, async () => {
  await p.route('**/medio/archivo/*', (r) => r.fulfill({ status: 404 }));
  try {
    await b.abrir({ tiempos: { ...RAPIDO, esperaInicial: 5000 }, ajustes: { tipos: { videos: false } } });
    await p.waitForFunction(() => window.eventos.length === 1);
    assert.deepEqual(await b.eventos(), [['sinContenido', 'fallos']]);
    const problemas = await b.registro('problemas');
    assert.ok(problemas.length >= 20 && problemas.length <= 26, `${problemas.length} intentos`);
    assert.ok(problemas.every((x) => x.motivo === 'sin-acceso'));
  } finally { await p.unroute('**/medio/archivo/*'); }
});

test('foto que no responde → «tiempo»; mientras tanto se queda la anterior', { timeout: 30000 }, async () => {
  let colgada;
  await b.abrir({ tiempos: { ...RAPIDO, fotoLimite: 600 }, lista: [SANA], iniciar: false });
  const { elementos } = await p.evaluate(async () => (await fetch('/api/biblioteca')).json());
  const id = elementos.find((e) => e.nombre === OTRA).id;
  await p.route(`**/medio/archivo/${id}`, (r) => { colgada = r; });
  try {
    await b.abrir({ tiempos: { ...RAPIDO, fotoLimite: 900 }, lista: [SANA, OTRA] });
    await b.asentada();
    await p.evaluate(() => window.vigilarHuecos());
    await p.waitForFunction(() => window.registro.problemas.length > 0);
    assert.equal((await b.registro('problemas'))[0].motivo, 'tiempo');
    assert.equal(await p.evaluate(() => window.huecos.malos), 0);
  } finally { await p.unroute(`**/medio/archivo/${id}`); await colgada?.abort().catch(() => {}); }
});

test('video sin datos → «tiempo»; video que se queda quieto a la mitad → «tiempo» y sigue', { timeout: 45000 }, async () => {
  await b.abrir({ iniciar: false });
  const { elementos } = await p.evaluate(async () => (await fetch('/api/biblioteca')).json());
  const colgado = elementos.find((e) => e.nombre === 'VID_20240810.mp4');
  await p.route(`**/medio/archivo/${colgado.id}`, () => {});
  try {
    await b.abrir({ tiempos: { ...RAPIDO, videoSinDatos: 700, videoDetenido: 900, segundo: 1000 }, lista: [colgado.nombre, 'clip.webm', SANA] });
    await p.waitForFunction(() => window.registro.problemas.length === 1);
    assert.equal((await b.registro('problemas'))[0].motivo, 'tiempo');
    await p.waitForFunction(() => document.querySelector('.pr-escena video')?.currentTime > 0.3);
    await p.evaluate(() => { document.querySelector('.pr-escena video').playbackRate = 0; window.vigilarHuecos(); });
    await p.waitForFunction(() => window.registro.problemas.some((x) => x.nombre === 'clip.webm' && x.motivo === 'tiempo'), null, { timeout: 8000 });
    await p.waitForFunction(() => document.querySelector('.pr-escena:last-child img'));
    assert.equal(await p.evaluate(() => window.huecos.malos), 0);
  } finally { await p.unroute(`**/medio/archivo/${colgado.id}`); }
});

test('una plantilla que revienta no detiene nada', { timeout: 30000 }, async () => {
  await b.abrir({ tiempos: RAPIDO, ajustes: { plantilla: 'vitral', tipos: { videos: false } }, iniciar: false });
  await p.evaluate(async () => {
    const { PLANTILLAS } = await import('/src/renderer/presentacion/plantillas/indice.js');
    PLANTILLAS.vitral.montar = () => { throw new Error('rota a propósito'); };
    window.presentacion.iniciar();
  });
  await p.waitForFunction(() => window.presentacion._estado().pasos >= 4);
  assert.equal((await b.estado()).plantilla, 'completa');
  assert.equal(await p.locator('.pr-escena img').count() >= 1, true);
});

test('un solo video: al terminar vuelve a empezar, no se queda en el último cuadro', { timeout: 30000 }, async () => {
  await b.abrir({ tiempos: RAPIDO, lista: ['clip.webm'] });
  await p.waitForFunction(() => document.querySelector('.pr-escena video')?.currentTime > 0.3);
  for (let vuelta = 0; vuelta < 3; vuelta++) {
    await p.evaluate(() => { const v = document.querySelector('.pr-escena video'); v.currentTime = v.duration - 0.2; });
    await p.waitForFunction(() => {
      const v = document.querySelector('.pr-escena:last-child video');
      return v && !v.ended && !v.paused && v.currentTime > 0.2 && v.currentTime < 3;
    }, null, { timeout: 6000 });
  }
  assert.deepEqual(await b.registro('problemas'), []);
  b.sinErrores();
});

test('30 malos seguidos con una foto en pantalla: se queda, sin aviso ni hueco, y sigue', { timeout: 40000 }, async () => {
  await b.abrir({ iniciar: false });
  const { elementos } = await p.evaluate(async () => (await fetch('/api/biblioteca')).json());
  const fotos = elementos.filter((e) => e.tipo === 'foto' && e.carpeta !== 'Danados' && !/\.heic$/i.test(e.nombre));
  const [primera, ...resto] = fotos;
  const ultima = resto.pop();
  const sanas = new Set([primera.id, ultima.id]);
  assert.ok(resto.length >= 20);
  await p.route('**/medio/archivo/*', (r) => (sanas.has(Number(r.request().url().split('/').pop())) ? r.continue() : r.fulfill({ status: 404 })));
  try {
    await b.abrir({ tiempos: { ...RAPIDO, esperaInicial: 200 }, lista: [primera.nombre, ...resto.map((e) => e.nombre), ultima.nombre], ajustes: { plantilla: 'completa' } });
    await b.asentada();
    await p.evaluate(() => window.vigilarHuecos());
    await p.waitForFunction((id) => window.presentacion._estado().principal === id, ultima.id, { timeout: 15000 });
    assert.ok((await b.registro('problemas')).length >= 20);
    assert.deepEqual(await b.eventos(), []);
    assert.equal(await p.evaluate(() => window.huecos.malos), 0);
  } finally { await p.unroute('**/medio/archivo/*'); }
});

test('una foto enorme que Chromium no abre se anota como «formato», no como dañada', { timeout: 30000 }, async () => {
  await b.abrir({ tiempos: RAPIDO, lista: ['texto.jpg', SANA], iniciar: false });
  await p.evaluate(() => {
    const preparar = window.recordare.presentacion.preparar;
    window.recordare.presentacion.preparar = async (id) => ({ ...(await preparar(id)), ancho: 20000, alto: 20000 });
    window.presentacion.iniciar();
  });
  await p.waitForFunction(() => window.registro.problemas.length > 0);
  assert.equal((await b.registro('problemas'))[0].motivo, 'formato');
});

test('un video que suena pero no tiene imagen se anota como «formato» y la presentación sigue', { timeout: 30000 }, async () => {
  await b.abrir({ tiempos: RAPIDO, iniciar: false, ajustes: { plantilla: 'completa' }, lista: [SANA, OTRA] });
  await p.evaluate(() => {
    const preparar = window.recordare.presentacion.preparar;
    // la primera pasa por video y su «archivo» es un mp3 de la música: audio sin imagen
    window.recordare.presentacion.preparar = async (id) => {
      const e = await preparar(id);
      return e.nombre.includes('20240808') ? { ...e, tipo: 'video', url: '/medio/musica/0' } : e;
    };
    window.presentacion.iniciar();
  });
  await p.waitForFunction(() => window.registro.problemas.length === 1);
  assert.equal((await b.registro('problemas'))[0].motivo, 'formato');
  await p.waitForSelector('.pr-escena img');
});

test('lo que ahora no toca (copia en marcha, Live Photo) se salta sin contar como fallo ni como visto', { timeout: 30000 }, async () => {
  await b.abrir({ tiempos: RAPIDO, iniciar: false, ajustes: { plantilla: 'completa' } });
  await p.evaluate(() => {
    const preparar = window.recordare.presentacion.preparar;
    window.saltadas = new Set();
    const libres = window.recordare.presentacion.siguientes;
    // treinta seguidas «en espera» (más que las que harían pensar en fallos); el núcleo no las vuelve a ofrecer
    window.recordare.presentacion.siguientes = async (n, evitar) => (await libres(20, [...evitar, ...window.saltadas])).slice(0, n);
    window.recordare.presentacion.preparar = async (id) => {
      if (window.saltadas.size < 25) { window.saltadas.add(id); return { id, saltar: true }; }
      return preparar(id);
    };
    window.presentacion.iniciar();
  });
  await p.waitForFunction(() => window.registro.vistas.length >= 2);
  const r = await p.evaluate(() => ({ saltadas: [...window.saltadas], vistas: window.registro.vistas.map((v) => v.id) }));
  assert.equal(r.saltadas.length, 25);
  const problemas = await b.registro('problemas');
  assert.deepEqual(problemas.filter((x) => r.saltadas.includes(x.id)), []);
  assert.ok(!r.vistas.some((id) => r.saltadas.includes(id)));
  assert.deepEqual(await b.eventos(), [], 'no se avisó de «sin contenido»');
  b.sinErrores();
});
