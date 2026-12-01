import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const GZIP_BUDGET = 250 * 1024; // Post-split initial closure; do not raise to pass.
const RAW_BUDGET = 800 * 1024;
const MANIFEST = join(process.cwd(), 'dist', '.vite', 'manifest.json');
const FORBIDDEN = [
  'src/pages/EditorPage.tsx',
  'src/pages/TeachPage.tsx',
  'src/pages/PrintMaterialsPage.tsx',
];

function fail(message) {
  console.error(`Bundle budget: ${message}`);
  process.exit(1);
}

let manifest;
try {
  manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'));
} catch {
  fail(`missing or unreadable manifest at ${MANIFEST}. Run npm run build first.`);
}

const entryKey = Object.keys(manifest).find((key) => manifest[key].isEntry);
if (!entryKey) fail('manifest has no entry chunk.');

const initialFiles = new Set();
const seen = new Set();
function collectStatic(key) {
  if (seen.has(key)) return;
  seen.add(key);
  const chunk = manifest[key];
  if (!chunk?.file) fail(`manifest chunk “${key}” is missing its file.`);
  initialFiles.add(chunk.file);
  for (const dependency of chunk.imports ?? []) collectStatic(dependency);
}
collectStatic(entryKey);

for (const suffix of FORBIDDEN) {
  const key = Object.keys(manifest).find((candidate) => candidate.endsWith(suffix));
  if (!key) fail(`could not find the route entry for ${suffix}; the leak check is not meaningful.`);
  const chunk = manifest[key];
  if (!chunk.isDynamicEntry) {
    fail(`${suffix} is not a dynamic entry; it may have been imported eagerly.`);
  }
  if (initialFiles.has(chunk.file)) {
    fail(`${suffix} leaked into the initial closure (${chunk.file}).`);
  }
}

let raw = 0;
let gzip = 0;
for (const file of initialFiles) {
  const path = join(process.cwd(), 'dist', file);
  raw += statSync(path).size;
  gzip += gzipSync(readFileSync(path)).length;
}

const lazyFiles = Object.values(manifest)
  .filter((chunk) => chunk.isDynamicEntry)
  .map((chunk) => chunk.file);
let lazyGzip = 0;
let largest = { file: '', bytes: 0 };
for (const file of lazyFiles) {
  const path = join(process.cwd(), 'dist', file);
  const bytes = gzipSync(readFileSync(path)).length;
  lazyGzip += bytes;
  if (bytes > largest.bytes) largest = { file, bytes };
}

console.log(
  `Initial JS: ${(raw / 1024).toFixed(1)} KiB raw / ${(gzip / 1024).toFixed(1)} KiB gzip`,
);
console.log(
  `Lazy JS: ${(lazyGzip / 1024).toFixed(1)} KiB gzip across ${lazyFiles.length} chunks; largest ${largest.file || 'none'} ${(largest.bytes / 1024).toFixed(1)} KiB`,
);

if (gzip > GZIP_BUDGET) fail(`initial gzip ${gzip} B exceeds ${GZIP_BUDGET} B.`);
if (raw > RAW_BUDGET) fail(`initial raw ${raw} B exceeds ${RAW_BUDGET} B.`);
console.log('Bundle budget: PASS');
