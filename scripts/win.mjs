// Lleva el código de WSL a Windows y lo ejecuta allí. Uso: node scripts/win.mjs abrir|pruebas|captura|instalador
// Destino: %LOCALAPPDATA%\<carpeta del repo>-dev (carpeta propia de este guion; se puede borrar sin perder nada).
import { execFileSync, spawnSync } from 'node:child_process'; import crypto from 'node:crypto'; import fs from 'node:fs'; import path from 'node:path';
const accion = process.argv[2] ?? 'abrir'; const RAIZ = path.resolve(import.meta.dirname, '..');
const cmd = (o, cwd = '/mnt/c', opciones = {}) => spawnSync('cmd.exe', ['/d', '/c', o], { cwd, stdio: 'inherit', ...opciones });
const local = execFileSync('cmd.exe', ['/d', '/c', 'echo %LOCALAPPDATA%'], { cwd: '/mnt/c', stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
const destinoWin = `${local}\\${path.basename(RAIZ)}-dev`; const destino = execFileSync('wslpath', ['-u', destinoWin]).toString().trim();
if (spawnSync(process.execPath, [path.join(RAIZ, 'scripts', 'ffmpeg.mjs')], { stdio: 'inherit' }).status) process.exit(1);
fs.mkdirSync(destino, { recursive: true });
const r = spawnSync('rsync', ['-rt', '--delete', '--exclude=node_modules', '--exclude=.git', '--exclude=dist', '--exclude=datos-*', '--exclude=.instalado', '--exclude=capturas', `${RAIZ}/`, `${destino}/`], { stdio: 'inherit' });
if (r.status) process.exit(r.status);
const huella = crypto.createHash('sha1').update(fs.readFileSync(path.join(RAIZ, 'package-lock.json'))).digest('hex'); const marca = path.join(destino, '.instalado');
if (!fs.existsSync(marca) || fs.readFileSync(marca, 'utf8') !== huella) {
  if (cmd('npm ci --no-audit --no-fund && node node_modules\\electron\\install.js', destino).status) process.exit(1);
  fs.writeFileSync(marca, huella);
}
const muestras = process.argv.find((a) => a.startsWith('--muestras='))?.slice(11);
if (muestras) spawnSync('rsync', ['-rt', '--delete', `${path.resolve(muestras)}/`, `${destino}/datos-muestras/`], { stdio: 'inherit' });
const ordenes = { pruebas: 'node --test --test-concurrency=4 --test-reporter=tap test/nucleo/*.test.js test/principal/*.test.js', abrir: 'node_modules\\electron\\dist\\electron.exe .', captura: `node scripts\\prueba-windows.mjs ${process.argv.slice(3).join(' ')}`, instalador: 'node_modules\\.bin\\electron-builder.cmd --win --x64 --publish never' };
if (!ordenes[accion]) { console.error('Usa: abrir | pruebas | captura | instalador'); process.exit(2); }
let s;
if (accion === 'pruebas') { // cero pruebas corridas también es un fallo
  const r = cmd(ordenes.pruebas, destino, { stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 1 << 28 }); const salida = r.stdout.toString(); process.stdout.write(salida);
  s = r.status || (/^# pass [1-9]/m.test(salida) ? 0 : 1);
} else s = cmd(ordenes[accion], destino).status ?? 1;
if (accion === 'instalador' && s === 0) {
  fs.mkdirSync(path.join(RAIZ, 'dist'), { recursive: true });
  for (const f of fs.readdirSync(path.join(RAIZ, 'dist'))) if (/-Setup-.*\.exe$/.test(f)) fs.rmSync(path.join(RAIZ, 'dist', f)); // que no quede uno de otra versión
  for (const f of fs.readdirSync(path.join(destino, 'dist')).filter((f) => /Setup.*\.exe$/.test(f))) { fs.copyFileSync(path.join(destino, 'dist', f), path.join(RAIZ, 'dist', f)); console.log(`dist/${f}`); }
}
if (accion === 'captura') { fs.rmSync(path.join(RAIZ, 'capturas'), { recursive: true, force: true }); fs.cpSync(path.join(destino, 'capturas'), path.join(RAIZ, 'capturas'), { recursive: true }); }
process.exit(s);
