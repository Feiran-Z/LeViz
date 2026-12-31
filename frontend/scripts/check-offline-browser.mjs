import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const FRONTEND_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(FRONTEND_ROOT, 'dist');
const PORT = Number(process.env.LEVIZ_PREVIEW_PORT ?? 4173);
const BASE_URL = `http://127.0.0.1:${PORT}/LeViz/`;
const VITE_BIN = join(FRONTEND_ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
const SAMPLE = join(FRONTEND_ROOT, 'public', 'ai', 'example-lesson-brief.json');

function sleep(ms) {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
}

async function waitForServer(url, timeoutMs = 20_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // Server is still starting.
    }
    await sleep(200);
  }
  throw new Error(`Preview server did not become ready at ${url}`);
}

async function launchBrowser() {
  try {
    return { browser: await chromium.launch({ channel: 'chrome', headless: true }), channel: 'chrome' };
  } catch {
    return { browser: await chromium.launch({ headless: true }), channel: 'bundled chromium' };
  }
}

async function waitForShell(page) {
  await page.waitForFunction(
    async () => {
      if (!('serviceWorker' in navigator) || !navigator.serviceWorker.controller) return false;
      const names = await caches.keys();
      const shell = names.find((name) => name.startsWith('leviz-shell-'));
      if (!shell) return false;
      const cache = await caches.open(shell);
      const keys = await cache.keys();
      return keys.length > 20 && keys.some((request) => request.url.endsWith('/ai/example-lesson-brief.json'));
    },
    null,
    { timeout: 20_000 },
  );
}

async function waitForSaved(page) {
  await page.getByText('Unsaved changes', { exact: true }).waitFor({ timeout: 5_000 });
  await page.getByText('Saved', { exact: true }).waitFor({ timeout: 8_000 });
}

async function assertInstructionsPage(page) {
  await page.waitForLoadState('domcontentloaded');
  const body = await page.locator('body').innerText();
  if (
    !body.includes('LeViz AI lesson authoring instructions') ||
    body.includes('Your lessons')
  ) {
    throw new Error('The AI instructions route served the app shell instead of the markdown file.');
  }
}

async function run() {
  if (!existsSync(join(DIST, 'sw.js')) || !existsSync(join(DIST, 'index.html'))) {
    throw new Error('dist/ is missing the production build. Run `npm run verify` or `npm run build` first.');
  }

  const preview = spawn(
    process.execPath,
    [VITE_BIN, 'preview', '--base', '/LeViz/', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'],
    {
      cwd: FRONTEND_ROOT,
      env: { ...process.env, VITE_PREVIEW_GATE: 'true' },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  let previewLog = '';
  preview.stdout?.on('data', (chunk) => {
    previewLog += chunk.toString();
  });
  preview.stderr?.on('data', (chunk) => {
    previewLog += chunk.toString();
  });

  let browser;
  const consoleErrors = [];
  const pageErrors = [];

  try {
    await waitForServer(BASE_URL);
    const launched = await launchBrowser();
    browser = launched.browser;
    console.log(`Offline browser smoke: using ${launched.channel}`);

    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    await context.addInitScript(() => {
      const flags = { requests: 0, releases: 0, released: false };
      window.__levizWakeLock = flags;
      const request = async () => {
        flags.requests += 1;
        let released = false;
        const listeners = new Set();
        const sentinel = {
          get released() {
            return released;
          },
          async release() {
            if (released) return;
            released = true;
            flags.releases += 1;
            flags.released = true;
            for (const listener of [...listeners]) listener();
            listeners.clear();
          },
          addEventListener(type, listener) {
            if (type === 'release') listeners.add(listener);
          },
          removeEventListener(type, listener) {
            if (type === 'release') listeners.delete(listener);
          },
        };
        return sentinel;
      };
      Object.defineProperty(navigator, 'wakeLock', {
        configurable: true,
        value: { request },
      });
    });

    const page = await context.newPage();
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text());
    });
    page.on('pageerror', (error) => pageErrors.push(error.message));

    // Fresh context = clean site data. First load must be served online.
    console.log('Offline smoke: first online load');
    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
    // The fixed overlay has no movement, but headless Chrome can occasionally
    // report a continuously "unstable" paint target while the worker installs.
    // Force is safe here: the gate is full-screen and dismissing it is one click.
    const gateButton = page.getByRole('button', { name: 'I understand.' });
    await gateButton.waitFor();
    await gateButton.click({ force: true });
    await waitForShell(page);
    console.log('Offline smoke: shell cached');
    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: 'Your lessons' }).waitFor();

    console.log('Offline smoke: AI instructions link');
    const [instructionsPage] = await Promise.all([
      context.waitForEvent('page'),
      page.getByRole('link', { name: 'Instructions for AI', exact: true }).click(),
    ]);
    try {
      await assertInstructionsPage(instructionsPage);
    } finally {
      await instructionsPage.close();
    }

    // Import the bundled AI sample while online and wait for the editor save.
    console.log('Offline smoke: import sample');
    await page.getByLabel('Import a lesson file').setInputFiles(SAMPLE);
    await page.waitForURL(/#\/lessons\//, { timeout: 10_000 });
    await page.getByLabel('Lesson title').waitFor();
    await page.getByText('Saved', { exact: true }).waitFor({ timeout: 10_000 });
    await page.getByLabel('Back to all lessons').click();
    await page.getByRole('heading', { name: 'Your lessons' }).waitFor();
    const title = 'Probability in everyday decisions';
    await page.getByRole('link', { name: title, exact: true }).first().waitFor();

    // Offline list + reload.
    console.log('Offline smoke: offline list');
    await context.setOffline(true);
    await page.getByText('Offline — your saved lessons still work. Changes stay on this device.').waitFor({
      timeout: 5_000,
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: 'Your lessons' }).waitFor();
    await page.getByRole('link', { name: title, exact: true }).first().waitFor();

    console.log('Offline smoke: offline AI instructions');
    const offlineInstructions = await context.newPage();
    try {
      await offlineInstructions.goto(`${BASE_URL}ai/lesson-authoring.md`, {
        waitUntil: 'domcontentloaded',
      });
      await assertInstructionsPage(offlineInstructions);
    } finally {
      await offlineInstructions.close();
    }

    // Offline editor + reload + edit save.
    console.log('Offline smoke: offline editor');
    await page.getByRole('link', { name: title, exact: true }).first().click();
    await page.getByLabel('Lesson title').waitFor();
    await page.locator('.ProseMirror').first().waitFor();
    await page.locator('.ProseMirror').first().click();
    await page.keyboard.type(' offline edit');
    await waitForSaved(page);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('.ProseMirror').first().waitFor();
    if (!(await page.locator('.ProseMirror').first().textContent())?.includes('offline edit')) {
      throw new Error('The offline edit was not restored from IndexedDB after reload.');
    }

    // Offline print route (lazy route chunk + print CSS) using the sample layout.
    console.log('Offline smoke: offline print route');
    const lessonId = new URL(page.url()).hash.match(/^#\/lessons\/([^/]+)/)?.[1];
    if (!lessonId) throw new Error('Could not read the lesson id from the editor URL.');
    const layoutSegmentId = await page.evaluate(async (id) => {
      const database = await new Promise((resolve, reject) => {
        const request = indexedDB.open('leviz');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        const tx = database.transaction('lessons', 'readonly');
        const request = tx.objectStore('lessons').get(id);
        const record = await new Promise((resolve, reject) => {
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        return record?.segments?.find((segment) => segment.kind === 'layout')?.id ?? null;
      } finally {
        database.close();
      }
    }, lessonId);
    if (!layoutSegmentId) throw new Error('The sample lesson did not contain a layout segment.');
    await page.goto(`${BASE_URL}#/lessons/${lessonId}/print/${layoutSegmentId}`, {
      waitUntil: 'domcontentloaded',
    });
    await page.getByRole('heading', { name: title, level: 1 }).first().waitFor();
    await page.getByRole('link', { name: 'Back to editor' }).click();
    await page.getByLabel('Lesson title').waitFor();

    // Offline Teach mode (Wake Lock stubbed), timer start/pause, then exit.
    console.log('Offline smoke: offline Teach');
    await page.getByLabel('Teach this lesson').click();
    await page.getByRole('timer', { name: 'Time remaining' }).waitFor();
    await page.waitForFunction(() => window.__levizWakeLock.requests > 0);
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    await page.getByRole('button', { name: 'Pause', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await page.getByRole('button', { name: 'Start', exact: true }).waitFor();
    await page.getByLabel('Exit teach mode').click();
    await page.waitForFunction(() => window.__levizWakeLock.releases > 0);
    await page.getByLabel('Lesson title').waitFor();

    if (pageErrors.length > 0) {
      throw new Error(`Page errors: ${pageErrors.join(' | ')}`);
    }
    if (consoleErrors.length > 0) {
      throw new Error(`Console errors: ${consoleErrors.join(' | ')}`);
    }
    await context.close();
    console.log(
      'Offline browser smoke passed: install, AI instructions, offline list/editor/Teach, edit persistence, Wake Lock.',
    );
  } finally {
    if (browser) await browser.close().catch(() => undefined);
    preview.kill('SIGTERM');
    await new Promise((resolveExit) => {
      const timer = setTimeout(resolveExit, 3_000);
      preview.once('exit', () => {
        clearTimeout(timer);
        resolveExit();
      });
    });
    if (preview.exitCode === null) preview.kill('SIGKILL');
    if (previewLog && process.env.LEVIZ_OFFLINE_DEBUG) console.error(previewLog);
  }
}

run().catch((error) => {
  console.error(`Offline browser smoke failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
