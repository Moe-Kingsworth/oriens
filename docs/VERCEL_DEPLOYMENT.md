# Vercel deployment

ORIENS is a static Vite application and can be hosted on Vercel. The build
outputs `dist/` and the repository's `vercel.json` SPA rewrite keeps hash
routes (`#/bible`, `#/output`, etc.) working.

## Offline support (service worker)

`npm run build` runs `scripts/build-service-worker.mjs` after `vite build`. It:

- copies `public/sw.js` and `public/offline.html` into `dist/`,
- writes `dist/sw-assets.json` listing the fingerprinted JS/CSS assets and local
  fonts of the current build,
- injects a deterministic cache version into `dist/sw.js`.

The service worker (`/sw.js`, served with `Cache-Control: no-cache`):

- precaches the app shell (`/`, `/index.html`, `offline.html`, local fonts) and
  the exact built JS/CSS assets from `/sw-assets.json`,
- precaches all 13 bundled Bible translations (`/translations/*.json`) so Bible
  reading, translation switching, dual translation and local search work after
  disconnection,
- caches same-origin static assets and navigations; offline refreshes use the
  cached shell, with `offline.html` as a final fallback,
- never caches `/live/*` (relay/media/WebSocket handshake endpoints), `/api/*`,
  non-GET requests, cross-origin requests or range requests, so it does not
  interfere with BroadcastChannel, IndexedDB or the local relay,
- deletes old versioned caches on activation (`oriens-shell-*`,
  `oriens-assets-*`, `oriens-translations-*`) and the registration code uses
  `updateViaCache: 'none'` and a single safe reload on `controllerchange` so
  users are not left permanently on an outdated version.

The browser registers `/sw.js` for both the control panel and `/#/output`
audience output after the first online load. Routes and hash navigation require
no server requests; the app shell and data stay available offline.

## OBS Studio URLs on Vercel

Use exactly two URLs:

1. Control Panel: `https://shiloh-six.vercel.app/`
2. Audience Output (single OBS Browser Source): `https://shiloh-six.vercel.app/#/output`

Vercel cannot host WebSockets, so to connect an OBS Browser Source (separate
browser storage) or another browser to the control panel, run the existing local
relay on the OBS computer:

```bash
npm install
npm run build
npm start   # http://127.0.0.1:4173 and ws://127.0.0.1:4173/live
```

Then enter `ws://127.0.0.1:4173` in ORIENS **Settings → OBS & output → Local relay
URL**. The Audience Output URL automatically becomes
`https://shiloh-six.vercel.app/#/output?relay=ws%3A%2F%2F127.0.0.1%3A4173`.
The relay is local and works without internet. No OBS WebSocket connection is
required to publish content.

## Data safety

All user data is stored in the browser's IndexedDB (`shiloh-db`) and the
service worker never clears or migrates it. Offline output ordering metadata
lives in a separate additive database (`oriens-output`). Deployments do not run
database migrations.
