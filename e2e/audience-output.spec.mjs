import { test, expect, chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.E2E_PORT || 4173);
const BASE = process.env.E2E_BASE_URL || `http://127.0.0.1:${PORT}`;
const TRANSLATION_IDS = [
  'asv',
  'bbe',
  'bsb',
  'darby',
  'dra',
  'gnv',
  'kjv',
  'msb',
  'rv',
  'web',
  'webster',
  'wmb',
  'ylt',
];

let serverProcess = null;

async function isServerUp() {
  try {
    const res = await fetch(`${BASE}/`);
    return res.ok;
  } catch {
    return false;
  }
}

async function waitForServer(timeoutMs = 15_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await isServerUp()) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out waiting for ORIENS server at ${BASE}`);
}

async function startServer() {
  if (await isServerUp()) {
    throw new Error(
      `Port ${PORT} is already serving; stop any running ORIENS server before e2e tests.`,
    );
  }
  serverProcess = spawn(process.execPath, ['server/index.mjs'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1' },
    stdio: 'ignore',
  });
  await waitForServer();
}

async function stopServer() {
  const proc = serverProcess;
  serverProcess = null;
  if (!proc) return;
  const exited = new Promise((resolve) => proc.once('exit', resolve));
  proc.kill('SIGTERM');
  await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 3000))]);
  try {
    proc.kill('SIGKILL');
  } catch {
    /* already exited */
  }
  const start = Date.now();
  while (Date.now() - start < 5000) {
    if (!(await isServerUp())) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  await startServer();
});

test.afterAll(async () => {
  await stopServer();
});

test.beforeEach(async () => {
  if (!(await isServerUp())) await startServer();
});

async function openSession(browser) {
  const operatorContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const outputContext = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const operator = await operatorContext.newPage();
  const output = await outputContext.newPage();
  await operator.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
  await expect(operator.locator('.workspace-shell')).toBeVisible();
  await output.goto(`${BASE}/#/output`, { waitUntil: 'domcontentloaded' });
  await expect(output.locator('.output-root')).toBeVisible();
  return {
    operatorContext,
    outputContext,
    operator,
    output,
    close: async () => {
      await operatorContext.close();
      await outputContext.close();
    },
  };
}

function internalPreview(page) {
  return page.locator('.internal-preview');
}

function projectButton(page) {
  return internalPreview(page).getByRole('button', { name: 'Project', exact: true });
}

function stopProjectionButton(page) {
  return internalPreview(page).getByRole('button', { name: /Stop projection/i });
}

async function selectBibleVerse(page, reference) {
  if (!page.url().includes('#/bible')) {
    await page.goto(`${BASE}/#/bible`, { waitUntil: 'domcontentloaded' });
  }
  const input = page.getByRole('textbox', { name: 'Bible reference' });
  await expect(input).toBeVisible();
  await input.fill(reference);
  const referenceRegex = new RegExp(reference.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  await expect(internalPreview(page).locator('.internal-preview-summary')).toContainText(
    referenceRegex,
  );
}

async function waitForRelayConnected(page, connected) {
  const meta = internalPreview(page).locator('.internal-preview-meta');
  if (connected) {
    await expect(meta).toContainText(/Relay connected/i);
  } else {
    await expect(meta).toContainText(/Local channel only/i);
  }
}

async function expectDelivered(page) {
  await expect(internalPreview(page)).toHaveAttribute('data-delivery', 'acknowledged');
  await expect(internalPreview(page).locator('.internal-preview-badges')).toContainText(
    /Delivered to audience display/i,
  );
}

test('A. internal preview isolation: selecting before Project does not change audience output', async ({
  browser,
}) => {
  const session = await openSession(browser);
  try {
    await selectBibleVerse(session.operator, 'John 3:16');
    await expect(internalPreview(session.operator)).toContainText(/John 3:16/i);
    await expect(internalPreview(session.operator)).toHaveAttribute('data-projection', 'inactive');
    await expect(session.output.locator('.output-root')).toHaveAttribute('data-mode', 'hidden');
    await expect(session.output.locator('.output-root')).not.toContainText(/John 3:16/i);
  } finally {
    await session.close();
  }
});

test('B. Project publishes content, activates projection mode and receives delivery acknowledgement', async ({
  browser,
}) => {
  const session = await openSession(browser);
  try {
    await selectBibleVerse(session.operator, 'John 3:16');
    await projectButton(session.operator).click();
    await expect(internalPreview(session.operator)).toHaveAttribute('data-projection', 'active');
    await expectDelivered(session.operator);
    await expect(session.output.locator('.output-root')).toHaveAttribute('data-mode', 'live');
    await expect(session.output.locator('.output-root')).toContainText(/john 3:16/i);
  } finally {
    await session.close();
  }
});

test('C. automatic projection updates across Bible, Hymns and Notes on the same output', async ({
  browser,
}) => {
  const session = await openSession(browser);
  try {
    await selectBibleVerse(session.operator, 'John 3:16');
    await projectButton(session.operator).click();
    await expect(session.output.locator('.output-root')).toContainText(/john 3:16/i);
    await expectDelivered(session.operator);

    await selectBibleVerse(session.operator, 'John 3:17');
    await expect(session.output.locator('.output-root')).toContainText(/john 3:17/i);
    await expectDelivered(session.operator);

    await session.operator.goto(`${BASE}/#/hymns`, { waitUntil: 'domcontentloaded' });
    await session.operator.locator('.list-item').first().click();
    await expect(session.output.locator('.output-root')).toContainText(/amazing grace/i);
    await expectDelivered(session.operator);

    await session.operator.goto(`${BASE}/#/notes`, { waitUntil: 'domcontentloaded' });
    await session.operator.getByRole('button', { name: 'New note' }).first().click();
    await session.operator
      .getByPlaceholder('e.g. Faith pleases God')
      .fill('Projected Note Heading');
    await session.operator
      .getByPlaceholder('Write the note to display as a lower third.')
      .fill('Projected note body');
    await expect(session.output.locator('.output-root')).toContainText(/Projected Note Heading/i);
    await expectDelivered(session.operator);
    await expect(session.output.locator('.output-root')).toHaveAttribute('data-output', 'audience');
  } finally {
    await session.close();
  }
});

test('D. Stop projection preserves the last output and disables automatic updates', async ({
  browser,
}) => {
  const session = await openSession(browser);
  try {
    await selectBibleVerse(session.operator, 'John 3:16');
    await projectButton(session.operator).click();
    await expect(session.output.locator('.output-root')).toContainText(/john 3:16/i);
    await expectDelivered(session.operator);

    await stopProjectionButton(session.operator).click();
    await expect(internalPreview(session.operator)).toHaveAttribute('data-projection', 'inactive');
    await expect(session.output.locator('.output-root')).toHaveAttribute('data-mode', 'live');
    await expect(session.output.locator('.output-root')).toContainText(/john 3:16/i);

    await selectBibleVerse(session.operator, 'Romans 8:28');
    await expect(internalPreview(session.operator)).toContainText(/Romans 8:28/i);
    await expect(session.output.locator('.output-root')).toContainText(/john 3:16/i);
    await expect(session.output.locator('.output-root')).not.toContainText(/romans 8:28/i);
  } finally {
    await session.close();
  }
});

test('E. recovery: output reload, control-panel reload, duplicate and stale rejection', async ({
  browser,
}) => {
  const session = await openSession(browser);
  try {
    await selectBibleVerse(session.operator, 'John 3:16');
    await projectButton(session.operator).click();
    await expect(session.output.locator('.output-root')).toContainText(/john 3:16/i);
    await expectDelivered(session.operator);

    await session.output.reload({ waitUntil: 'domcontentloaded' });
    await expect(session.output.locator('.output-root')).toHaveAttribute('data-mode', 'live');
    await expect(session.output.locator('.output-root')).toContainText(/john 3:16/i);

    await session.operator.reload({ waitUntil: 'domcontentloaded' });
    await expect(session.operator.locator('.workspace-shell')).toBeVisible();
    await expect(internalPreview(session.operator)).toHaveAttribute('data-projection', 'active');
    await expect(internalPreview(session.operator)).toContainText(/John 3:16/i);
    await expect(session.operator.locator('.workspace-header')).toContainText(/Projection on/i);

    const persisted = await session.output.evaluate(() =>
      JSON.parse(localStorage.getItem('oriens-output') || 'null'),
    );
    expect(persisted?.order).toBeTruthy();
    const injector = await session.outputContext.newPage();
    await injector.goto(`${BASE}/offline.html`, { waitUntil: 'domcontentloaded' });
    await injector.evaluate(
      ({ order, state }) => {
        const duplicateState = structuredClone(state);
        duplicateState.sourceTitle = 'DUPLICATE SHOULD NOT APPLY';
        duplicateState.slide = { ...duplicateState.slide, title: 'DUPLICATE SHOULD NOT APPLY' };
        const staleState = structuredClone(state);
        staleState.sourceTitle = 'STALE SHOULD NOT APPLY';
        staleState.slide = { ...staleState.slide, title: 'STALE SHOULD NOT APPLY' };
        const channel = new BroadcastChannel('oriens-live');
        channel.postMessage({
          op: 'UPDATE',
          session: order.session,
          seq: order.seq,
          ts: order.ts,
          messageId: order.messageId,
          state: duplicateState,
        });
        channel.postMessage({
          op: 'UPDATE',
          session: 'old-session',
          seq: 9999,
          ts: order.ts - 10000,
          messageId: 'old-session:9999',
          state: staleState,
        });
        channel.close();
      },
      { order: persisted.order, state: persisted.state },
    );
    await expect(session.output.locator('.output-root')).not.toContainText(
      /DUPLICATE SHOULD NOT APPLY|STALE SHOULD NOT APPLY/i,
    );
    await expect(session.output.locator('.output-root')).toContainText(/john 3:16/i);
    await injector.close();
  } finally {
    await session.close();
  }
});

test('F. actual local relay: separate contexts communicate and relay restart recovers latest state', async ({
  browser,
}) => {
  const session = await openSession(browser);
  try {
    await waitForRelayConnected(session.operator, true);
    await selectBibleVerse(session.operator, 'John 3:16');
    await projectButton(session.operator).click();
    await expect(session.output.locator('.output-root')).toContainText(/john 3:16/i);
    await expectDelivered(session.operator);

    await stopServer();
    await waitForRelayConnected(session.operator, false);

    await selectBibleVerse(session.operator, 'John 3:17');
    await expect(session.output.locator('.output-root')).toContainText(/john 3:16/i);
    await expect(session.output.locator('.output-root')).not.toContainText(/john 3:17/i);

    await startServer();
    await waitForRelayConnected(session.operator, true);
    await expect(session.output.locator('.output-root')).toContainText(/john 3:17/i);
    await expectDelivered(session.operator);

    await session.output.reload({ waitUntil: 'domcontentloaded' });
    await expect(session.output.locator('.output-root')).toHaveAttribute('data-mode', 'live');
    await expect(session.output.locator('.output-root')).toContainText(/john 3:17/i);
  } finally {
    await session.close();
  }
});

async function waitForOfflineCaches(page) {
  await expect
    .poll(
      async () =>
        page.evaluate(async () => {
          if (!('serviceWorker' in navigator))
            return { ready: false, translations: 0, shell: false };
          const reg = await navigator.serviceWorker.ready.catch(() => null);
          const keys = await caches.keys();
          let translations = 0;
          let shell = false;
          let js = false;
          for (const key of keys) {
            const cache = await caches.open(key);
            const requests = await cache.keys();
            for (const request of requests) {
              const url = new URL(request.url);
              if (url.pathname.startsWith('/translations/') && url.pathname.endsWith('.json')) {
                translations += 1;
              }
              if (url.pathname === '/index.html') shell = true;
              if (url.pathname.startsWith('/assets/') && url.pathname.endsWith('.js')) js = true;
            }
          }
          return { ready: Boolean(reg?.active), translations, shell, js };
        }),
      { timeout: 90_000 },
    )
    .toMatchObject({ ready: true, shell: true, js: true, translations: 13 });
}

async function appDataContains(page, needle) {
  return page.evaluate(
    (text) =>
      new Promise((resolve) => {
        const request = indexedDB.open('shiloh-db');
        request.onerror = () => resolve(false);
        request.onsuccess = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains('kv')) {
            resolve(false);
            return;
          }
          const tx = db.transaction('kv', 'readonly');
          const get = tx.objectStore('kv').get('app-data');
          get.onerror = () => resolve(false);
          get.onsuccess = () => resolve(JSON.stringify(get.result ?? null).includes(text));
        };
      }),
    needle,
  );
}

test('G. offline: cached shell refresh, output reload, all translations, local data/imports', async ({
  browser,
}) => {
  const session = await openSession(browser);
  try {
    await waitForOfflineCaches(session.operator);
    await waitForOfflineCaches(session.output);

    await session.operator.goto(`${BASE}/#/notes`, { waitUntil: 'domcontentloaded' });
    await session.operator.getByRole('button', { name: 'New note' }).first().click();
    await session.operator.getByPlaceholder('e.g. Faith pleases God').fill('Offline Note');
    await session.operator
      .getByPlaceholder('Write the note to display as a lower third.')
      .fill('Stored locally for offline use');
    await expect.poll(() => appDataContains(session.operator, 'Offline Note')).toBe(true);

    await session.operator.getByRole('button', { name: /Import \(\.docx/ }).click();
    await session.operator.locator('input[aria-label="Choose import file"]').setInputFiles({
      name: 'offline-import.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Heading: Imported Offline Note\nNotes: Imported offline content'),
    });
    await expect(session.operator.getByRole('button', { name: /Import 1 item/i })).toBeEnabled();
    await session.operator.getByRole('button', { name: /Import 1 item/i }).click();
    await expect.poll(() => appDataContains(session.operator, 'Imported Offline Note')).toBe(true);

    await session.operator.goto(`${BASE}/#/media`, { waitUntil: 'domcontentloaded' });
    await session.operator.locator('input[aria-label="Upload media files"]').setInputFiles({
      name: 'offline-doc.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Local imported document contents'),
    });
    await expect(session.operator.getByText('offline-doc.txt').first()).toBeVisible();
    await expect.poll(() => appDataContains(session.operator, 'offline-doc.txt')).toBe(true);

    await selectBibleVerse(session.operator, 'John 3:16');
    await projectButton(session.operator).click();
    await expect(session.output.locator('.output-root')).toContainText(/john 3:16/i);
    await expectDelivered(session.operator);

    await session.operatorContext.setOffline(true);
    await session.outputContext.setOffline(true);

    await session.operator.reload({ waitUntil: 'domcontentloaded' });
    await expect(session.operator.locator('.workspace-shell')).toBeVisible();

    await session.output.reload({ waitUntil: 'domcontentloaded' });
    await expect(session.output.locator('.output-root')).toHaveAttribute('data-mode', 'live');
    await expect(session.output.locator('.output-root')).toContainText(/john 3:16/i);

    const translationResults = await session.operator.evaluate(async (ids) => {
      return Promise.all(
        ids.map(async (id) => {
          try {
            const res = await fetch(`/translations/${id}.json`);
            if (!res.ok) return { id, ok: false, status: res.status };
            const json = await res.json();
            return { id, ok: Boolean(json?.books), books: Object.keys(json.books).length };
          } catch (error) {
            return { id, ok: false, error: String(error) };
          }
        }),
      );
    }, TRANSLATION_IDS);
    for (const result of translationResults) {
      expect(result, `offline translation ${result.id}`).toMatchObject({ ok: true, books: 66 });
    }

    await session.operator.goto(`${BASE}/#/bible`, { waitUntil: 'domcontentloaded' });
    const translationSelect = session.operator.getByLabel('Active Bible translation');
    await expect(translationSelect).toBeVisible();
    await translationSelect.selectOption('web');
    await expect(translationSelect).toHaveValue('web');
    await selectBibleVerse(session.operator, 'John 3:16');
    await expect(internalPreview(session.operator)).toContainText(/John 3:16/i);
    await expect(session.operator.getByRole('alert')).toHaveCount(0);

    await session.operator.goto(`${BASE}/#/notes`, { waitUntil: 'domcontentloaded' });
    await expect(session.operator.getByText('Offline Note').first()).toBeVisible();
    await expect(session.operator.getByText('Imported Offline Note').first()).toBeVisible();
    await session.operator.goto(`${BASE}/#/media`, { waitUntil: 'domcontentloaded' });
    await expect(session.operator.getByText('offline-doc.txt').first()).toBeVisible();

    await session.operatorContext.setOffline(false);
    await session.outputContext.setOffline(false);
  } finally {
    await session.close();
  }
});

test('H. offline internet outage with reachable local relay: project, delivery ack, relay restart recovery', async () => {
  const offlineBrowser = await chromium.launch({
    headless: true,
    args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost'],
  });
  let operatorContext;
  let outputContext;
  try {
    operatorContext = await offlineBrowser.newContext({ viewport: { width: 1440, height: 1000 } });
    outputContext = await offlineBrowser.newContext({ viewport: { width: 1920, height: 1080 } });
    const operator = await operatorContext.newPage();
    const output = await outputContext.newPage();
    await operator.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
    await expect(operator.locator('.workspace-shell')).toBeVisible();
    await output.goto(`${BASE}/#/output`, { waitUntil: 'domcontentloaded' });
    await expect(output.locator('.output-root')).toBeVisible();

    const external = await operator.evaluate(async () => {
      try {
        await fetch('https://example.com/', { mode: 'no-cors' });
        return 'reachable';
      } catch {
        return 'blocked';
      }
    });
    expect(external).toBe('blocked');

    await waitForRelayConnected(operator, true);
    await selectBibleVerse(operator, 'John 3:16');
    await projectButton(operator).click();
    await expect(output.locator('.output-root')).toContainText(/john 3:16/i);
    await expectDelivered(operator);

    await stopServer();
    await waitForRelayConnected(operator, false);
    await selectBibleVerse(operator, 'John 3:17');
    await expect(output.locator('.output-root')).toContainText(/john 3:16/i);
    await startServer();
    await waitForRelayConnected(operator, true);
    await expect(output.locator('.output-root')).toContainText(/john 3:17/i);
    await expectDelivered(operator);
  } finally {
    await operatorContext?.close().catch(() => {});
    await outputContext?.close().catch(() => {});
    await offlineBrowser.close();
  }
});
