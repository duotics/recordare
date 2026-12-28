// Codificador JPEG base (4:2:0, tablas estándar) para las fotos HEIC convertidas; libheif no trae uno.
const ZIGZAG = [0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28,
  35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63];
const BASE_Y = [16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62,
  18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99];
const BASE_C = [17, 18, 24, 47, 99, 99, 99, 99, 18, 21, 26, 66, 99, 99, 99, 99, 24, 26, 56, 99, 99, 99, 99, 99, 47, 66, ...Array(38).fill(99)];

const hex = (s) => s.match(/../g).map((x) => parseInt(x, 16));
const HUFF = {
  dcY: { cuentas: [0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0], valores: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
  dcC: { cuentas: [0, 3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0], valores: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
  acY: { cuentas: [0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 125], valores: hex(
    '01020300041105122131410613516107227114328191a1082342b1c11552d1f02433627282090a161718191a25262728292a3435363738393a434445464748494a535455565758595a636465666768696a737475767778797a838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae1e2e3e4e5e6e7e8e9eaf1f2f3f4f5f6f7f8f9fa') },
  acC: { cuentas: [0, 2, 1, 2, 4, 4, 3, 4, 7, 5, 4, 4, 0, 1, 2, 119], valores: hex(
    '000102031104052131061241510761711322328108144291a1b1c109233352f0156272d10a162434e125f11718191a262728292a35363738393a434445464748494a535455565758595a636465666768696a737475767778797a82838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae2e3e4e5e6e7e8e9eaf2f3f4f5f6f7f8f9fa') },
};
function codigos({ cuentas, valores }) {
  const t = [];
  let codigo = 0, k = 0;
  cuentas.forEach((n, i) => {
    for (let j = 0; j < n; j++) t[valores[k++]] = [codigo++, i + 1];
    codigo <<= 1;
  });
  return t;
}

const AAN = [1, 1.387039845, 1.306562965, 1.175875602, 1, 0.785694958, 0.5411961, 0.275899379];
function dct(d) {
  for (let pasada = 0; pasada < 2; pasada++) {
    const salto = pasada ? 8 : 1, linea = pasada ? 1 : 8;
    for (let n = 0; n < 8; n++) {
      const o = n * linea;
      const a0 = d[o], a1 = d[o + salto], a2 = d[o + 2 * salto], a3 = d[o + 3 * salto];
      const a4 = d[o + 4 * salto], a5 = d[o + 5 * salto], a6 = d[o + 6 * salto], a7 = d[o + 7 * salto];
      const t0 = a0 + a7, t7 = a0 - a7, t1 = a1 + a6, t6 = a1 - a6, t2 = a2 + a5, t5 = a2 - a5, t3 = a3 + a4, t4 = a3 - a4;
      let p0 = t0 + t3, p1 = t1 + t2, p2 = t1 - t2, p3 = t0 - t3;
      d[o] = p0 + p1;
      d[o + 4 * salto] = p0 - p1;
      const z1 = (p2 + p3) * 0.707106781;
      d[o + 2 * salto] = p3 + z1;
      d[o + 6 * salto] = p3 - z1;
      p0 = t4 + t5; p1 = t5 + t6; p2 = t6 + t7;
      const z5 = (p0 - p2) * 0.382683433;
      const z2 = 0.5411961 * p0 + z5, z4 = 1.306562965 * p2 + z5, z3 = p1 * 0.707106781;
      const z11 = t7 + z3, z13 = t7 - z3;
      d[o + 5 * salto] = z13 + z2;
      d[o + 3 * salto] = z13 - z2;
      d[o + salto] = z11 + z4;
      d[o + 7 * salto] = z11 - z4;
    }
  }
}

export function codificarJpeg(rgba, ancho, alto, calidad = 90) {
  const escala = calidad < 50 ? 5000 / calidad : 200 - 2 * calidad;
  const tabla = (base) => base.map((v) => Math.min(255, Math.max(1, Math.floor((v * escala + 50) / 100))));
  const qY = tabla(BASE_Y), qC = tabla(BASE_C);
  const divisores = (qt) => Float64Array.from(qt, (v, i) => 1 / (v * AAN[i >> 3] * AAN[i & 7] * 8));
  const dY = divisores(qY), dC = divisores(qC);
  const [dcY, dcC, acY, acC] = [HUFF.dcY, HUFF.dcC, HUFF.acY, HUFF.acC].map(codigos);

  let salida = Buffer.alloc(1 << 16), n = 0, acumulado = 0, bits = 0;
  const byte = (v) => {
    if (n === salida.length) salida = Buffer.concat([salida, Buffer.alloc(salida.length)]);
    salida[n++] = v;
  };
  const escribir = (codigo, largo) => {
    acumulado = (acumulado << largo) | codigo;
    bits += largo;
    while (bits >= 8) {
      const v = (acumulado >> (bits - 8)) & 0xff;
      byte(v);
      if (v === 0xff) byte(0);
      bits -= 8;
    }
    acumulado &= (1 << bits) - 1;
  };
  const segmento = (marca, datos) => [0xff, marca, (datos.length + 2) >> 8, (datos.length + 2) & 0xff, ...datos].forEach(byte);

  [0xff, 0xd8].forEach(byte);
  segmento(0xe0, [0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
  segmento(0xdb, [0, ...ZIGZAG.map((i) => qY[i]), 1, ...ZIGZAG.map((i) => qC[i])]);
  segmento(0xc0, [8, alto >> 8, alto & 0xff, ancho >> 8, ancho & 0xff, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
  segmento(0xc4, [[0x00, HUFF.dcY], [0x10, HUFF.acY], [0x01, HUFF.dcC], [0x11, HUFF.acC]].flatMap(([id, h]) => [id, ...h.cuentas, ...h.valores]));
  segmento(0xda, [3, 1, 0x00, 2, 0x11, 3, 0x11, 0, 63, 0]);

  const coef = new Int32Array(64);
  const bloque = (datos, div, dc, ac, anterior) => {
    dct(datos);
    for (let i = 0; i < 64; i++) coef[i] = Math.round(datos[ZIGZAG[i]] * div[ZIGZAG[i]]);
    const valor = (simbolo, v, tam) => {
      escribir(...simbolo);
      if (tam) escribir((v < 0 ? v - 1 : v) & ((1 << tam) - 1), tam);
    };
    const tam = (v) => 32 - Math.clz32(Math.abs(v));
    const dif = coef[0] - anterior;
    valor(dc[tam(dif)], dif, tam(dif));
    let ceros = 0;
    for (let i = 1; i < 64; i++) {
      if (!coef[i]) { ceros++; continue; }
      while (ceros > 15) { escribir(...ac[0xf0]); ceros -= 16; }
      const t = tam(coef[i]);
      valor(ac[(ceros << 4) | t], coef[i], t);
      ceros = 0;
    }
    if (ceros) escribir(...ac[0]);
    return coef[0];
  };

  const ys = [0, 1, 2, 3].map(() => new Float64Array(64)), cb = new Float64Array(64), cr = new Float64Array(64);
  let pY = 0, pCb = 0, pCr = 0;
  for (let y0 = 0; y0 < alto; y0 += 16) {
    for (let x0 = 0; x0 < ancho; x0 += 16) {
      cb.fill(0); cr.fill(0);
      for (let y = 0; y < 16; y++) {
        const fila = Math.min(y0 + y, alto - 1) * ancho;
        for (let x = 0; x < 16; x++) {
          const p = (fila + Math.min(x0 + x, ancho - 1)) * 4;
          const r = rgba[p], g = rgba[p + 1], b = rgba[p + 2];
          ys[(y >> 3) * 2 + (x >> 3)][(y & 7) * 8 + (x & 7)] = 0.299 * r + 0.587 * g + 0.114 * b - 128;
          const c = (y >> 1) * 8 + (x >> 1);
          cb[c] += (-0.168736 * r - 0.331264 * g + 0.5 * b) / 4;
          cr[c] += (0.5 * r - 0.418688 * g - 0.081312 * b) / 4;
        }
      }
      for (const b of ys) pY = bloque(b, dY, dcY, acY, pY);
      pCb = bloque(cb, dC, dcC, acC, pCb);
      pCr = bloque(cr, dC, dcC, acC, pCr);
    }
  }
  if (bits) escribir((1 << (8 - bits)) - 1, 8 - bits);
  [0xff, 0xd9].forEach(byte);
  return salida.subarray(0, n);
}

/** Reduce por promedio de área hasta que el lado mayor no pase del límite. */
export function reducir(rgba, ancho, alto, ladoMaximo) {
  const factor = Math.max(ancho, alto) / ladoMaximo;
  if (factor <= 1) return { rgba, ancho, alto };
  const nAncho = Math.max(1, Math.round(ancho / factor)), nAlto = Math.max(1, Math.round(alto / factor));
  const pesos = (origen, destino) => Array.from({ length: destino }, (_, i) => {
    const desde = (i * origen) / destino, hasta = ((i + 1) * origen) / destino;
    const lista = [];
    for (let k = Math.floor(desde); k < hasta && k < origen; k++) lista.push([k, (Math.min(hasta, k + 1) - Math.max(desde, k)) / (hasta - desde)]);
    return lista;
  });
  const px = pesos(ancho, nAncho), py = pesos(alto, nAlto);
  const medio = new Float32Array(nAncho * alto * 3);
  for (let y = 0; y < alto; y++) {
    for (let x = 0; x < nAncho; x++) {
      const d = (y * nAncho + x) * 3;
      for (const [k, w] of px[x]) for (let c = 0; c < 3; c++) medio[d + c] += rgba[(y * ancho + k) * 4 + c] * w;
    }
  }
  const salida = new Uint8ClampedArray(nAncho * nAlto * 4);
  for (let y = 0; y < nAlto; y++) {
    for (let x = 0; x < nAncho; x++) {
      for (let c = 0; c < 3; c++) {
        let v = 0;
        for (const [k, w] of py[y]) v += medio[(k * nAncho + x) * 3 + c] * w;
        salida[(y * nAncho + x) * 4 + c] = v;
      }
    }
  }
  return { rgba: salida, ancho: nAncho, alto: nAlto };
}
