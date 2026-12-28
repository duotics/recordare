// Une las piezas: asistente la primera vez, presentación siempre, ajustes al mantener presionado.
import { crearPresentacion } from './presentacion/index.js';
import { abrirAjustes, abrirAsistente } from './paneles/index.js';

const puente = window.recordare;
const $ = (id) => document.getElementById(id);
const capa = $('paneles');
const numero = new Intl.NumberFormat('es');
let presentacion = null, panelAbierto = false, escaneando = null, sinContenido = false;

function pintarAviso() {
  $('aviso').hidden = !sinContenido;
  if (!sinContenido) return;
  $('aviso-titulo').textContent = escaneando ? 'Buscando tus fotos' : 'No hay fotos para mostrar';
  $('aviso-texto').textContent = escaneando
    ? `${numero.format(escaneando.encontradas)} encontradas`
    : sinContenido === 'fin' ? 'Ya viste todas las de esta vuelta. Activa «Repetir» o empieza otra vuelta en la bitácora.'
      : 'Revisa que las carpetas elegidas estén conectadas y tengan fotos o videos.';
  $('aviso-boton').hidden = Boolean(escaneando);
  $('aviso-boton').textContent = sinContenido === 'fin' ? 'Abrir la bitácora' : 'Elegir carpetas';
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
  pintarAviso();
  if (p.encontradas > 0) reintentar();
});
$('aviso-boton').addEventListener('click', () => configurar(sinContenido === 'fin' ? 'bitacora' : 'carpetas'));

let ajustes = await puente.ajustes.leer();
if (!ajustes.configurado) ajustes = await abrirAsistente(capa, { puente, ajustes });

presentacion = crearPresentacion($('presentacion'), {
  puente, ajustes,
  alConfigurar: () => configurar(),
  alSinContenido: (motivo) => { sinContenido = motivo || 'vacio'; pintarAviso(); },
});
// La primera escena que aparece retira el aviso.
new MutationObserver(() => {
  if (sinContenido && $('presentacion').querySelector('img, video')) { sinContenido = false; pintarAviso(); }
}).observe($('presentacion'), { childList: true, subtree: true });
puente.ajustes.alCambiar((nuevos) => { presentacion.aplicarAjustes(nuevos); if (sinContenido) reintentar(); });
presentacion.iniciar();
