import { test, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.E2E_PORT || 4173);
const BASE = process.env.E2E_BASE_URL || `http://127.0.0.1:${PORT}`;
const SHOTS_DIR = path.join(ROOT, 'test-results', 'visual-regression');

let serverProcess = null;
let referenceServer = null;
let referenceBase = '';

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

function startReferenceServer() {
  const mime = {
    '.html': 'text/html; charset=utf-8',
    '.woff2': 'font/woff2',
    '.css': 'text/css; charset=utf-8',
  };
  return new Promise((resolve, reject) => {
    const server = createServer((req, res) => {
      const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
      let filePath = null;
      if (pathname.startsWith('/fonts/')) {
        filePath = path.join(ROOT, 'public', pathname);
      } else if (/^\/lfc-[a-z-]+\.html$/.test(pathname)) {
        filePath = path.join(ROOT, 'references', pathname.slice(1));
      }
      if (!filePath || !fs.existsSync(filePath)) {
        res.statusCode = 404;
        res.end('Not found');
        return;
      }
      res.statusCode = 200;
      res.setHeader('Content-Type', mime[path.extname(filePath)] || 'application/octet-stream');
      res.end(fs.readFileSync(filePath));
    });
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      resolve({ server, origin: `http://127.0.0.1:${port}` });
    });
  });
}

const ANNOUNCEMENT_TITLE = {
  label: 'Announcement Bulletin',
  title: 'This week at *Living Faith* Otukpo',
  description: 'Home of Signs and Wonders\n8 St. Anne’s Road, GRA, Otukpo',
};
const ANNOUNCEMENT_CONTENT = {
  label: 'Sunday services',
  title: 'Join us this *Sunday*',
  description: '7:00 AM | First Service\n9:00 AM | Second Service',
};
const PRAYER_TEXT =
  'Father, thank You for gathering great multitude into our 2026 Shiloh Special Thanksgiving Services and for granting every worshipper the balance of their Shiloh blessings via the mystery of thanksgiving and praise';
const PRAYER_REFERENCE = 'Psa. 118:23';
const PRAYER_SCRIPTURE = "This is the Lord's doing; it is marvellous in our eyes.";
const HYMN_TITLE = 'I Am So Glad That Our Father in Heaven';
const HYMN_AUTHOR = 'Philip P. Bliss';
const HYMN_SECTIONS = [
  {
    label: 'Verse 1',
    text: 'I am so glad that our Father in heaven,\nTells of His love in the Book He has given;\nWonderful things in the Bible I see,\nThis is the dearest, that Jesus loves me.',
  },
  {
    label: 'Chorus',
    text: 'I am so glad that Jesus loves me,\nJesus loves me, Jesus loves me;\nI am so glad that Jesus loves me,\nJesus loves even me.',
  },
  {
    label: 'Verse 2',
    text: 'Though I forget Him and wander away,\nStill He doth love me wherever I stray;\nBack to His dear loving arms would I flee,\nWhen I remember that Jesus loves me.',
  },
];
const BIBLE_REFERENCE = 'John 3:16';

function seededAppData() {
  return {
    schemaVersion: 1,
    hymns: [
      {
        id: 'hymn-visual',
        title: HYMN_TITLE,
        author: HYMN_AUTHOR,
        composer: '',
        verses: [],
        refrain: '',
        sections: HYMN_SECTIONS.map((section, index) => ({
          id: `sec-${index + 1}`,
          label: section.label,
          text: section.text,
        })),
        tags: [],
        collection: '',
        createdAt: '',
        updatedAt: '',
      },
    ],
    prayerCategories: [],
    prayers: [
      {
        id: 'prayer-visual',
        title: 'First Service',
        text: PRAYER_TEXT,
        reference: PRAYER_REFERENCE,
        scriptureText: PRAYER_SCRIPTURE,
        createdAt: '',
        updatedAt: '',
      },
    ],
    notes: [],
    choirLyrics: [
      {
        id: 'choir-visual',
        title: 'Choir Song',
        lines: ['Line one of the choir song', 'Line two of the choir song'],
        createdAt: '',
        updatedAt: '',
      },
    ],
    announcements: [
      {
        id: 'ann-title',
        title: ANNOUNCEMENT_TITLE.title,
        description: ANNOUNCEMENT_TITLE.description,
        label: ANNOUNCEMENT_TITLE.label,
        slideType: 'title',
        bgVariant: 2,
        date: '',
        expiryDate: '',
        urgent: false,
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 'ann-content',
        title: ANNOUNCEMENT_CONTENT.title,
        description: ANNOUNCEMENT_CONTENT.description,
        label: ANNOUNCEMENT_CONTENT.label,
        slideType: 'content',
        bgVariant: 2,
        date: '',
        expiryDate: '',
        urgent: false,
        createdAt: '',
        updatedAt: '',
      },
    ],
    speakers: [],
    sermons: [],
    testimonies: [],
    media: [],
    programmes: [],
    presentations: [],
    manualPassages: [],
    translations: [],
    activeProgrammeId: null,
  };
}

async function seedAppData(page, data) {
  await page.goto(`${BASE}/offline.html`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(async (appData) => {
    await new Promise((resolve, reject) => {
      const request = indexedDB.open('shiloh-db', 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
        if (!db.objectStoreNames.contains('translations')) db.createObjectStore('translations');
        if (!db.objectStoreNames.contains('media')) db.createObjectStore('media');
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('kv', 'readwrite');
        tx.objectStore('kv').put(appData, 'app-data');
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      };
    });
  }, data);
}

async function waitForOfflineCaches(page) {
  await expect
    .poll(
      async () =>
        page.evaluate(async () => {
          if (!('serviceWorker' in navigator)) return { ready: false, js: false };
          const reg = await navigator.serviceWorker.ready.catch(() => null);
          const keys = await caches.keys();
          let js = false;
          for (const key of keys) {
            const cache = await caches.open(key);
            for (const request of await cache.keys()) {
              const url = new URL(request.url);
              if (url.pathname.startsWith('/assets/') && url.pathname.endsWith('.js')) js = true;
            }
          }
          return { ready: Boolean(reg?.active), js };
        }),
      { timeout: 90_000 },
    )
    .toMatchObject({ ready: true, js: true });
}

async function waitForRelayConnected(page) {
  const meta = page.locator('.internal-preview .internal-preview-meta');
  await expect(meta).toContainText(/Relay connected/i);
}

function internalPreview(page) {
  return page.locator('.internal-preview');
}

async function openSeededSession(browser, route) {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  const operatorContext = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  const outputContext = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
  });
  const operator = await operatorContext.newPage();
  const output = await outputContext.newPage();
  await seedAppData(operator, seededAppData());
  await operator.goto(`${BASE}/#/${route}`, { waitUntil: 'domcontentloaded' });
  await expect(operator.locator('.workspace-shell')).toBeVisible();
  await output.goto(`${BASE}/#/output`, { waitUntil: 'domcontentloaded' });
  await expect(output.locator('.output-root')).toBeVisible();
  await output.addStyleTag({ content: '.output-hint{display:none!important}' });
  await waitForRelayConnected(operator);
  return {
    operator,
    output,
    operatorContext,
    outputContext,
    close: async () => {
      await operatorContext.close();
      await outputContext.close();
    },
  };
}

async function projectPreview(operator) {
  await internalPreview(operator).getByRole('button', { name: 'Project', exact: true }).click();
}

async function screenshotOutput(output, name) {
  const file = path.join(SHOTS_DIR, `${name}-integrated.png`);
  await output.waitForTimeout(700);
  await output.screenshot({ path: file });
  return file;
}

async function openReferencePage(browser, file, localStorageEntries, afterLoad) {
  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort());
  await page.addInitScript((entries) => {
    for (const [key, value] of Object.entries(entries)) {
      try {
        localStorage.setItem(key, JSON.stringify(value));
      } catch {
        /* ignore */
      }
    }
  }, localStorageEntries);
  await page.goto(`${referenceBase}/${file}`, { waitUntil: 'domcontentloaded' });
  const fontsCss = `
    @font-face{font-family:'Anton';font-style:normal;font-weight:400;src:url('${referenceBase}/fonts/anton-latin-400.woff2') format('woff2')}
    @font-face{font-family:'Plus Jakarta Sans';font-style:normal;font-weight:400 800;src:url('${referenceBase}/fonts/plus-jakarta-sans-latin-400-800.woff2') format('woff2')}
    @font-face{font-family:'Space Mono';font-style:normal;font-weight:400;src:url('${referenceBase}/fonts/space-mono-latin-400.woff2') format('woff2')}
    @font-face{font-family:'Space Mono';font-style:normal;font-weight:700;src:url('${referenceBase}/fonts/space-mono-latin-700.woff2') format('woff2')}
    html,body{background:#000!important;overflow:hidden!important;margin:0!important}
    .wrap{max-width:none!important;padding:0!important}
    .wrap>h1,.wrap>.sub,.wrap>.bar,.wrap>.imr,.wrap>.grid>div:last-child,.wrap>.grid>div>.ctl,.wrap>.grid>div>.hint,.wrap>.grid>div>.card{display:none!important}
    .grid{display:block!important}
    .fsw{margin:0!important;display:block!important}
    .stg{position:fixed!important;inset:0!important;width:1920px!important;height:1080px!important;aspect-ratio:auto!important;border-radius:0!important;box-shadow:none!important;margin:0!important}
  `;
  await page.addStyleTag({ content: fontsCss });
  await page.evaluate(() => document.fonts.ready);
  if (afterLoad) await afterLoad(page);
  await page.waitForTimeout(750);
  return { context, page };
}

async function screenshotReference(page, name) {
  const file = path.join(SHOTS_DIR, `${name}-reference.png`);
  // Wait for the bundled fonts and trigger the reference ResizeObserver fitS()
  // so both reference and integrated templates are measured with final fonts.
  await page.evaluate(async () => {
    await document.fonts.load('800 84px "Plus Jakarta Sans"');
    await document.fonts.load('400 84px "Anton"');
    await document.fonts.load('700 24px "Space Mono"');
    await document.fonts.ready;
    const stg = document.querySelector('.stg');
    if (stg instanceof HTMLElement) {
      stg.style.setProperty('width', '1919px', 'important');
      void stg.offsetWidth;
      stg.style.setProperty('width', '1920px', 'important');
    }
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: file });
  return file;
}

async function compareScreenshots(browser, referencePath, integratedPath) {
  const reference = fs.readFileSync(referencePath).toString('base64');
  const integrated = fs.readFileSync(integratedPath).toString('base64');
  const page = await browser.newPage();
  try {
    const result = await page.evaluate(
      async ({ a, b }) => {
        const load = (src) =>
          new Promise((resolve, reject) => {
            const image = new Image();
            image.onload = () => resolve(image);
            image.onerror = reject;
            image.src = src;
          });
        const [refImg, intImg] = await Promise.all([
          load(`data:image/png;base64,${a}`),
          load(`data:image/png;base64,${b}`),
        ]);
        const width = 1920;
        const height = 1080;
        const read = (image) => {
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(image, 0, 0, width, height);
          return ctx.getImageData(0, 0, width, height).data;
        };
        const refData = read(refImg);
        const intData = read(intImg);
        let diffPixels = 0;
        let totalDiff = 0;
        const threshold = 24;
        for (let i = 0; i < refData.length; i += 4) {
          const dr = Math.abs(refData[i] - intData[i]);
          const dg = Math.abs(refData[i + 1] - intData[i + 1]);
          const db = Math.abs(refData[i + 2] - intData[i + 2]);
          const max = Math.max(dr, dg, db);
          totalDiff += (dr + dg + db) / 3;
          if (max > threshold) diffPixels += 1;
        }
        const pixels = width * height;
        return {
          diffPercent: (diffPixels / pixels) * 100,
          meanAbsDiff: totalDiff / pixels,
          refWidth: refImg.naturalWidth,
          refHeight: refImg.naturalHeight,
          intWidth: intImg.naturalWidth,
          intHeight: intImg.naturalHeight,
        };
      },
      { a: reference, b: integrated },
    );
    return result;
  } finally {
    await page.close();
  }
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  await startServer();
  const started = await startReferenceServer();
  referenceServer = started.server;
  referenceBase = started.origin;
});

test.afterAll(async () => {
  await stopServer();
  if (referenceServer) {
    await new Promise((resolve) => referenceServer.close(() => resolve()));
    referenceServer = null;
  }
});

test.beforeEach(async () => {
  if (!(await isServerUp())) await startServer();
});

test('9. integrated templates render offline from cached app assets and persisted output', async ({
  browser,
}) => {
  const session = await openSeededSession(browser, 'announcements');
  try {
    await waitForOfflineCaches(session.operator);
    await waitForOfflineCaches(session.output);
    await session.operator
      .locator('.production-item-main')
      .filter({ hasText: 'Join us this' })
      .first()
      .click();
    await projectPreview(session.operator);
    await expect(session.output.locator('.feature-template-host h2')).toContainText(
      'Join us this Sunday',
    );
    await expect(session.output.locator('.feature-template-host .it2')).toHaveCount(2);
    // Allow the display to persist the accepted output, then go offline.
    await session.output.waitForTimeout(500);
    await session.operatorContext.setOffline(true);
    await session.outputContext.setOffline(true);
    await session.output.reload({ waitUntil: 'domcontentloaded' });
    await expect(session.output.locator('.output-root')).toHaveAttribute('data-mode', 'live');
    await expect(session.output.locator('.feature-template-host h2')).toContainText(
      'Join us this Sunday',
    );
    await expect(session.output.locator('.feature-template-host .it2')).toHaveCount(2);
    await session.operator.reload({ waitUntil: 'domcontentloaded' });
    await expect(session.operator.locator('.workspace-shell')).toBeVisible();
    await expect(
      session.operator.locator('.internal-preview .feature-template-host h2'),
    ).toContainText('Join us this Sunday');
    await session.operatorContext.setOffline(false);
    await session.outputContext.setOffline(false);
  } finally {
    await session.close();
  }
});

test('1. announcement title slide matches the original HTML reference at 1920x1080', async ({
  browser,
}) => {
  const session = await openSeededSession(browser, 'announcements');
  try {
    await session.operator
      .locator('.production-item-main')
      .filter({ hasText: 'This week at' })
      .first()
      .click();
    await expect(internalPreview(session.operator)).toContainText(/This week at/i);
    await projectPreview(session.operator);
    await expect(session.output.locator('.feature-template-host h2')).toContainText(
      'This week at Living Faith Otukpo',
    );
    const integrated = await screenshotOutput(session.output, 'announcement-title');
    const ref = await openReferencePage(browser, 'lfc-announcement-display.html', {
      lfc_ad_sets: [
        {
          name: 'Visual',
          slides: [
            {
              lab: ANNOUNCEMENT_TITLE.label,
              h: ANNOUNCEMENT_TITLE.title,
              body: ANNOUNCEMENT_TITLE.description,
            },
          ],
        },
      ],
      lfc_ad_ui: { set: 0, i: 0, fh: 6.6, fb: 2.8, caps: false, dim: 0.4, bg: '', edit: -1 },
    });
    try {
      const reference = await screenshotReference(ref.page, 'announcement-title');
      const diff = await compareScreenshots(browser, reference, integrated);
      console.log('announcement-title diff', diff);
      expect(diff.refWidth).toBe(1920);
      expect(diff.refHeight).toBe(1080);
      expect(diff.diffPercent).toBeLessThan(2.5);
    } finally {
      await ref.context.close();
    }
  } finally {
    await session.close();
  }
});

test('2. announcement content slide with service/time columns matches the original HTML reference', async ({
  browser,
}) => {
  const session = await openSeededSession(browser, 'announcements');
  try {
    await session.operator
      .locator('.production-item-main')
      .filter({ hasText: 'Join us this' })
      .first()
      .click();
    await projectPreview(session.operator);
    await expect(session.output.locator('.feature-template-host .it2')).toHaveCount(2);
    const integrated = await screenshotOutput(session.output, 'announcement-content');
    const ref = await openReferencePage(browser, 'lfc-announcement-display.html', {
      lfc_ad_sets: [
        {
          name: 'Visual',
          slides: [
            {
              lab: ANNOUNCEMENT_CONTENT.label,
              h: ANNOUNCEMENT_CONTENT.title,
              body: ANNOUNCEMENT_CONTENT.description,
            },
          ],
        },
      ],
      lfc_ad_ui: { set: 0, i: 0, fh: 6.6, fb: 2.8, caps: false, dim: 0.4, bg: '', edit: -1 },
    });
    try {
      const reference = await screenshotReference(ref.page, 'announcement-content');
      const diff = await compareScreenshots(browser, reference, integrated);
      console.log('announcement-content diff', diff);
      expect(diff.diffPercent).toBeLessThan(2.5);
    } finally {
      await ref.context.close();
    }
  } finally {
    await session.close();
  }
});

test('3. prayer presentation matches the original HTML reference at 1920x1080', async ({
  browser,
}) => {
  const session = await openSeededSession(browser, 'prayer');
  try {
    await session.operator
      .locator('.production-item-main')
      .filter({ hasText: 'First Service' })
      .first()
      .click();
    await projectPreview(session.operator);
    await expect(session.output.locator('.feature-template-host .tg')).toContainText(
      'Intercession 1',
    );
    await expect(session.output.locator('.feature-template-host .sc3 q')).toContainText(
      'marvellous in our eyes',
    );
    const integrated = await screenshotOutput(session.output, 'prayer');
    const ref = await openReferencePage(
      browser,
      'lfc-prayer-display.html',
      {
        lfc_pd_sets: [
          {
            name: 'Visual',
            days: [
              {
                title: 'Monday',
                it: [[PRAYER_TEXT, PRAYER_REFERENCE, PRAYER_SCRIPTURE]],
              },
            ],
          },
        ],
        lfc_pd_ui: {
          set: 0,
          day: 0,
          fs: 4.6,
          caps: false,
          showlab: true,
          pick: [{ n: 'First Service', d: 0, i: 1 }],
        },
      },
      async (page) => {
        // The reference sidebar is hidden by the capture stylesheet, so trigger
        // the same Show button click programmatically.
        await page.evaluate(() => {
          const button = document.querySelector('#picks [data-a="pk"]');
          if (button instanceof HTMLElement) button.click();
        });
        await expect(page.locator('.svl')).toContainText('First Service');
      },
    );
    try {
      const reference = await screenshotReference(ref.page, 'prayer');
      const diff = await compareScreenshots(browser, reference, integrated);
      console.log('prayer diff', diff);
      expect(diff.diffPercent).toBeLessThan(2.5);
    } finally {
      await ref.context.close();
    }
  } finally {
    await session.close();
  }
});

test('4-6. hymn title, verse and chorus match the original HTML reference at 1920x1080', async ({
  browser,
}) => {
  const session = await openSeededSession(browser, 'hymns');
  try {
    await session.operator
      .locator('.hymn-result-main')
      .filter({ hasText: HYMN_TITLE })
      .first()
      .click();
    await projectPreview(session.operator);
    await expect(session.output.locator('.feature-template-host .ttl')).toContainText(HYMN_TITLE);
    const titleIntegrated = await screenshotOutput(session.output, 'hymn-title');

    const nextButton = session.operator
      .locator('#workspace-quick-actions .qa-actions')
      .getByRole('button', { name: 'Next', exact: true });
    await nextButton.click();
    await expect(session.output.locator('.feature-template-host .tg2')).toContainText('Verse 1');
    const verseIntegrated = await screenshotOutput(session.output, 'hymn-verse');

    await nextButton.click();
    await expect(session.output.locator('.feature-template-host .tg2')).toContainText('Chorus');
    const chorusIntegrated = await screenshotOutput(session.output, 'hymn-chorus');

    const ref = await openReferencePage(browser, 'lfc-hymn-display.html', {
      lfc_hd_h: [
        {
          t: HYMN_TITLE,
          a: HYMN_AUTHOR,
          kind: 'hymn',
          secs: HYMN_SECTIONS.map((section) => ({ l: section.label, t: section.text })),
        },
      ],
      lfc_hd_ui: { hy: 0, fs: 4.4, caps: false, each: false, q: '' },
    });
    try {
      const titleRef = await screenshotReference(ref.page, 'hymn-title');
      await ref.page.locator('.sa.r').click();
      await expect(ref.page.locator('.tg2')).toContainText('Verse 1');
      await ref.page.waitForTimeout(750);
      const verseRef = await screenshotReference(ref.page, 'hymn-verse');
      await ref.page.locator('.sa.r').click();
      await expect(ref.page.locator('.tg2')).toContainText('Chorus');
      await ref.page.waitForTimeout(750);
      const chorusRef = await screenshotReference(ref.page, 'hymn-chorus');

      for (const [label, reference, integrated] of [
        ['hymn-title', titleRef, titleIntegrated],
        ['hymn-verse', verseRef, verseIntegrated],
        ['hymn-chorus', chorusRef, chorusIntegrated],
      ]) {
        const diff = await compareScreenshots(browser, reference, integrated);
        console.log(`${label} diff`, diff);
        expect(diff.diffPercent).toBeLessThan(2.5);
      }
    } finally {
      await ref.context.close();
    }
  } finally {
    await session.close();
  }
});

test('7. choir lyrics render as a bottom-anchored lower-third at 1920x1080', async ({
  browser,
}) => {
  const session = await openSeededSession(browser, 'choir-lyrics');
  try {
    await session.operator
      .locator('.production-item-main')
      .filter({ hasText: 'Choir Song' })
      .first()
      .click();
    await projectPreview(session.operator);
    await expect(session.output.locator('.ref-choir-line')).toContainText('Line one');
    const integrated = await screenshotOutput(session.output, 'choir');
    expect(fs.existsSync(integrated)).toBe(true);

    const geometry = await session.output.evaluate(() => {
      const canvas = document.querySelector('.stage-canvas')?.getBoundingClientRect();
      const liner = document.querySelector('.choir-liner')?.getBoundingClientRect();
      const content = document.querySelector('.feature-choir-liner .feature-content');
      if (!canvas || !liner) return null;
      return {
        canvasTop: canvas.top,
        canvasBottom: canvas.bottom,
        canvasHeight: canvas.height,
        linerTop: liner.top,
        linerBottom: liner.bottom,
        justifyContent: content ? getComputedStyle(content).justifyContent : null,
      };
    });
    expect(geometry).toBeTruthy();
    expect(geometry.justifyContent).toBe('flex-end');
    // The lyric liner sits in the lower portion of the 1080px audience canvas.
    expect(geometry.linerTop).toBeGreaterThan(geometry.canvasTop + geometry.canvasHeight * 0.55);
    expect(Math.abs(geometry.canvasBottom - geometry.linerBottom)).toBeLessThan(4);

    const transparency = await session.output.evaluate(() => {
      const outputRoot = document.querySelector('.output-root');
      const canvas = document.querySelector('.stage-canvas');
      const slide = document.querySelector('.slide.feature-choir-liner');
      return {
        body: getComputedStyle(document.body).backgroundColor,
        outputRoot: outputRoot ? getComputedStyle(outputRoot).backgroundColor : null,
        canvas: canvas ? getComputedStyle(canvas).backgroundColor : null,
        slide: slide ? getComputedStyle(slide).backgroundColor : null,
      };
    });
    for (const color of Object.values(transparency)) {
      expect(color).toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
    }
  } finally {
    await session.close();
  }
});

test('8. Bible passage renders correctly at 1920x1080', async ({ browser }) => {
  const session = await openSeededSession(browser, 'bible');
  try {
    await expect(session.operator.locator('.internal-preview')).toContainText(
      new RegExp(BIBLE_REFERENCE.replace(':', '\\s*:?\\s*'), 'i'),
    );
    await projectPreview(session.operator);
    await expect(session.output.locator('.ref-bible-body')).toContainText('For God so loved');
    await expect(session.output.locator('.feature-reference')).toContainText(BIBLE_REFERENCE);
    const integrated = await screenshotOutput(session.output, 'bible');
    expect(fs.existsSync(integrated)).toBe(true);
  } finally {
    await session.close();
  }
});

test('10. Clear Output clears the audience output independently of the internal preview', async ({
  browser,
}) => {
  const session = await openSeededSession(browser, 'prayer');
  try {
    await session.operator
      .locator('.production-item-main')
      .filter({ hasText: 'First Service' })
      .first()
      .click();
    await projectPreview(session.operator);
    await expect(session.output.locator('.feature-template-host .tg')).toContainText(
      'Intercession 1',
    );
    await session.operator
      .locator('#workspace-quick-actions')
      .getByRole('button', { name: 'Clear output', exact: true })
      .click();
    await expect(session.output.locator('.output-root')).toHaveAttribute('data-mode', 'hidden');
    // The internal preview remains intact; Clear Output only clears the output.
    await expect(internalPreview(session.operator)).toContainText('Intercession 1');
  } finally {
    await session.close();
  }
});

test('11. Bible guided reference entry waits for chapter/verse and never selects 1:1 prematurely', async ({
  browser,
}) => {
  const session = await openSeededSession(browser, 'bible');
  try {
    const input = session.operator.getByRole('textbox', { name: 'Bible reference' });
    await expect(input).toBeVisible();
    await expect(session.operator.locator('.internal-preview')).toContainText(/John 3:16/i);

    await input.fill('Joh');
    await input.press('ArrowDown');
    await input.press('Enter');
    await expect(input).toHaveValue('John ');
    await expect(session.operator.locator('.ref-stage-chip.active')).toContainText('Chapter');
    await expect(session.operator.locator('.internal-preview')).not.toContainText(/John 1:1/i);
    await expect(session.operator.locator('.internal-preview')).toContainText(/John 3:16/i);
    // Nothing has been published before Project.
    await expect(session.output.locator('.output-root')).toHaveAttribute('data-mode', 'hidden');

    // Incomplete chapter entry cannot resolve.
    await input.press('Enter');
    await expect(session.operator.getByRole('alert')).toContainText(/chapter/i);
    await expect(session.operator.locator('.internal-preview')).toContainText(/John 3:16/i);

    await input.fill('3');
    await expect(input).toHaveValue('John 3');
    await input.press('Space');
    await expect(input).toHaveValue('John 3:');
    await input.fill('16');
    await expect(input).toHaveValue('John 3:16');
    await input.press('Space');
    await expect(input).toHaveValue('John 3:16-');
    await input.fill('17');
    await expect(input).toHaveValue('John 3:16-17');
    await input.press('Enter');
    await expect(session.operator.locator('.internal-preview')).toContainText(/John 3:16-17/i);
  } finally {
    await session.close();
  }
});
