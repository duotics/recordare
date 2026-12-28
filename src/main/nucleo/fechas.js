// Fechas en hora local y sin zona: 'AAAA-MM-DDTHH:MM:SS'.
const dos = (n) => String(n).padStart(2, '0');
export const diaLocal = (d) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
export const fechaLocal = (d) => `${diaLocal(d)}T${dos(d.getHours())}:${dos(d.getMinutes())}:${dos(d.getSeconds())}`;

/** null si no es una fecha real y creíble. */
export function componer(anio, mes, dia, hora, min, seg, ahora) {
  const [a, m, d, h, mi, s] = [anio, mes, dia, hora, min, seg].map(Number);
  const f = new Date(a, m - 1, d, 12);
  if (a < 1970 || f.getFullYear() !== a || f.getMonth() !== m - 1 || f.getDate() !== d) return null;
  if (!(h < 24 && mi < 60 && s < 60)) return null;
  if (f.getTime() > ahora.getTime() + 2 * 864e5) return null;
  return `${a}-${dos(m)}-${dos(d)}T${dos(h)}:${dos(mi)}:${dos(s)}`;
}

const EN_NOMBRE = /(?<!\d)((?:19|20)\d\d)([-_.]?)(0[1-9]|1[0-2])\2(0[1-9]|[12]\d|3[01])(?:(?:\s+at\s+|[ _.T-])?([01]\d|2[0-3])([-_.:h]?)([0-5]\d)\6([0-5]\d)(?:\d{3})?)?(?!\d)/gi;

export function fechaDeNombre(nombre, ahora) {
  for (const m of nombre.matchAll(EN_NOMBRE)) {
    const f = componer(m[1], m[3], m[4], m[5] ?? 12, m[7] ?? 0, m[8] ?? 0, ahora);
    if (f) return f;
  }
  return null;
}

/** 'AAAA:MM:DD HH:MM:SS' tal como viene en el EXIF. */
export function fechaDeExif(valor, ahora) {
  const m = typeof valor === 'string' && /^(\d{4})\D(\d\d)\D(\d\d)\D(\d\d)\D(\d\d)\D(\d\d)/.exec(valor);
  return m ? componer(...m.slice(1), ahora) : null;
}

export function fechaProvisional(nombre, mtime, ahora) {
  const deNombre = fechaDeNombre(nombre, ahora);
  if (deNombre) return deNombre;
  const d = new Date(mtime);
  return mtime > 0 && d.getFullYear() <= 9999 ? fechaLocal(d) : '';
}
