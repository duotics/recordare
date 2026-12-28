// La bitácora: SQLite en modo WAL. Si el archivo está dañado, se aparta y se empieza otro.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fechaDeNombre, fechaLocal } from './fechas.js';

// Invariantes: turno >= vuelta actual (pendiente si turno < vuelta+1) y paso >= pase actual (pendiente si paso = pase).
const MIGRACIONES = [`
  CREATE TABLE archivos (
    id INTEGER PRIMARY KEY,
    ruta TEXT NOT NULL,
    clave TEXT NOT NULL UNIQUE,
    dir TEXT NOT NULL,
    nombre TEXT NOT NULL,
    carpeta TEXT NOT NULL,
    tipo TEXT NOT NULL,
    tamano INTEGER NOT NULL,
    mtime INTEGER NOT NULL,
    tomada TEXT NOT NULL DEFAULT '',
    ancho INTEGER, alto INTEGER,
    mime TEXT, convertido TEXT,
    favorita INTEGER NOT NULL DEFAULT 0,
    oculta INTEGER NOT NULL DEFAULT 0,
    vistas INTEGER NOT NULL DEFAULT 0,
    ultima_vista TEXT,
    presente INTEGER NOT NULL DEFAULT 1,
    activo INTEGER NOT NULL DEFAULT 1,
    apartado TEXT, detalle TEXT, desde TEXT,
    intentos INTEGER NOT NULL DEFAULT 0,
    espera INTEGER,
    turno REAL NOT NULL,
    paso INTEGER NOT NULL,
    extra INTEGER NOT NULL DEFAULT 0,
    listo INTEGER NOT NULL DEFAULT 1,  -- se puede mostrar (lo mantiene el disparador)
    nueva INTEGER NOT NULL DEFAULT 1,  -- nunca vista (ídem); columnas reales para que los conteos salgan del índice
    mmdd TEXT GENERATED ALWAYS AS (substr(tomada, 6, 5)) VIRTUAL
  );
  CREATE TRIGGER al_cambiar_estado AFTER UPDATE OF presente, activo, oculta, apartado, espera, vistas ON archivos BEGIN
    UPDATE archivos SET listo = (presente = 1 AND activo = 1 AND oculta = 0 AND apartado IS NULL AND espera IS NULL),
      nueva = (vistas = 0) WHERE id = NEW.id;
  END;
  CREATE INDEX i_turno ON archivos (listo, tipo, turno);
  CREATE INDEX i_nueva_turno ON archivos (listo, tipo, nueva, turno);
  CREATE INDEX i_nueva_fecha ON archivos (listo, tipo, nueva, tomada);
  CREATE INDEX i_paso ON archivos (listo, tipo, paso, tomada, nombre);
  CREATE INDEX i_mmdd ON archivos (listo, tipo, mmdd);
  CREATE INDEX i_favorita ON archivos (listo, tipo, extra) WHERE favorita = 1;
  CREATE INDEX i_dir ON archivos (dir);
  CREATE INDEX i_espera ON archivos (espera) WHERE espera IS NOT NULL;
  CREATE INDEX i_apartado ON archivos (desde) WHERE apartado IS NOT NULL;
  CREATE INDEX i_oculta ON archivos (nombre) WHERE oculta = 1;

  CREATE TABLE historial (
    id INTEGER PRIMARY KEY,
    archivo INTEGER NOT NULL,
    sesion TEXT,
    en TEXT NOT NULL,
    dia TEXT NOT NULL,
    duracion INTEGER,
    completa INTEGER,
    plantilla TEXT
  );
  CREATE INDEX i_historial_dia ON historial (dia);

  CREATE TABLE estado (clave TEXT PRIMARY KEY, valor TEXT NOT NULL);
`, marcarFechasFiables, `
  -- 3. «llegada»: cuándo apareció en una carpeta que ya se conocía; NULL = venía con ella. De aquí sale la insignia «Nueva».
  ALTER TABLE archivos ADD COLUMN llegada INTEGER;
  CREATE INDEX i_llegada ON archivos (tipo, llegada) WHERE llegada IS NOT NULL AND vistas = 0 AND listo = 1;
  CREATE INDEX i_igual ON archivos (nombre, tamano);
  `,
  // 4: videos convertidos («receta» = qué hubo que rehacer), los que esperan su copia y los que no son para mostrar («vivo»: Live Photo o ni siquiera un video).
  `
  ALTER TABLE archivos ADD COLUMN receta TEXT;
  ALTER TABLE archivos ADD COLUMN convirtiendo INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE archivos ADD COLUMN vivo INTEGER NOT NULL DEFAULT 0;
  DROP TRIGGER IF EXISTS al_cambiar_estado;
  CREATE TRIGGER al_cambiar_estado AFTER UPDATE OF presente, activo, oculta, apartado, espera, vistas, convirtiendo, vivo ON archivos BEGIN
    UPDATE archivos SET listo = (presente = 1 AND activo = 1 AND oculta = 0 AND apartado IS NULL AND espera IS NULL AND convirtiendo = 0 AND vivo = 0),
      nueva = (vistas = 0) WHERE id = NEW.id;
  END;
  CREATE TRIGGER al_cambiar_archivo AFTER UPDATE OF tamano, mtime ON archivos WHEN NEW.tamano <> OLD.tamano OR NEW.mtime <> OLD.mtime BEGIN
    UPDATE archivos SET receta = NULL, convirtiendo = 0, vivo = 0 WHERE id = NEW.id;
  END;
  CREATE INDEX i_convirtiendo ON archivos (turno) WHERE convirtiendo = 1;
  `];

// «fechada» = «tomada» viene del EXIF o del nombre; si no, es la de modificación y solo sirve para ordenar.
// Con DEFAULT para que la versión 0.1.0 pueda seguir insertando sobre esta base.
function marcarFechasFiables(bd, ahora) {
  bd.exec('ALTER TABLE archivos ADD COLUMN fechada INTEGER NOT NULL DEFAULT 0');
  const marcar = bd.prepare('UPDATE archivos SET fechada = 1 WHERE id = ?');
  // La versión 1 no guardó el origen: si no coincide con la de modificación, vino del EXIF.
  for (const f of bd.prepare("SELECT id, nombre, mtime, tomada FROM archivos WHERE tomada <> ''").all()) {
    if (f.tomada !== fechaLocal(new Date(f.mtime)) || f.tomada === fechaDeNombre(f.nombre, ahora)) marcar.run(f.id);
  }
  // Las HEIC dudosas se vuelven a convertir: solo así se relee su EXIF.
  bd.exec('UPDATE archivos SET convertido = NULL WHERE fechada = 0 AND convertido IS NOT NULL');
}

function migrar(bd, ahora) {
  const { user_version: version } = bd.prepare('PRAGMA user_version').get();
  for (let v = version; v < MIGRACIONES.length; v++) {
    const paso = MIGRACIONES[v];
    bd.exec('BEGIN');
    try {
      if (typeof paso === 'function') paso(bd, ahora); else bd.exec(paso);
      bd.exec(`PRAGMA user_version = ${v + 1}; COMMIT;`);
    } catch (e) {
      bd.exec('ROLLBACK');
      throw e;
    }
  }
}

function abrir(ruta, ahora) {
  const bd = new DatabaseSync(ruta);
  try {
    bd.exec('PRAGMA busy_timeout = 3000; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;');
    if (bd.prepare('PRAGMA quick_check(1)').get().quick_check !== 'ok') throw Object.assign(new Error('Base dañada'), { errcode: 11 });
    migrar(bd, ahora);
    return bd;
  } catch (e) {
    try { bd.close(); } catch { /* ya no importa */ }
    throw e;
  }
}

const estaDanada = (e) => [11, 26].includes(e.errcode & 0xff); // SQLITE_CORRUPT, SQLITE_NOTADB

export function abrirBd(ruta, ahora) {
  if (ruta !== ':memory:') fs.mkdirSync(path.dirname(ruta), { recursive: true });
  try {
    return abrir(ruta, ahora());
  } catch (e) {
    if (!estaDanada(e)) throw e;
    const sello = ahora().toISOString().replace(/[:.]/g, '-');
    for (const cola of ['', '-wal', '-shm']) {
      if (fs.existsSync(ruta + cola)) fs.renameSync(ruta + cola, `${ruta}.danada-${sello}${cola}`);
    }
    return abrir(ruta, ahora());
  }
}

/** Envoltorio común: consultas preparadas una sola vez, transacciones y los contadores de vuelta y pase. */
export function crearAlmacen(bd) {
  const preparadas = new Map();
  const q = (sql) => preparadas.get(sql) ?? preparadas.set(sql, bd.prepare(sql)).get(sql);
  const leer = (clave, defecto) => q('SELECT valor FROM estado WHERE clave = ?').get(clave)?.valor ?? defecto;
  const escribir = (clave, valor) => q('INSERT INTO estado (clave, valor) VALUES (?, ?) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor').run(clave, String(valor));
  let dentro = false;
  // Nunca puede haber un await dentro: la conexión es una sola.
  const tx = (fn) => {
    if (dentro) return fn();
    bd.exec('BEGIN');
    dentro = true;
    try {
      const r = fn();
      bd.exec('COMMIT');
      return r;
    } catch (e) {
      bd.exec('ROLLBACK');
      throw e;
    } finally {
      dentro = false;
    }
  };
  const vuelta = () => Number(leer('vuelta', 1));
  const pase = () => Number(leer('pase', 1));
  const avanzarVuelta = () => tx(() => {
    const v = vuelta() + 1;
    escribir('vuelta', v);
    q('UPDATE archivos SET turno = ? + (turno - CAST(turno AS INTEGER)) WHERE turno < ?').run(v, v);
  });
  const avanzarPase = () => tx(() => {
    const p = pase() + 1;
    escribir('pase', p);
    q('UPDATE archivos SET paso = ? WHERE paso < ?').run(p, p);
  });
  return { bd, q, tx, leer, escribir, vuelta, pase, avanzarVuelta, avanzarPase };
}
