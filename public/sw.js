/* ORIENS service worker — offline app shell and static asset cache.
 * Generated/maintained as a static file; version is injected at build time via
 * the cache version constant below and updated on every release.
 *
 * Caching strategy:
 *  - App shell (index.html, built JS/CSS, offline fallback): precache + stale-
 *    while-revalidate for the shell document, cache-first for immutable
 *    fingerprinted /assets/* and /fonts/* assets.
 *  - Bundled Bible translations (/translations/*.json): cache-first with a
 *    background refresh; all 13 bundled translations are cached on first
 *    install/fetch so offline Bible study works without internet.
 *  - Same-origin GET requests only; API/relay endpoints (/live/*) and range
 *    requests are never cached.
 *  - Navigation requests fall back to the cached app shell when offline; a
 *    missing uncached static asset returns a clear offline fallback response
 *    instead of a blank screen.
 *  - Updates wait until the page explicitly sends SKIP_WAITING (never during
 *    active projection); activation removes old versioned caches so users are
 *    not left permanently on an outdated version.
 */
const CACHE_VERSION = '__ORIENS_SW_VERSION__';
const SHELL_CACHE = `oriens-shell-${CACHE_VERSION}`;
const ASSET_CACHE = `oriens-assets-${CACHE_VERSION}`;
const TRANSLATION_CACHE = `oriens-translations-${CACHE_VERSION}`;
const OFFLINE_URL = '/offline.html';
const BUNDLED_TRANSLATION_FILES = [
  'asv.json',
  'bbe.json',
  'bsb.json',
  'darby.json',
  'dra.json',
  'gnv.json',
  'kjv.json',
  'msb.json',
  'rv.json',
  'web.json',
  'webster.json',
  'wmb.json',
  'ylt.json',
];
const PRECACHE_PATHS = [
  '/',
  '/index.html',
  OFFLINE_URL,
  '/favicon.svg',
  '/fonts/anton-latin-400.woff2',
  '/fonts/plus-jakarta-sans-latin-400-800.woff2',
  '/fonts/space-mono-latin-400.woff2',
  '/fonts/space-mono-latin-700.woff2',
];
const BUILD_MANIFEST_URL = '/sw-assets.json';

function isCacheableAsset(pathname) {
  return (
    pathname.startsWith('/assets/') ||
    pathname.startsWith('/fonts/') ||
    pathname === '/favicon.svg' ||
    pathname === '/' ||
    pathname === '/index.html' ||
    pathname === OFFLINE_URL
  );
}

function isTranslation(pathname) {
  return /^\/translations\/[a-z0-9-]+\.json$/i.test(pathname);
}

function isRelayOrApi(pathname) {
  return pathname.startsWith('/live/') || pathname.startsWith('/api/');
}

async function cacheBuiltAssets(cache) {
  try {
    const response = await fetch(BUILD_MANIFEST_URL, { cache: 'no-store' });
    if (!response.ok) return;
    const manifest = await response.json();
    const urls = Array.isArray(manifest?.assets) ? manifest.assets : [];
    await Promise.all(
      urls
        .filter((url) => typeof url === 'string' && url.startsWith('/'))
        .map(async (url) => {
          try {
            await cache.add(new Request(url, { cache: 'reload' }));
          } catch {
            /* one missing optional asset should not abort install */
          }
        }),
    );
  } catch {
    /* manifest unavailable (dev): individual asset fetches still cache lazily */
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const shell = await caches.open(SHELL_CACHE);
      // Precache core shell files; tolerate individual failures so a partial
      // first visit can still install and retry later.
      await Promise.all(
        PRECACHE_PATHS.map(async (path) => {
          try {
            await shell.add(new Request(path, { cache: 'reload' }));
          } catch {
            /* ignore */
          }
        }),
      );
      const assets = await caches.open(ASSET_CACHE);
      await cacheBuiltAssets(assets);
      const translations = await caches.open(TRANSLATION_CACHE);
      await Promise.all(
        BUNDLED_TRANSLATION_FILES.map(async (file) => {
          try {
            await translations.add(new Request(`/translations/${file}`, { cache: 'reload' }));
          } catch {
            /* a failed download is retried on demand */
          }
        }),
      );
      // Updates NEVER activate themselves. The page checks authoritative
      // projection state and sends SKIP_WAITING only after an explicit,
      // safe activation decision (never during active projection).
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter(
            (key) =>
              key.startsWith('oriens-shell-') ||
              key.startsWith('oriens-assets-') ||
              key.startsWith('oriens-translations-'),
          )
          .filter((key) => key !== SHELL_CACHE && key !== ASSET_CACHE && key !== TRANSLATION_CACHE)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;
  if (data.type === 'SKIP_WAITING') {
    void self.skipWaiting();
  } else if (data.type === 'GET_VERSION') {
    const port = event.ports && event.ports[0];
    if (port) port.postMessage({ version: CACHE_VERSION });
  }
});

async function networkFirstShell(request) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      // Store the latest shell document under both its URL and /index.html.
      cache.put(request, response.clone()).catch(() => undefined);
      if (new URL(request.url).pathname !== '/index.html') {
        cache.put('/index.html', response.clone()).catch(() => undefined);
      }
    }
    return response;
  } catch {
    const cached =
      (await cache.match(request, { ignoreSearch: true })) ||
      (await cache.match('/index.html')) ||
      (await cache.match(OFFLINE_URL));
    if (cached) return cached;
    return offlineFallbackResponse(request);
  }
}

async function cacheFirstAsset(request) {
  const cache = await caches.open(ASSET_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response && response.ok && response.status === 200) {
      cache.put(request, response.clone()).catch(() => undefined);
    }
    return response;
  } catch {
    return offlineFallbackResponse(request);
  }
}

async function cacheFirstTranslation(request) {
  const cache = await caches.open(TRANSLATION_CACHE);
  const cached = await cache.match(request);
  if (cached) {
    // Refresh quietly in the background when internet is available.
    fetch(request)
      .then((response) => {
        if (response && response.ok) cache.put(request, response.clone()).catch(() => undefined);
      })
      .catch(() => undefined);
    return cached;
  }
  try {
    const response = await fetch(request);
    if (response && response.ok) cache.put(request, response.clone()).catch(() => undefined);
    return response;
  } catch {
    return offlineFallbackResponse(request);
  }
}

async function staleWhileRevalidateShell(request) {
  const cache = await caches.open(SHELL_CACHE);
  const cached = await cache.match(request, { ignoreSearch: true });
  const network = fetch(request)
    .then((response) => {
      if (response && response.ok) cache.put(request, response.clone()).catch(() => undefined);
      return response;
    })
    .catch(() => null);
  if (cached) return cached;
  const response = await network;
  if (response) return response;
  return (
    (await cache.match('/index.html')) ||
    (await cache.match(OFFLINE_URL)) ||
    offlineFallbackResponse()
  );
}

function offlineFallbackResponse(request) {
  const url = request && request.url ? request.url : '';
  if (request && request.mode === 'navigate') {
    return caches
      .match(OFFLINE_URL)
      .then(
        (cached) =>
          cached ||
          new Response(
            '<!doctype html><html><body><h1>ORIENS is offline</h1><p>Open ORIENS once while online to cache the app.</p></body></html>',
            { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
          ),
      );
  }
  if (/\.json(\?|$)/i.test(url)) {
    return new Response(JSON.stringify({ error: 'Offline and not cached' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }
  return new Response('Offline and this resource is not cached.', {
    status: 503,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }
  // Never intercept cross-origin requests or the local relay/WebSocket/media
  // endpoints. Range requests (video/audio) are also left alone.
  if (url.origin !== self.location.origin) return;
  if (isRelayOrApi(url.pathname)) return;
  if (request.headers.has('range')) return;

  if (request.mode === 'navigate') {
    // Routes (#/bible, #/output etc.) share /index.html; hash is client-side.
    event.respondWith(networkFirstShell(request));
    return;
  }
  if (isTranslation(url.pathname)) {
    event.respondWith(cacheFirstTranslation(request));
    return;
  }
  if (isCacheableAsset(url.pathname)) {
    if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/fonts/')) {
      event.respondWith(cacheFirstAsset(request));
    } else {
      event.respondWith(staleWhileRevalidateShell(request));
    }
    return;
  }
  if (url.pathname === BUILD_MANIFEST_URL) {
    event.respondWith(cacheFirstAsset(request));
  }
});
