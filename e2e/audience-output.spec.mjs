import { test, expect, chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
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

async function openSession(browser, options = {}) {
  const operatorContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const outputContext = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const sentFrames = [];
  const operator = await operatorContext.newPage();
  if (options.captureFrames) {
    operator.on('websocket', (ws) => {
      ws.on('framesent', (event) => {
        try {
          const raw =
            typeof event.payload === 'string'
              ? event.payload
              : Buffer.from(event.payload).toString('utf8');
          const msg = JSON.parse(raw);
          if (msg && ['PROJECT', 'UPDATE', 'CLEAR'].includes(msg.op)) sentFrames.push(msg);
        } catch {
          /* ignore non-JSON frames */
        }
      });
    });
  }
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
    sentFrames,
    close: async () => {
      await operatorContext.close();
      await outputContext.close();
    },
  };
}

async function startProbeServer(port = 0) {
  const server = createServer((_req, res) => {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(
      '<!doctype html><html><head><title>ORIENS origin probe</title></head><body>probe</body></html>',
    );
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  const address = server.address();
  const actualPort = typeof address === 'object' && address ? address.port : port;
  return {
    origin: `http://127.0.0.1:${actualPort}`,
    close: () => new Promise((resolve) => server.close(() => resolve())),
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

test('I. interface-only settings never blank the audience output or publish', async ({
  browser,
}) => {
  const session = await openSession(browser);
  try {
    await waitForRelayConnected(session.operator, true);
    await selectBibleVerse(session.operator, 'John 3:16');
    await projectButton(session.operator).click();
    await expect(session.output.locator('.output-root')).toContainText(/john 3:16/i);
    await expectDelivered(session.operator);
    const before = await session.output.evaluate(() =>
      JSON.parse(localStorage.getItem('oriens-output') || 'null'),
    );

    await session.operator.goto(`${BASE}/#/settings`, { waitUntil: 'domcontentloaded' });
    await session.operator.getByRole('button', { name: /Light Mode/i }).click();
    await expect(session.operator.getByRole('button', { name: /Light Mode/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const quickActionsToggle = session.operator
      .locator('label.toggle-row')
      .filter({ hasText: 'Show Quick Actions panel' });
    await quickActionsToggle.click();
    await expect(
      session.operator.getByRole('checkbox', { name: /Show Quick Actions panel/ }),
    ).not.toBeChecked();
    await quickActionsToggle.click();
    await expect(
      session.operator.getByRole('checkbox', { name: /Show Quick Actions panel/ }),
    ).toBeChecked();
    await new Promise((resolve) => setTimeout(resolve, 250));

    await expect(session.output.locator('.output-root')).toHaveAttribute('data-mode', 'live');
    await expect(session.output.locator('.output-root')).toContainText(/john 3:16/i);
    await expect(session.output.locator('.output-root')).not.toBeEmpty();
    const after = await session.output.evaluate(() =>
      JSON.parse(localStorage.getItem('oriens-output') || 'null'),
    );
    expect(after?.order?.seq).toBe(before?.order?.seq);
    expect(after?.state?.sourceTitle).toBe(before?.state?.sourceTitle);
  } finally {
    await session.close();
  }
});

test('J. one content selection produces exactly one audience publication', async ({ browser }) => {
  const session = await openSession(browser, { captureFrames: true });
  try {
    await waitForRelayConnected(session.operator, true);
    await selectBibleVerse(session.operator, 'John 3:16');
    await projectButton(session.operator).click();
    await expect(session.output.locator('.output-root')).toContainText(/john 3:16/i);
    await expectDelivered(session.operator);
    const before = await session.output.evaluate(
      () => JSON.parse(localStorage.getItem('oriens-output') || 'null')?.order?.seq ?? 0,
    );
    session.sentFrames.length = 0;

    await selectBibleVerse(session.operator, 'John 3:17');
    await expect(session.output.locator('.output-root')).toContainText(/john 3:17/i);
    await expectDelivered(session.operator);
    await new Promise((resolve) => setTimeout(resolve, 300));

    const after = await session.output.evaluate(
      () => JSON.parse(localStorage.getItem('oriens-output') || 'null')?.order?.seq ?? 0,
    );
    expect(after - before).toBe(1);
    const updates = session.sentFrames.filter(
      (frame) => frame.op === 'UPDATE' && JSON.stringify(frame.state ?? '').includes('John 3:17'),
    );
    expect(updates).toHaveLength(1);
    expect(session.sentFrames).toHaveLength(1);
  } finally {
    await session.close();
  }
});

test('K. ticker updates from urgent announcement changes while projecting and stays fixed after Stop', async ({
  browser,
}) => {
  const session = await openSession(browser);
  try {
    await session.operator.goto(`${BASE}/#/settings`, { waitUntil: 'domcontentloaded' });
    await session.operator.getByRole('tab', { name: 'Speaker card & ticker' }).click();
    await session.operator
      .locator('label.toggle-row')
      .filter({ hasText: 'Enable scrolling ticker' })
      .click();
    await expect(
      session.operator.getByRole('checkbox', { name: /Enable scrolling ticker/ }),
    ).toBeChecked();

    await session.operator.goto(`${BASE}/#/announcements`, { waitUntil: 'domcontentloaded' });
    await session.operator.getByRole('button', { name: 'New announcement' }).first().click();
    await session.operator.getByRole('textbox', { name: /^Title\b/ }).fill('Urgent Ticker Notice');
    await session.operator
      .getByLabel('Urgent scrolling text (optional)')
      .fill('First urgent ticker message');
    await session.operator.locator('summary', { hasText: 'Ticker & scheduling options' }).click();
    await session.operator
      .locator('label.toggle-row')
      .filter({ hasText: /^Urgent announcement/ })
      .click();
    await expect(
      session.operator.getByRole('checkbox', { name: /Urgent announcement/ }),
    ).toBeChecked();

    await selectBibleVerse(session.operator, 'John 3:16');
    await projectButton(session.operator).click();
    await expect(session.output.locator('.output-root')).toContainText(/john 3:16/i);
    await expect(session.output.locator('.ticker')).toContainText(/First urgent ticker message/i);
    await expectDelivered(session.operator);

    await session.operator.goto(`${BASE}/#/announcements`, { waitUntil: 'domcontentloaded' });
    await session.operator
      .getByLabel('Urgent scrolling text (optional)')
      .fill('Second urgent ticker message');
    await expect(session.output.locator('.ticker')).toContainText(/Second urgent ticker message/i);
    await expect(session.output.locator('.output-root')).toContainText(/john 3:16/i);
    await expectDelivered(session.operator);

    await stopProjectionButton(session.operator).click();
    await expect(internalPreview(session.operator)).toHaveAttribute('data-projection', 'inactive');
    await session.operator
      .getByLabel('Urgent scrolling text (optional)')
      .fill('Third message while stopped');
    await new Promise((resolve) => setTimeout(resolve, 300));
    await expect(session.output.locator('.ticker')).toContainText(/Second urgent ticker message/i);
    await expect(session.output.locator('.ticker')).not.toContainText(
      /Third message while stopped/i,
    );
  } finally {
    await session.close();
  }
});

test('L. Stop during an asynchronous restore remains authoritative', async ({ browser }) => {
  const session = await openSession(browser);
  try {
    await waitForRelayConnected(session.operator, true);
    await selectBibleVerse(session.operator, 'John 3:16');
    await projectButton(session.operator).click();
    await expect(session.output.locator('.output-root')).toContainText(/john 3:16/i);
    await expectDelivered(session.operator);

    // Delay the first persisted-output IndexedDB read during reload so the
    // restore stays pending while the operator selects, projects and stops.
    await session.operator.addInitScript(() => {
      const originalGet = IDBObjectStore.prototype.get;
      let delayed = false;
      window.__oriensDelayedReadState = { scheduled: false, resolved: false };
      IDBObjectStore.prototype.get = function (...args) {
        const request = originalGet.apply(this, args);
        if (!delayed && this.name === 'output' && args[0] === 'oriens-output') {
          delayed = true;
          window.__oriensDelayedReadState.scheduled = true;
          return new Proxy(request, {
            get(target, prop) {
              const value = target[prop];
              return typeof value === 'function' ? value.bind(target) : value;
            },
            set(target, prop, value) {
              if (prop === 'onsuccess' && typeof value === 'function') {
                target.addEventListener('success', () => {
                  setTimeout(() => {
                    window.__oriensDelayedReadState.resolved = true;
                    value.call(target, new Event('success'));
                  }, 4000);
                });
                return true;
              }
              target[prop] = value;
              return true;
            },
          });
        }
        return request;
      };
    });
    await session.operator.reload({ waitUntil: 'domcontentloaded' });
    await expect(session.operator.locator('.workspace-shell')).toBeVisible();
    await expect
      .poll(() => session.operator.evaluate(() => window.__oriensDelayedReadState?.scheduled))
      .toBe(true);

    await selectBibleVerse(session.operator, 'John 3:17');
    await projectButton(session.operator).click();
    await expect(internalPreview(session.operator)).toHaveAttribute('data-projection', 'active');
    await stopProjectionButton(session.operator).click();
    await expect(internalPreview(session.operator)).toHaveAttribute('data-projection', 'inactive');
    expect(await session.operator.evaluate(() => window.__oriensDelayedReadState?.resolved)).toBe(
      false,
    );

    await expect
      .poll(() => session.operator.evaluate(() => window.__oriensDelayedReadState?.resolved), {
        timeout: 15_000,
      })
      .toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 500));
    await expect(internalPreview(session.operator)).toHaveAttribute('data-projection', 'inactive');
    await expect(session.operator.locator('.workspace-header')).not.toContainText(/Projection on/i);
    await expect(session.output.locator('.output-root')).toContainText(/john 3:17/i);
  } finally {
    await session.close();
  }
});

test('M. reload with conflicting IndexedDB and localStorage records keeps authoritative projection and content', async ({
  browser,
}) => {
  const session = await openSession(browser);
  try {
    await selectBibleVerse(session.operator, 'John 3:16');
    await projectButton(session.operator).click();
    await expect(session.output.locator('.output-root')).toContainText(/john 3:16/i);
    await expectDelivered(session.operator);
    await new Promise((resolve) => setTimeout(resolve, 200));

    const authoritative = await session.operator.evaluate(() => {
      const record = JSON.parse(localStorage.getItem('oriens-output') || 'null');
      if (!record?.state || !record?.order) return null;
      const stale = {
        state: {
          ...record.state,
          sourceTitle: 'STALE MIRROR SHOULD NOT APPLY',
          slide: { ...record.state.slide, title: 'STALE MIRROR SHOULD NOT APPLY' },
        },
        order: {
          session: 'stale-session',
          seq: 1,
          ts: record.order.ts - 120_000,
          messageId: 'stale-session:1',
        },
        cleared: false,
        updatedAt: record.updatedAt - 120_000,
        projectionActive: false,
        projectionRevision: 0,
      };
      localStorage.setItem('oriens-output', JSON.stringify(stale));
      return record;
    });
    expect(authoritative?.projectionActive).toBe(true);

    await session.operator.reload({ waitUntil: 'domcontentloaded' });
    await expect(session.operator.locator('.workspace-shell')).toBeVisible();
    await expect(internalPreview(session.operator)).toHaveAttribute('data-projection', 'active');
    await expect(internalPreview(session.operator)).toContainText(/John 3:16/i);
    await expect(internalPreview(session.operator)).not.toContainText(
      /STALE MIRROR SHOULD NOT APPLY/i,
    );
    await expect(session.operator.locator('.workspace-header')).toContainText(/Projection on/i);
    await expect(session.output.locator('.output-root')).toContainText(/john 3:16/i);
  } finally {
    await session.close();
  }
});

test('N. local relay rejects unapproved browser origins and restricts media CORS', async ({
  browser,
}) => {
  let approvedServer = null;
  let unapprovedServer = null;
  const approvedContext = await browser.newContext();
  const unapprovedContext = await browser.newContext();
  try {
    approvedServer = await startProbeServer(5173);
    unapprovedServer = await startProbeServer(0);

    const approvedPage = await approvedContext.newPage();
    await approvedPage.goto(`${approvedServer.origin}/`, { waitUntil: 'domcontentloaded' });
    const approved = await approvedPage.evaluate(async (relayOrigin) => {
      const put = await fetch(`${relayOrigin}/live/media/e2e-cors`, {
        method: 'PUT',
        headers: { 'Content-Type': 'text/plain' },
        body: 'cors-media-payload',
      });
      const get = await fetch(`${relayOrigin}/live/media/e2e-cors`);
      const text = await get.text();
      const result = {
        putStatus: put.status,
        getStatus: get.status,
        text,
      };
      await fetch(`${relayOrigin}/live/media/e2e-cors`, { method: 'DELETE' });
      return result;
    }, BASE);
    expect(approved.putStatus).toBe(204);
    expect(approved.getStatus).toBe(200);
    expect(approved.text).toBe('cors-media-payload');

    // Browsers do not expose CORS response headers to JavaScript, so verify
    // the exact origin allowlist headers from Node as well.
    const nodePut = await fetch(`${BASE}/live/media/e2e-cors-node`, {
      method: 'PUT',
      headers: { 'Content-Type': 'text/plain', Origin: approvedServer.origin },
      body: 'node-cors-payload',
    });
    expect(nodePut.status).toBe(204);
    expect(nodePut.headers.get('access-control-allow-origin')).toBe(approvedServer.origin);
    expect(nodePut.headers.get('access-control-allow-origin')).not.toBe('*');
    expect(nodePut.headers.get('vary')).toMatch(/Origin/i);
    const nodeGet = await fetch(`${BASE}/live/media/e2e-cors-node`, {
      headers: { Origin: approvedServer.origin },
    });
    expect(nodeGet.status).toBe(200);
    expect(nodeGet.headers.get('access-control-allow-origin')).toBe(approvedServer.origin);
    expect(nodeGet.headers.get('vary')).toMatch(/Origin/i);
    expect(await nodeGet.text()).toBe('node-cors-payload');
    await fetch(`${BASE}/live/media/e2e-cors-node`, {
      method: 'DELETE',
      headers: { Origin: approvedServer.origin },
    });

    const unapprovedPage = await unapprovedContext.newPage();
    await unapprovedPage.goto(`${unapprovedServer.origin}/`, { waitUntil: 'domcontentloaded' });
    const relayOrigin = BASE;
    const wsResult = await unapprovedPage.evaluate((origin) => {
      return new Promise((resolve) => {
        const ws = new WebSocket(`${origin.replace(/^http/, 'ws')}/live?role=operator`);
        let settled = false;
        const finish = (result) => {
          if (settled) return;
          settled = true;
          resolve(result);
        };
        ws.onopen = () => {
          ws.close();
          finish('open');
        };
        ws.onerror = () => finish('error');
        ws.onclose = () => finish('closed');
        setTimeout(() => finish('timeout'), 4000);
      });
    }, relayOrigin);
    expect(wsResult).not.toBe('open');

    const mediaResult = await unapprovedPage.evaluate(async (origin) => {
      try {
        const response = await fetch(`${origin}/live/media/_ping`);
        return { ok: true, status: response.status };
      } catch (error) {
        return { ok: false, error: String(error) };
      }
    }, relayOrigin);
    expect(mediaResult.ok).toBe(false);
  } finally {
    await approvedContext.close().catch(() => {});
    await unapprovedContext.close().catch(() => {});
    await approvedServer?.close().catch(() => {});
    await unapprovedServer?.close().catch(() => {});
  }
});
