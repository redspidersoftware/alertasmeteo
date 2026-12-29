/**
 * Presupuesto de rendimiento del build (se ejecuta tras `npm run build`).
 *   - Chunk principal (entry JS referenciado por dist/index.html) ≤ 350 KB
 *   - Precaché PWA (patrón de injectManifest de vite.config.ts)    ≤ 1,5 MB
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, extname } from 'node:path';

const DIST = 'dist';
const MAX_MAIN = 350 * 1024;
const MAX_PRECACHE = 1.5 * 1024 * 1024;

const kb = (n) => `${(n / 1024).toFixed(1)} KB`;

const html = readFileSync(join(DIST, 'index.html'), 'utf8');
const entryMatch = html.match(/<script[^>]+src="\/([^"]+\.js)"/);
if (!entryMatch) {
  console.error('No se encontró el chunk principal en dist/index.html');
  process.exit(1);
}
const mainPath = join(DIST, entryMatch[1]);
const mainSize = statSync(mainPath).size;

const walk = (dir) => {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
};

const PRECACHE_EXTS = new Set(['.js', '.css', '.html', '.ico', '.svg', '.woff2']);
const precacheFiles = walk(DIST).filter((f) => {
  const rel = relative(DIST, f).replaceAll('\\', '/');
  if (PRECACHE_EXTS.has(extname(f))) return true;
  return rel === 'icons/icon-192x192.png';
});
const precacheSize = precacheFiles.reduce((n, f) => n + statSync(f).size, 0);

console.log(`Chunk principal: ${relative('.', mainPath)} — ${kb(mainSize)} (límite ${kb(MAX_MAIN)})`);
console.log(`Precaché PWA: ${precacheFiles.length} archivos — ${kb(precacheSize)} (límite ${kb(MAX_PRECACHE)})`);

let failed = false;
if (mainSize > MAX_MAIN) {
  console.error(`❌ Chunk principal supera el presupuesto: ${kb(mainSize)} > ${kb(MAX_MAIN)}`);
  failed = true;
}
if (precacheSize > MAX_PRECACHE) {
  console.error(`❌ Precaché PWA supera el presupuesto: ${kb(precacheSize)} > ${kb(MAX_PRECACHE)}`);
  failed = true;
}
process.exit(failed ? 1 : 0);
