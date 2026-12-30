import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const FRONTEND_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(FRONTEND_ROOT, 'dist');
const BASE = '/LeViz/';
const SHELL_BUDGET = 3 * 1024 * 1024;
const REQUIRED_STATIC_FILES = [
  'index.html',
  'manifest.webmanifest',
  'favicon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
  'ai/lesson-authoring.md',
  'ai/example-lesson-brief.json',
  'licenses/THIRD_PARTY_NOTICES.txt',
];

const errors = [];
function check(condition, message) {
  if (!condition) errors.push(message);
  return condition;
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (cause) {
    errors.push(`Could not read JSON ${relative(FRONTEND_ROOT, path)}: ${cause.message}`);
    return null;
  }
}

function walk(directory, root = directory, found = []) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.name === '.vite') continue;
    const absolute = join(directory, entry.name);
    if (entry.isDirectory()) walk(absolute, root, found);
    else found.push(relative(root, absolute).split(sep).join('/'));
  }
  return found;
}

function pngSize(path) {
  if (!existsSync(path)) return null;
  const bytes = readFileSync(path);
  const signature = bytes.subarray(0, 8).toString('hex');
  const chunkType = bytes.subarray(12, 16).toString('ascii');
  if (signature !== '89504e470d0a1a0a' || chunkType !== 'IHDR' || bytes.length < 24) return null;
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

function checkIcon(manifest, size, purpose) {
  const icons = Array.isArray(manifest.icons) ? manifest.icons : [];
  const match = icons.find(
    (icon) =>
      typeof icon.src === 'string' &&
      icon.sizes === `${size}x${size}` &&
      icon.type === 'image/png' &&
      (!purpose || (icon.purpose ?? 'any').split(/\s+/).includes(purpose)),
  );
  if (!check(Boolean(match), `manifest icons: missing ${size}x${size} (${purpose ?? 'any'})`)) return;
  const source = join(DIST, match.src.replace(/^\.?\//, ''));
  if (!check(existsSync(source), `manifest icon missing in dist: ${match.src}`)) return;
  const dimensions = pngSize(source);
  check(
    dimensions?.width === size && dimensions?.height === size,
    `icon ${match.src} is ${dimensions?.width ?? '?'}x${dimensions?.height ?? '?'}, expected ${size}x${size}`,
  );
}

if (!existsSync(DIST)) {
  console.error('Offline check: dist/ is missing. Run the build first.');
  process.exit(1);
}

const html = existsSync(join(DIST, 'index.html')) ? readFileSync(join(DIST, 'index.html'), 'utf8') : '';
check(/rel=["']manifest["']/.test(html), 'index.html is missing the web manifest link');
check(/href=["'][^"']*manifest\.webmanifest["']/.test(html), 'index.html manifest link does not point at manifest.webmanifest');
check(/rel=["']apple-touch-icon["']/.test(html), 'index.html is missing the apple-touch-icon link');

const manifest = readJson(join(DIST, 'manifest.webmanifest'));
if (manifest) {
  check(manifest.name === 'LeViz — Visual lesson planning', 'manifest: unexpected app name');
  check(manifest.short_name === 'LeViz', 'manifest: unexpected short_name');
  check(manifest.display === 'standalone', 'manifest: display must be standalone');
  check(manifest.start_url === './', 'manifest: start_url must be relative (./)');
  check(manifest.scope === './', 'manifest: scope must be relative (./)');
  check(typeof manifest.theme_color === 'string', 'manifest: theme_color is missing');
  check(typeof manifest.background_color === 'string', 'manifest: background_color is missing');
  checkIcon(manifest, 192, 'any');
  checkIcon(manifest, 512, 'any');
  checkIcon(manifest, 512, 'maskable');
}
const appleIcon = pngSize(join(DIST, 'icons', 'apple-touch-icon.png'));
check(appleIcon?.width === 180 && appleIcon?.height === 180, 'apple-touch-icon.png must be 180x180');

const swPath = join(DIST, 'sw.js');
const sw = existsSync(swPath) ? readFileSync(swPath, 'utf8') : '';
if (check(Boolean(sw), 'dist/sw.js is missing')) {
  const cacheMatch = sw.match(/^const CACHE_NAME = '([^']+)';$/m);
  const cacheName = cacheMatch?.[1] ?? '';
  check(cacheName.startsWith('leviz-shell-'), 'sw.js cache name must start with leviz-shell-');
  check(!/__[A-Z][A-Z0-9_]*__/.test(sw), 'sw.js still contains a template placeholder');
  check(!/^\s*(?:import|export)\s/m.test(sw), 'sw.js contains a runtime ES module import/export');
  check(!/\bimportScripts\s*\(/.test(sw), 'sw.js uses importScripts at runtime');

  const arrayStart = sw.indexOf('const PRECACHE_URLS = ');
  const arrayEnd = sw.indexOf(';\n', arrayStart);
  let urls = [];
  if (check(arrayStart >= 0 && arrayEnd > arrayStart, 'sw.js has no PRECACHE_URLS array')) {
    try {
      const parsed = JSON.parse(sw.slice(arrayStart + 'const PRECACHE_URLS = '.length, arrayEnd));
      urls = Array.isArray(parsed) ? parsed : [];
    } catch (cause) {
      errors.push(`sw.js PRECACHE_URLS is not JSON: ${cause.message}`);
    }
  }
  check(urls.length > 0, 'sw.js PRECACHE_URLS is empty');
  check(new Set(urls).size === urls.length, 'sw.js PRECACHE_URLS contains duplicates');
  check(urls.every((url) => typeof url === 'string'), 'sw.js PRECACHE_URLS must be strings');
  check(urls.every((url) => url.startsWith(BASE)), `sw.js precache URLs must start with ${BASE}`);

  const precached = new Set();
  let totalBytes = 0;
  for (const url of urls) {
    if (typeof url !== 'string' || !url.startsWith(BASE)) continue;
    const file = url.slice(BASE.length);
    precached.add(file);
    const absolute = join(DIST, file);
    if (check(existsSync(absolute) && statSync(absolute).isFile(), `precache references a missing file: ${file}`)) {
      totalBytes += statSync(absolute).size;
    }
    check(!file.endsWith('.woff'), `legacy WOFF entered the precache: ${file}`);
    check(!file.endsWith('.map'), `source map entered the precache: ${file}`);
    check(file !== 'sw.js' && file !== '.vite/manifest.json' && file !== 'robots.txt', `excluded file entered the precache: ${file}`);
  }
  check(totalBytes <= SHELL_BUDGET, `precache is ${(totalBytes / 1024).toFixed(1)} KiB, over the ${SHELL_BUDGET / 1024} KiB budget`);

  const viteManifestPath = join(DIST, '.vite', 'manifest.json');
  const viteManifest = existsSync(viteManifestPath) ? readJson(viteManifestPath) : null;
  check(Boolean(viteManifest), 'dist/.vite/manifest.json is missing');

  const required = new Set(REQUIRED_STATIC_FILES);
  if (viteManifest) {
    for (const chunk of Object.values(viteManifest)) {
      if (!chunk || typeof chunk !== 'object') continue;
      if (typeof chunk.file === 'string' && (chunk.file.endsWith('.js') || chunk.file.endsWith('.css'))) {
        required.add(chunk.file);
      }
      for (const css of chunk.css ?? []) required.add(css);
      for (const asset of chunk.assets ?? []) {
        if (!asset.endsWith('.woff')) required.add(asset);
      }
    }
  }
  for (const file of walk(DIST)) {
    if (file.endsWith('.woff2')) required.add(file);
  }
  for (const file of [...required].sort()) {
    check(precached.has(file), `shell asset is missing from precache: ${file}`);
  }

  console.log(
    `Offline check passed: ${manifest?.name ?? 'manifest'}, ${urls.length} precache files, ` +
      `${(totalBytes / 1024).toFixed(1)} KiB, cache ${cacheName}.`,
  );
}

if (errors.length > 0) {
  console.error('Offline check failed:');
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}
