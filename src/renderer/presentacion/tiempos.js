// Todos los plazos de la presentación, en milisegundos. Las pruebas los acortan.
export const TIEMPOS = Object.freeze({
  segundo: 1000, // cuánto dura un «segundo» de los ajustes
  minimoVista: 2000, // menos que esto en pantalla no cuenta como vista
  transicion: 1100,
  fotoLimite: 15000,
  videoSinDatos: 15000,
  videoDetenido: 10000,
  esperaInicial: 2000, // reintento cuando no hay nada; se duplica hasta esperaMaxima
  esperaMaxima: 60000,
  ocultarControles: 3000,
  controlesAlAbrir: 5000,
  sostener: 900,
  deshacer: 6000,
  fundidoMusica: 2500,
  moverDatos: 60000,
});
