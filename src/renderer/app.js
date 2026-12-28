// Une las piezas: asistente la primera vez, presentación siempre, ajustes al mantener presionado.
import { crearPresentacion } from './presentacion/index.js';
import { abrirAjustes, abrirAsistente } from './paneles/index.js';

const puente = window.recordare;
const $ = (id) => document.getElementById(id);
const capa = $('paneles');
const numero = new Intl.NumberFormat('es');
let presentacion = null, panelAbierto = false, escaneando = null, sinContenido = false;
let convirtiendo = 0, relojCopias = 0;
let desde = Date.now(); // al abrir, o al terminar una búsqueda que sí encontró archivos: aún no se sabe si falta algo

function pintarAviso() {
  $('aviso').hidden = !sinContenido;
  if (!sinContenido) return;
  const preparando = !escaneando && convirtiendo > 0;
  const cargando = !escaneando && !preparando && sinContenido === 'vacio' && Date.now() - desde < 4000;
  $('aviso-titulo').textContent = escaneando ? 'Buscando tus fotos' : preparando ? 'Preparando tus videos…' : cargando ? 'Un momento…' : 'No hay fotos para mostrar';
  $('aviso-texto').textContent = escaneando
    ? `${numero.format(escaneando.encontradas)} encontradas`
    : preparando ? 'Algunos formatos necesitan una copia para verse. Aparecerán solos.'
    : cargando ? 'Preparando tu presentación.'
    : sinContenido === 'fin' ? 'Ya viste todas las de esta vuelta. Activa «Repetir» o empieza otra vuelta en la bitácora.'
      : 'Revisa que las carpetas elegidas estén conectadas y tengan fotos o videos.';
  $('aviso-boton').hidden = Boolean(escaneando) || preparando || cargando;
  $('aviso-boton').textContent = sinContenido === 'fin' ? 'Abrir la bitácora' : 'Elegir carpetas';
}

// Mientras no hay nada en pantalla: si es porque se están preparando copias, decirlo, y probar en cuanto termine alguna.
async function mirarCopias() {
  clearTimeout(relojCopias);
  if (!sinContenido) { convirtiendo = 0; return; }
  const antes = convirtiendo;
  convirtiendo = (await puente.biblioteca.estadisticas().catch(() => null))?.convirtiendo ?? 0;
  pintarAviso();
  if (convirtiendo < antes) reintentar();
  // las copias pueden empezar después del aviso (p. ej. al terminar el primer escaneo)
  if (sinContenido) relojCopias = setTimeout(mirarCopias, 1500);
}

async function configurar(seccion) {
  if (panelAbierto) return;
  panelAbierto = true;
  try { await abrirAjustes(capa, { puente, ajustes: await puente.ajustes.leer(), seccion }); } finally { panelAbierto = false; }
  // Desde el panel se puede empezar otra vuelta o reintentar archivos: probar ya, sin esperar al reintento.
  ultimoReintento = 0;
  reintentar();
}

let ultimoReintento = 0;
function reintentar() {
  if (!sinContenido || !presentacion || Date.now() - ultimoReintento < 700) return;
  ultimoReintento = Date.now();
  presentacion.iniciar();
}

puente.biblioteca.alProgreso((p) => {
  escaneando = p.activo ? p : null;
  if (!p.activo && p.encontradas > 0) desde = Date.now();
  pintarAviso();
  if (p.encontradas > 0) reintentar();
});
$('aviso-boton').addEventListener('click', () => configurar(sinContenido === 'fin' ? 'bitacora' : 'carpetas'));

let ajustes = await puente.ajustes.leer();
if (!ajustes.configurado) ajustes = await abrirAsistente(capa, { puente, ajustes });

presentacion = crearPresentacion($('presentacion'), {
  puente, ajustes,
  alConfigurar: () => configurar(),
  alSinContenido: (motivo) => { sinContenido = motivo || 'vacio'; pintarAviso(); mirarCopias(); },
});
// La primera escena que aparece retira el aviso.
new MutationObserver(() => {
  if (sinContenido && $('presentacion').querySelector('img, video')) { sinContenido = false; pintarAviso(); }
}).observe($('presentacion'), { childList: true, subtree: true });
puente.ajustes.alCambiar((nuevos) => { presentacion.aplicarAjustes(nuevos); if (sinContenido) reintentar(); });
presentacion.iniciar();
