// T173 · Presupuesto de JavaScript (RNF-03): lo que descarga el navegador para abrir /playa no pasa de
// 250 KB comprimido. Cuenta el punto de entrada de index.html y el módulo de la playa (RutasPlaya, que
// se carga aparte), cada uno con todo lo que importa de forma estática; no cuenta los trozos que solo
// se piden después (oficina, dueño, gráficos, PDF...).
//
// Uso: pnpm --filter @malibu/web presupuesto      compila en una carpeta temporal y mide
//      node scripts/presupuesto.mjs --dist <dir>  mide una compilación hecha con --manifest
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, gzipSync } from 'node:zlib';

const LIMITE_KB = 250;
const WEB = fileURLToPath(new URL('..', import.meta.url));
const indice = process.argv.indexOf('--dist');
let dist = indice > 0 ? process.argv[indice + 1] : null;
let temporal = null;

if (!dist) {
  temporal = mkdtempSync(join(tmpdir(), 'malibu-presupuesto-'));
  dist = temporal;
  const r = spawnSync(
    process.execPath,
    [
      'node_modules/vite/bin/vite.js',
      'build',
      '--outDir',
      dist,
      '--emptyOutDir',
      '--manifest',
      '--logLevel',
      'warn',
    ],
    { cwd: WEB, stdio: 'inherit' },
  );
  if (r.status !== 0) process.exit(r.status ?? 1);
}

try {
  const manifiesto = JSON.parse(readFileSync(join(dist, '.vite', 'manifest.json'), 'utf8'));
  const entrada = Object.keys(manifiesto).find(
    (k) => manifiesto[k].isEntry && k.endsWith('index.html'),
  );
  const playa = Object.keys(manifiesto).find((k) => k.endsWith('playa/RutasPlaya.tsx'));
  if (!entrada || !playa)
    throw new Error('No se encontró la entrada o el módulo de la playa en el manifiesto');

  // Cierre de importaciones estáticas desde la entrada y desde la playa.
  const archivos = new Set();
  const visitar = (clave) => {
    const nodo = manifiesto[clave];
    if (!nodo || archivos.has(nodo.file)) return;
    archivos.add(nodo.file);
    for (const i of nodo.imports ?? []) visitar(i);
  };
  visitar(entrada);
  visitar(playa);

  let gzip = 0;
  let brotli = 0;
  const filas = [...archivos]
    .filter((f) => f.endsWith('.js'))
    .map((f) => {
      const contenido = readFileSync(join(dist, f));
      const g = gzipSync(contenido, { level: 9 }).length;
      const b = brotliCompressSync(contenido).length;
      gzip += g;
      brotli += b;
      return { archivo: f, 'sin comprimir (KB)': kb(contenido.length), 'gzip (KB)': kb(g) };
    })
    .sort((a, b) => b['gzip (KB)'] - a['gzip (KB)']);
  console.table(filas);
  const total = kb(gzip);
  console.log(
    `JavaScript inicial de /playa: ${total} KB con gzip (${kb(brotli)} KB con brotli); límite ${LIMITE_KB} KB.`,
  );
  if (total > LIMITE_KB) {
    console.error(`Excede el presupuesto de RNF-03 por ${(total - LIMITE_KB).toFixed(1)} KB.`);
    process.exitCode = 1;
  }
} finally {
  if (temporal) rmSync(temporal, { recursive: true, force: true });
}

function kb(bytes) {
  return Math.round((bytes / 1024) * 10) / 10;
}
