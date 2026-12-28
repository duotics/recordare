// Música de fondo: sin repetir, con fundido entre pistas, y se aparta cuando suena un video.
import { barajar } from './util.js';

const PASO = 100;

export function crearMusica({ puente, tiempos, azar = Math.random }) {
  let conf = { activa: false, volumen: 0.4, aleatoria: true, bajarConVideo: true, carpeta: null };
  let lista = [];
  let cargada; // carpeta de la que salió la lista
  let bolsa = [];
  let actual = null; // { audio, pista, nivel, avance, ultimo }
  const salientes = new Set();
  const rotas = new Set();
  let pausada = false;
  let muda = false;
  let videoSonando = false;
  let atenuacion = 1;
  let reloj = 0;
  let mirado = 0;
  let version = 0;
  let destruida = false;

  const debeSonar = () => conf.activa && !pausada && !destruida;

  function siguientePista() {
    const sanas = lista.filter((p) => !rotas.has(p.id));
    if (!sanas.length) return null;
    bolsa = bolsa.filter((p) => !rotas.has(p.id));
    if (!bolsa.length) {
      bolsa = conf.aleatoria ? barajar(sanas, azar) : [...sanas];
      if (bolsa.length > 1 && bolsa[0].id === actual?.pista.id) bolsa.push(bolsa.shift());
    }
    return bolsa.shift();
  }

  function soltar(voz) {
    salientes.delete(voz);
    voz.audio.pause();
    voz.audio.removeAttribute('src');
    voz.audio.load();
  }

  function volumen(voz) {
    voz.audio.volume = muda ? 0 : Math.min(1, Math.max(0, conf.volumen * atenuacion * voz.nivel));
  }

  function romper(voz) {
    if (voz !== actual) return soltar(voz);
    rotas.add(voz.pista.id);
    actual = null;
    soltar(voz);
    tocar();
  }

  function tocar() {
    if (!debeSonar()) return;
    const pista = siguientePista();
    if (!pista) return; // todas rotas o carpeta vacía: silencio
    if (actual) salientes.add(actual);
    const audio = new Audio();
    const voz = { audio, pista, nivel: 0, avance: performance.now(), ultimo: -1 };
    actual = voz;
    audio.preload = 'auto';
    audio.addEventListener('error', () => { if (audio.getAttribute('src')) romper(voz); });
    audio.addEventListener('ended', () => { if (voz === actual) tocar(); });
    audio.src = pista.url;
    volumen(voz);
    arrancar(voz);
    reloj ||= setInterval(latido, PASO);
  }

  function arrancar(voz) {
    voz.avance = mirado = performance.now();
    voz.audio.play().catch((e) => { if (e.name === 'NotSupportedError') romper(voz); });
  }

  function latido() {
    const ahora = performance.now();
    const paso = PASO / tiempos.fundidoMusica;
    const meta = videoSonando && conf.bajarConVideo ? 0.15 : 1;
    atenuacion += Math.sign(meta - atenuacion) * Math.min(Math.abs(meta - atenuacion), 0.12);
    for (const voz of salientes) {
      voz.nivel -= paso;
      if (voz.nivel <= 0) soltar(voz); else volumen(voz);
    }
    const voz = actual;
    if (!voz) return;
    voz.nivel = Math.min(1, voz.nivel + paso);
    volumen(voz);
    const { currentTime: t, duration: d } = voz.audio;
    // tras suspender el equipo el reloj salta: la pista no está rota
    if (ahora - mirado > tiempos.videoSinDatos / 3) voz.avance = ahora;
    mirado = ahora;
    if (t !== voz.ultimo) { voz.ultimo = t; voz.avance = ahora; }
    else if (ahora - voz.avance > tiempos.videoSinDatos) return romper(voz);
    // empalme: la siguiente entra antes de que esta acabe
    const cola = tiempos.fundidoMusica / 1000;
    if (lista.length - rotas.size > 1 && Number.isFinite(d) && d > cola * 2 && d - t <= cola) tocar();
  }

  function detener() {
    clearInterval(reloj);
    reloj = 0;
    for (const voz of [...salientes]) soltar(voz);
    actual?.audio.pause();
  }

  async function revisar() {
    const v = ++version;
    if (!debeSonar()) return detener();
    if (cargada !== conf.carpeta) {
      const nueva = await puente.musica.lista().catch(() => []);
      if (v !== version || !debeSonar()) return;
      cargada = conf.carpeta;
      lista = nueva;
      bolsa = [];
      rotas.clear();
      if (actual) { soltar(actual); actual = null; }
    }
    if (!actual) return tocar();
    arrancar(actual);
    reloj ||= setInterval(latido, PASO);
  }

  return {
    aplicar(nueva) {
      conf = { ...nueva };
      if (actual) volumen(actual);
      revisar();
    },
    pausar(valor) {
      if (pausada === valor) return;
      pausada = valor;
      revisar();
    },
    silenciar(valor) {
      muda = valor;
      for (const voz of [actual, ...salientes]) if (voz) volumen(voz);
    },
    atenuar(valor) { videoSonando = valor; },
    get activa() { return conf.activa; },
    destruir() {
      destruida = true;
      detener();
      if (actual) soltar(actual);
      actual = null;
    },
    estado: () => ({
      activa: conf.activa, pista: actual?.pista.id ?? null, sonando: Boolean(actual && !actual.audio.paused),
      volumen: actual?.audio.volume ?? 0, rotas: [...rotas], voces: (actual ? 1 : 0) + salientes.size,
    }),
  };
}
