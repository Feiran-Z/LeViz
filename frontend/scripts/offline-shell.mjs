import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const SHELL_BUDGET = 3 * 1024 * 1024;
const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const TEMPLATE_PATH = join(SCRIPT_DIR, 'offline-sw.template.js');
const REQUIRED_SHELL = [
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

function readJson(path, label) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (cause) {
    throw new Error(`Offline shell: could not read ${label} at ${path}: ${cause.message}`);
  }
}

function walk(root, directory, found = []) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.name === '.vite') continue;
    const absolute = join(directory, entry.name);
    if (entry.isDirectory()) walk(root, absolute, found);
    else found.push(relative(root, absolute).split(sep).join('/'));
  }
  return found;
}

function toUrl(base, file) {
  return `${base}${file}`;
}

export function offlineShell() {
  let root = '';
  let outDir = '';
  let base = '/';
  let logger = console;

  return {
    name: 'leviz-offline-shell',
    apply: 'build',
    enforce: 'post',
    configResolved(config) {
      root = config.root;
      outDir = resolve(config.root, config.build.outDir);
      base = config.base.endsWith('/') ? config.base : `${config.base}/`;
      logger = config.logger ?? console;
    },
    closeBundle() {
      const manifestPath = join(outDir, '.vite', 'manifest.json');
      const manifest = readJson(manifestPath, 'the Vite manifest');
      const files = new Set(REQUIRED_SHELL);

      for (const chunk of Object.values(manifest)) {
        if (!chunk || typeof chunk !== 'object') continue;
        if (typeof chunk.file === 'string' && !chunk.file.endsWith('.woff')) {
          files.add(chunk.file);
        }
        for (const css of chunk.css ?? []) files.add(css);
        for (const asset of chunk.assets ?? []) {
          // Vite lists both modern and legacy font files as CSS assets.
          // Students on supported browsers only need the WOFF2 copies.
          if (asset.endsWith('.woff')) continue;
          files.add(asset);
        }
      }

      for (const file of walk(outDir, outDir)) {
        if (file.endsWith('.woff2')) files.add(file);
      }

      const sorted = [...files].sort();
      let template;
      try {
        template = readFileSync(TEMPLATE_PATH, 'utf8');
      } catch (cause) {
        throw new Error(`Offline shell: could not read the service-worker template: ${cause.message}`);
      }
      const hash = createHash('sha256');
      hash.update('leviz-shell-v2');
      hash.update(base);
      hash.update(template);
      let totalBytes = 0;
      for (const file of sorted) {
        const absolute = join(outDir, file);
        if (!existsSync(absolute) || !statSync(absolute).isFile()) {
          throw new Error(`Offline shell: required output is missing: ${file}`);
        }
        const bytes = readFileSync(absolute);
        totalBytes += bytes.length;
        hash.update(file);
        hash.update('\0');
        hash.update(bytes);
      }
      if (totalBytes > SHELL_BUDGET) {
        throw new Error(
          `Offline shell: ${(totalBytes / 1024).toFixed(1)} KiB exceeds the ${SHELL_BUDGET / 1024} KiB budget.`,
        );
      }

      const cacheName = `leviz-shell-${hash.digest('hex').slice(0, 12)}`;
      const urls = sorted.map((file) => toUrl(base, file));
      const worker = template
        .replace('__CACHE_NAME__', cacheName)
        .replace('__PRECACHE_URLS__', JSON.stringify(urls, null, 2));
      if (/__[A-Z][A-Z0-9_]*__/.test(worker)) {
        throw new Error('Offline shell: an unresolved template placeholder remains in sw.js.');
      }
      writeFileSync(join(outDir, 'sw.js'), worker);
      const info = `Offline shell: ${cacheName} (${sorted.length} files, ${(totalBytes / 1024).toFixed(1)} KiB)`;
      if (typeof logger.info === 'function') logger.info(info);
      else console.log(info);
    },
  };
}
