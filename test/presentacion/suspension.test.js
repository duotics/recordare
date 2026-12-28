// Al reanudar el equipo el reloj salta de golpe: ni el video ni la música están rotos.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crearMusica } from '../../src/renderer/presentacion/musica.js';
import { TIEMPOS } from '../../src/renderer/presentacion/tiempos.js';
import { controlarVideo } from '../../src/renderer/presentacion/video.js';

function relojFalso(t) {
  let ahora = 1000;
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  t.mock.method(performance, 'now', () => ahora);
  return {
    pasar(ms) { for (let i = 0; i < ms; i += 100) { ahora += 100; t.mock.timers.tick(100); } },
    dormir(ms) { ahora += ms; t.mock.timers.tick(250); },
  };
}

test('video: dormir el equipo no lo da por detenido; quieto de verdad sí', (t) => {
  const reloj = relojFalso(t);
  const nodo = { currentTime: 1, muted: false, volume: 1, webkitAudioDecodedByteCount: 1, addEventListener() {}, removeEventListener() {}, play: async () => {}, pause() {} };
  const fallos = [];
  const v = controlarVideo({ nodo, elemento: {} }, { tiempos: TIEMPOS, ajustes: () => ({ video: { sonido: true, volumen: 1, maximoSegundos: 0 } }),
    silenciado: () => false, alSonar() {}, alTerminar() {}, alFallar: (motivo) => fallos.push(motivo) });
  v.reanudar();
  reloj.pasar(500);
  reloj.dormir(3_600_000);
  assert.deepEqual(fallos, []);
  reloj.pasar(TIEMPOS.videoDetenido + 1000);
  assert.deepEqual(fallos, ['tiempo']);
});

test('música: dormir el equipo no marca la pista como rota', async (t) => {
  const reloj = relojFalso(t);
  globalThis.Audio = class { currentTime = 1; duration = 200; paused = false; volume = 0; addEventListener() {} getAttribute() { return 'x'; } removeAttribute() {} load() {} pause() {} async play() {} };
  t.after(() => delete globalThis.Audio);
  const musica = crearMusica({ puente: { musica: { lista: async () => [{ id: 'a', url: 'a' }, { id: 'b', url: 'b' }] } }, tiempos: TIEMPOS });
  t.after(() => musica.destruir());
  musica.aplicar({ activa: true, volumen: 1, aleatoria: false, carpeta: 'x' });
  await new Promise(setImmediate);
  reloj.pasar(500);
  reloj.dormir(3_600_000);
  assert.deepEqual(musica.estado().rotas, []);
  assert.equal(musica.estado().pista, 'a');
});
