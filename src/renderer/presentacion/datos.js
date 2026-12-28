// Insignia «Nueva», fecha, carpeta y reloj, discretos. Cambian de sitio unos píxeles para no marcar pantallas OLED.
import { crear, fechaLegible } from './util.js';

export function crearDatos(raiz, { tiempos, azar = Math.random }) {
  const pie = crear('div', 'pr-datos');
  const insignia = crear('div', 'pr-nueva');
  const fecha = crear('div', 'pr-datos__fecha');
  const carpeta = crear('div', 'pr-datos__carpeta');
  const reloj = crear('div', 'pr-reloj');
  pie.append(insignia, fecha, carpeta);
  raiz.append(pie, reloj);

  let ajustes = { fecha: false, carpeta: false, reloj: false, nueva: false };
  let cuantas = { nuevas: 0, juntas: 1 };
  let elemento = null;
  let plantilla = '';

  function pintar() {
    const f = ajustes.fecha && plantilla !== 'polaroid' ? fechaLegible(elemento?.tomada) : ''; // la polaroid ya la lleva escrita
    const c = ajustes.carpeta ? elemento?.carpeta ?? '' : '';
    const { nuevas, juntas } = cuantas;
    insignia.hidden = !ajustes.nueva || !nuevas;
    insignia.textContent = juntas > 1 ? `${nuevas} ${nuevas === 1 ? 'nueva' : 'nuevas'}` : elemento?.tipo === 'video' ? 'Nuevo' : 'Nueva';
    fecha.textContent = f;
    carpeta.textContent = c;
    fecha.hidden = !f;
    carpeta.hidden = !c;
    pie.hidden = !f && !c && insignia.hidden;
    reloj.hidden = !ajustes.reloj || !elemento;
    hora();
  }
  function hora() {
    if (reloj.hidden) return;
    const d = new Date();
    const t = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
    if (reloj.textContent !== t) reloj.textContent = t;
  }
  function mover() {
    for (const el of [pie, reloj]) el.style.translate = `${Math.round((azar() - 0.5) * 16)}px ${Math.round((azar() - 0.5) * 16)}px`;
  }
  const cadaRato = setInterval(hora, 5000);
  const desplazar = setInterval(mover, tiempos.moverDatos);
  pintar();

  return {
    poner(nuevo, nombre = '', { nuevas = 0, juntas = 1 } = {}) { elemento = nuevo; plantilla = nombre; cuantas = { nuevas, juntas }; pintar(); },
    aplicar(nuevos) { ajustes = nuevos; pintar(); },
    destruir() {
      clearInterval(cadaRato);
      clearInterval(desplazar);
      pie.remove();
      reloj.remove();
    },
  };
}
