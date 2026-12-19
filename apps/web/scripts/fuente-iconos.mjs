// T173 · Genera src/comun/fuentes/material-symbols-outlined.woff2 (y su lista de íconos) a partir del
// paquete material-symbols. La fuente del paquete es variable en cuatro ejes, trae ~3.900 íconos y pesa
// ~4 MB: en 4G simulado retrasaba M-02 (LCP > 25 s en Lighthouse) y llenaba la precarga del service worker.
// Aquí se fijan los ejes al estilo de .icono (FILL 0, wght 400, GRAD 0, opsz 24) y se conservan solo los
// íconos que nombra el código de src/ (cualquier texto entre comillas que sea el nombre de un ícono).
//
// Correr de nuevo al usar un ícono nuevo, al actualizar material-symbols o si cambia el estilo de .icono:
//   pnpm --filter @malibu/web fuente-iconos
// La prueba test/iconos.test.ts falla si el código nombra un ícono que la fuente no trae.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as hb from 'harfbuzzjs';
import subsetFont from 'subset-font';

const require = createRequire(import.meta.url);
const EJES = { FILL: 0, wght: 400, GRAD: 0, opsz: 24 };
const LETRAS = 'abcdefghijklmnopqrstuvwxyz0123456789_';
// Zonas de uso privado de Unicode, donde la fuente pone un punto de código por ícono.
const rango = (a, b) =>
  Array.from({ length: b - a + 1 }, (_, i) => String.fromCodePoint(a + i)).join('');
const PRIVADOS = rango(0xe000, 0xf8ff) + rango(0xf0000, 0xf1fff);
const dir = (r) => fileURLToPath(new URL(r, import.meta.url));
const DESTINO = dir('../src/comun/fuentes/material-symbols-outlined.woff2');
const LISTA = dir('../src/comun/fuentes/material-symbols-outlined.json');

/** Todos los nombres de íconos del paquete (index.d.ts). */
export function nombresDelPaquete() {
  const tipos = readFileSync(require.resolve('material-symbols/index.d.ts'), 'utf8');
  return new Set([...tipos.matchAll(/"([a-z0-9_]+)"/g)].map((m) => m[1]));
}

/** Los textos entre comillas de src/ que son nombres de íconos. */
export function iconosUsados(raiz = dir('../src'), nombres = nombresDelPaquete()) {
  const usados = new Set();
  const recorrer = (d) => {
    for (const n of readdirSync(d)) {
      const ruta = join(d, n);
      if (statSync(ruta).isDirectory()) recorrer(ruta);
      else if (/\.(tsx?|css)$/.test(n)) {
        for (const m of readFileSync(ruta, 'utf8').matchAll(/['"`]([a-z0-9_]+)['"`]/g)) {
          if (nombres.has(m[1])) usados.add(m[1]);
        }
      }
    }
  };
  recorrer(raiz);
  return [...usados].sort();
}

/** Glifo de cada texto al darle forma con la fuente (las ligaduras convierten un nombre en un glifo). */
function glifos(ttf, textos) {
  const font = new hb.Font(new hb.Face(new hb.Blob(ttf)));
  return textos.map((t) => {
    const b = new hb.Buffer();
    b.addText(t);
    b.guessSegmentProperties();
    hb.shape(font, b);
    return b.getGlyphInfos().map((g) => g.codepoint);
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const origen = readFileSync(require.resolve('material-symbols/material-symbols-outlined.woff2'));
  const usados = iconosUsados();
  // 1. Ejes fijos, todos los glifos y sus puntos de código privados, en TrueType para darle forma con HarfBuzz.
  const fija = await subsetFont(origen, LETRAS + PRIVADOS, {
    targetFormat: 'truetype',
    variationAxes: EJES,
  });
  // 2. Cada ícono también tiene un punto de código privado: buscar el de los usados.
  const face = new hb.Face(new hb.Blob(fija));
  const privados = [...face.collectUnicodes()].filter((u) => u >= 0xe000);
  const porGlifo = new Map(
    glifos(
      fija,
      privados.map((u) => String.fromCodePoint(u)),
    ).map(([g], i) => [g, privados[i]]),
  );
  const faltan = [];
  const caracteres = glifos(fija, usados).map(([g, ...resto], i) => {
    const u = resto.length === 0 ? porGlifo.get(g) : undefined;
    if (u === undefined) faltan.push(usados[i]);
    return u === undefined ? '' : String.fromCodePoint(u);
  });
  if (faltan.length) throw new Error(`Sin glifo en la fuente: ${faltan.join(', ')}`);
  // 3. Solo las letras y los íconos usados; sin cierre de ligaduras, que volvería a traerlos todos.
  const recortada = await subsetFont(fija, LETRAS + caracteres.join(''), {
    targetFormat: 'woff2',
    noLayoutClosure: true,
  });
  // 4. Comprobación: cada nombre debe seguir formando un solo glifo con la fuente recortada.
  const comprobar = await subsetFont(recortada, LETRAS + caracteres.join(''), {
    targetFormat: 'truetype',
    noLayoutClosure: true,
  });
  const rotos = glifos(comprobar, usados).flatMap((g, i) =>
    g.length === 1 && g[0] !== 0 ? [] : [usados[i]],
  );
  if (rotos.length) throw new Error(`La ligadura no se formó: ${rotos.join(', ')}`);
  writeFileSync(DESTINO, recortada);
  writeFileSync(LISTA, `${JSON.stringify({ ejes: EJES, iconos: usados }, null, 2)}\n`);
  const kb = (n) => `${(n / 1024).toFixed(0)} KB`;
  console.log(
    `Fuente de íconos: ${kb(origen.length)} → ${kb(recortada.length)}, ${usados.length} íconos`,
  );
}
