// Reproduce el video de una escena y vigila que avance: si se cae o se queda quieto, avisa.
import { falloDeVideo } from './cargar.js';

export function controlarVideo(medio, { tiempos, ajustes, silenciado, alTerminar, alFallar, alSonar }) {
  const video = medio.nodo;
  let reloj = 0;
  let quieroSonar = false;
  let sonaba = false;
  let fin = false;
  let ultimo = -1;
  let avance = 0;
  let mirado = 0;
  let inicio = performance.now(); // de la reproducción en curso
  let otraVez = 0;

  const avisarSonido = () => {
    // sin pista de audio no hay por qué bajar la música
    const mudo = video.currentTime > 0.7 && video.webkitAudioDecodedByteCount === 0;
    const suena = quieroSonar && !video.muted && video.volume > 0 && !mudo;
    if (suena !== sonaba) alSonar((sonaba = suena));
  };
  const parar = () => { clearInterval(reloj); reloj = 0; };
  const terminar = () => {
    if (fin) return;
    fin = true;
    parar();
    alTerminar();
  };
  const fallar = (motivo, detalle) => {
    if (fin) return;
    fin = true;
    parar();
    alFallar(motivo, detalle);
  };
  const alError = () => { falloDeVideo(video, medio.elemento.url).then((f) => fallar(f.motivo, f.detalle)); };
  video.addEventListener('ended', terminar);
  video.addEventListener('error', alError);

  function vigilar() {
    const ahora = performance.now();
    // tras suspender el equipo el reloj salta: eso no es un video detenido
    if (ahora - mirado > tiempos.videoDetenido / 2) avance = ahora;
    mirado = ahora;
    // suena pero no entrega imagen (códec que no abre): sería una pantalla negra
    if (video.videoWidth === 0 && video.currentTime > 0) return fallar('formato', 'El video no tiene una imagen que este equipo pueda abrir');
    if (video.currentTime !== ultimo) { ultimo = video.currentTime; avance = ahora; }
    else if (ahora - avance >= tiempos.videoDetenido) return fallar('tiempo', 'El video se quedó detenido');
    const maximo = ajustes().video.maximoSegundos;
    if (maximo > 0 && video.currentTime * 1000 >= maximo * tiempos.segundo) return terminar();
    avisarSonido();
  }

  const api = {
    ajustar() {
      video.muted = !ajustes().video.sonido || silenciado();
      video.volume = ajustes().video.volumen;
      avisarSonido();
    },
    reanudar() {
      if (fin) return;
      quieroSonar = true;
      api.ajustar();
      avance = mirado = performance.now();
      ultimo = video.currentTime;
      reloj ||= setInterval(vigilar, Math.min(250, tiempos.videoDetenido / 8));
      video.play().catch((e) => {
        if (e.name !== 'NotAllowedError') return; // lo demás llega por «error» o por el vigilante
        video.muted = true;
        video.play().catch(() => {});
      });
    },
    /** El mismo video es también el que sigue: vuelve a empezar. `minimo` evita que uno cortísimo parpadee. */
    repetir(minimo) {
      clearTimeout(otraVez);
      otraVez = setTimeout(() => {
        fin = false;
        video.currentTime = 0;
        inicio = performance.now();
        api.reanudar();
      }, Math.max(0, minimo - (performance.now() - inicio)));
    },
    pausar() {
      clearTimeout(otraVez);
      quieroSonar = false;
      parar();
      video.pause();
      avisarSonido();
    },
    destruir() {
      api.pausar();
      video.removeEventListener('ended', terminar);
      video.removeEventListener('error', alError);
    },
    get terminado() { return fin || video.ended; },
  };
  return api;
}
