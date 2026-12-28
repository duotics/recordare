// Dibuja recursos/icono.svg a PNG (1024) con el Chromium de pruebas. El .ico lo arma icono.py.
import fs from 'node:fs'; import { abrirBanco } from '../test/apoyo/banco.mjs';
const b = await abrirBanco({ ancho: 1024, alto: 1024 });
await b.pagina.setContent(`<style>*{margin:0}svg{display:block;width:1024px;height:1024px}</style>${fs.readFileSync('recursos/icono.svg', 'utf8')}`);
await b.pagina.screenshot({ path: 'recursos/icono.png', omitBackground: true }); await b.cerrar();
