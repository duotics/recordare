// Puente falso para probar la interfaz en un navegador, sin Electron. Cumple docs/contratos.md.
// Todo lo que la interfaz pide queda en window.registro para poder comprobarlo.
import { AJUSTES_BASE, mezclarAjustes, normalizarAjustes } from '/src/shared/ajustes-base.js';

const espera = (ms) => new Promise((r) => setTimeout(r, ms));
export async function crearPuenteFalso({ ajustes = {}, vacio = false, soloDanados = false } = {}) {
  const datos = await (await fetch('/api/biblioteca')).json();
  let elementos = vacio ? [] : datos.elementos.filter((e) => !soloDanados || e.carpeta === 'Danados');
  let actuales = normalizarAjustes({ ...AJUSTES_BASE, ...ajustes });
  const registro = (window.registro = { vistas: [], problemas: [], guardados: [], marcas: [], abiertas: [], otros: [] });
  const oyentes = { ajustes: new Set(), progreso: new Set(), ventana: new Set() };
  const oir = (k) => (cb) => (oyentes[k].add(cb), () => oyentes[k].delete(cb));
  const avisar = (k, v) => oyentes[k].forEach((cb) => cb(v));
  const porId = (id) => elementos.find((e) => e.id === id);
  const apartados = new Map(); let turno = 0; let completa = false;
  const activos = () => elementos.filter((e) => !apartados.has(e.id) && !e.oculta && (e.tipo === 'foto' ? actuales.tipos.fotos : actuales.tipos.videos));
  return {
    ajustes: {
      leer: async () => structuredClone(actuales),
      guardar: async (c) => { actuales = mezclarAjustes(actuales, c); registro.guardados.push(c); avisar('ajustes', structuredClone(actuales)); return structuredClone(actuales); },
      alCambiar: oir('ajustes'),
    },
    carpetas: {
      elegir: async ({ multiple } = {}) => (registro.otros.push('elegir'), multiple ? ['C:\\Users\\ana\\Pictures\\Viajes', 'D:\\Fotos familia'] : ['C:\\Users\\ana\\Music\\Tranquila']),
      sugeridas: async () => [{ nombre: 'Imágenes', ruta: 'C:\\Users\\ana\\Pictures' }, { nombre: 'Videos', ruta: 'C:\\Users\\ana\\Videos' }, { nombre: 'Música', ruta: 'C:\\Users\\ana\\Music' }],
    },
    biblioteca: {
      escanear: async () => {
        const ini = performance.now();
        for (let n = 0; n <= 12480; n += 1040) { avisar('progreso', { activo: true, encontradas: n, carpeta: 'Playa 2024' }); await espera(90); }
        const resumen = { total: 12480, nuevas: 12480, cambiadas: 0, quitadas: 0, errores: 3, cancelado: false, ms: performance.now() - ini };
        avisar('progreso', { activo: false, encontradas: 12480, carpeta: '', resumen }); return resumen;
      },
      alProgreso: oir('progreso'),
      estadisticas: async () => ({ total: 12480, fotos: 11902, videos: 578, vistas: 3120, nuncaVistas: 9360, favoritas: 41, ocultas: 7, problematicos: apartados.size || 9,
        vuelta: { numero: 1, mostradas: 3120, pendientes: 9360 }, sincronizada: { en: new Date(Date.now() - 12 * 60e3).toISOString(), nuevas: 3 },
        porDia: Array.from({ length: 30 }, (_, i) => ({ dia: new Date(Date.now() - (29 - i) * 864e5).toISOString().slice(0, 10), vistas: [0, 40, 180, 95, 260, 12, 0][i % 7] })) }),
      recientes: async (n) => elementos.slice(0, n).map((e, i) => ({ ...e, vistaEn: new Date(Date.now() - i * 9e5).toISOString() })),
      ocultas: async (n) => elementos.slice(5, 9).slice(0, n),
      problematicos: async (n) => elementos.filter((e) => e.carpeta === 'Danados').slice(0, n).map((e, i) => ({ ...e, motivo: ['danado', 'formato', 'tiempo'][i % 3], detalle: 'No se pudo decodificar', desde: new Date().toISOString(), intentos: 1 + (i % 3) })),
      reintentar: async (ids) => (registro.otros.push(['reintentar', ids]), ids === 'todos' ? 9 : ids.length),
      marcar: async (id, c) => (registro.marcas.push([id, c]), Object.assign(porId(id), c)),
      abrirUbicacion: async (id) => void registro.abiertas.push(id),
      reiniciarVuelta: async () => void registro.otros.push('reiniciarVuelta'),
      borrarHistorial: async () => void registro.otros.push('borrarHistorial'),
    },
    presentacion: {
      siguientes: async (n, evitar = []) => { const a = activos().filter((e) => !evitar.includes(e.id)); if (!a.length) return []; const r = []; for (let i = 0; i < Math.min(n, a.length); i++) r.push(structuredClone(a[turno++ % a.length])); return [...new Map(r.map((e) => [e.id, e])).values()]; },
      preparar: async (id) => (await espera(15), structuredClone(porId(id) ?? null)),
      vista: async (v) => void registro.vistas.push({ ...v, en: performance.now() }),
      problema: async (p) => { registro.problemas.push({ ...p, nombre: porId(p.id)?.nombre }); if (p.motivo !== 'sin-acceso') apartados.set(p.id, p); },
    },
    musica: { lista: async () => datos.musica },
    ventana: { estado: async () => ({ completa, maximizada: false }), completa: async (v) => { completa = v ?? !completa; avisar('ventana', { completa, maximizada: false }); return completa; }, minimizar: async () => {}, cerrar: async () => void registro.otros.push('cerrar'), alCambiar: oir('ventana') },
    app: { info: async () => ({ version: '0.2.1' }), abrir: async (cual) => void registro.otros.push(['abrir', cual]) },
  };
}
