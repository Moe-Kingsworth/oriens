# Deploying ORIENS to Vercel

ORIENS is a static Vite + React + TypeScript application. It deploys to Vercel as a static site
with no server, database, serverless functions or environment variables required.

## Vercel configuration

`vercel.json` in the repository root configures the deployment:

| Setting           | Value                                                                                                                    | Purpose                                                         |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------- |
| `framework`       | `vite`                                                                                                                   | Uses the existing Vite build                                    |
| `buildCommand`    | `npm run build`                                                                                                          | Runs strict TypeScript check + Vite production build            |
| `outputDirectory` | `dist`                                                                                                                   | Static output containing the app and bundled Bible translations |
| `rewrites`        | `/((?!assets\|translations\|favicon).*)` → `/index.html`                                                                 | SPA fallback for non-asset routes; static files take precedence |
| `headers`         | immutable cache for `/assets/*`, 1-day cache for `/translations/*`, `X-Content-Type-Options: nosniff`, `Referrer-Policy` | Asset caching and basic hardening                               |

No `functions/`, `api/` directory, database, KV store or third-party service is introduced.

### Environment variables

**None are required.** The project reads no environment variables at runtime and has no secrets.
The OBS WebSocket password is entered by the operator and stored only in this browser's local
storage (IndexedDB) — it is never placed in environment variables, URLs, source code or build
output. Do not add OBS credentials as Vercel environment variables.

## URLs

After deployment (replace `YOUR-VERCEL-DOMAIN` with your Vercel URL):

- **Operator / Dock:** `https://YOUR-VERCEL-DOMAIN/`
- **Audience / OBS Output:** `https://YOUR-VERCEL-DOMAIN/#/output`
- Direct navigation and browser refresh work on both routes: the app uses hash routing
  (`#/output` is never sent to the server), and the Vercel rewrite also returns `index.html` for
  non-asset paths.

No duplicate output page is created — `#/output` remains the single audience renderer.

## What works on Vercel static hosting

- **Operator and audience output in the same browser** — open the output in another tab/window
  (the **Output** / **Full screen** buttons, or the URL above). Live state syncs immediately via
  BroadcastChannel and a localStorage snapshot. This includes presentations, slides,
  next/previous, Bible passages with translation attribution, hymns, prayer points,
  announcements, the ticker, speaker lower thirds, and media stored in that browser's IndexedDB.
- **All 13 bundled Bible translations** — served from `/translations/*.json` on the same static
  deployment; no external network requests. KJV remains the default. Imported translations and
  all other libraries persist in IndexedDB (per origin).
- **OBS WebSocket control** — the deployed HTTPS operator page can connect directly to OBS Studio
  running on the same computer at `ws://127.0.0.1:4455` in Chromium-based browsers (Chrome/Edge),
  and set up/update/refresh a Preview-only OBS Browser Source in a verified scene outside Program.
  ORIENS never modifies Program or triggers transitions. See the limitations below.

## The live relay on static hosting (important)

Vercel serves static files only; it does not run ORIENS's Node WebSocket relay
(`server/relay.mjs`, endpoints `/live` and `/live/media/:id`). The operator and output detect this
automatically with a one-time health probe and fall back to same-browser sync without WebSocket
retry noise.

**OBS Browser Source is a separate embedded browser with its own storage.** It cannot read the
operator browser's BroadcastChannel, localStorage or IndexedDB. Therefore, on Vercel, a Browser
Source can only be controlled live when a relay both sides can reach exists.

### Option A — same browser (no extra setup)

Use the **Output** or **Full screen** button in the operator page. This opens
`https://YOUR-VERCEL-DOMAIN/#/output` in a second window of the same browser and syncs
automatically. If you capture this window into OBS (window capture), no relay is needed.

### Option B — OBS Browser Source with the existing local relay

Run the existing relay on the OBS computer (the repository includes it; nothing new is
introduced):

```bash
npm run build
npm start          # serves the app and relay on http://127.0.0.1:4173
# or, during development: npm run dev   (relay on http://127.0.0.1:5173)
```

Then in the deployed operator page:

1. Open **Settings → OBS Studio**.
2. Under **Live relay for static hosting (Vercel)**, enter the relay address on the OBS computer:
   `ws://127.0.0.1:4173` (or `ws://127.0.0.1:5173` for `npm run dev`).
3. The **Audience output URL** in Settings (and the URL created/updated in OBS, and links opened
   from the operator) automatically becomes
   `https://YOUR-VERCEL-DOMAIN/#/output?relay=ws%3A%2F%2F127.0.0.1%3A4173`.
4. Load that URL in the OBS Preview Browser Source (or click **Set up OBS Preview source** after
   connecting OBS WebSocket).

The deployed HTTPS operator page and the deployed HTTPS Browser Source both connect to the
loopback relay (`ws://127.0.0.1:4173`, media at `http://127.0.0.1:4173/live/media/<id>` with CORS
enabled on the relay). Chromium allows HTTPS pages to use loopback (`127.0.0.1`/`localhost`)
WebSocket and HTTP connections; this was verified in Chromium. If you use a different browser
that blocks loopback mixed content, use **Option C** or the local app directly.

### Option C — fully local mode

For live services without internet dependency, run `npm run build && npm start` on the OBS
computer and use `http://127.0.0.1:4173/` and `http://127.0.0.1:4173/#/output`. The app and relay
share the same origin; no custom relay URL is needed.

## OBS WebSocket from the deployed HTTPS page

- **Verified in Chromium:** an HTTPS page (simulating the Vercel deployment) can connect to a local
  OBS WebSocket v5 server on `ws://127.0.0.1:<port>`, complete the OBS handshake, create a Browser
  Source with the deployed Preview output URL (including the relay parameter when configured),
  and update/refresh it in a verified Preview-only scene. Chromium treats loopback addresses as
  potentially trustworthy, so
  HTTPS → `ws://127.0.0.1` is not blocked as mixed content. The same applies to
  `http://127.0.0.1` fetches for relay media.
- **Limit — non-loopback hosts:** from an HTTPS page, browsers block `ws://` connections to
  non-loopback hosts (e.g. `ws://192.168.1.20:4455`) as mixed content. The Settings page shows a
  warning when the OBS address is not loopback on an HTTPS deployment. For OBS on another
  computer, use local mode over `http://` (Option C) or a secure `wss://` tunnel you control.
- **Other browsers:** loopback mixed-content handling may differ (Firefox/Safari were not tested
  in this environment). If a browser blocks the connection, use local mode over `http://`.
- **OBS Browser Source (Chromium/CEF):** loading the deployed output with `?relay=...` from an
  HTTPS page uses the same loopback rule; this was verified using an isolated Chromium context
  with an OBS-like user agent, not the real OBS CEF runtime.

OBS WebSocket is optional and must stay local: enable it in OBS only on the local machine, do not
port-forward it, and keep its password in OBS/ORIENS settings rather than in public environment
variables. ORIENS never sends the OBS password anywhere except the OBS WebSocket address you
configure.

## Data & origin change

Browser storage is per origin. Libraries, settings, presentations, media and imported
translations created at `http://127.0.0.1:4173` are not visible at
`https://YOUR-VERCEL-DOMAIN` (and vice versa). Use **Settings → Data & backup → Export backup**
on the old origin and **Import backup** on the new one. Media in backups is inline up to 20 MB
per file.

## Verification performed on the production build

The production build was served over local HTTPS with Vercel-like behavior (static files first,
rewrite to `index.html`, no `/live` endpoint) and driven with headless Chromium while external
network requests were blocked:

- Operator and output load at `/` and `/#/output`; direct navigation and refresh work; the output
  contains no operator navigation/controls.
- Same-browser live control works for presentations/slides, Bible passages and translation
  attribution, hymns with next/previous, announcements and the independent ticker, prayer points,
  and speaker lower thirds with IndexedDB media.
- All 13 bundled Bible translations load with HTTP 200 from `/translations/*.json`; KJV is the
  default; translation switching updates projected attribution.
- No relay WebSocket attempts and no console errors occur on the static deployment; IndexedDB
  data survives an operator refresh; output refresh restores the last live state.
- With the local relay configured, an isolated browser context (OBS-like user agent) connected to
  the deployed output URL with `?relay=` and received state and media over the loopback relay.
- OBS WebSocket handshake and Preview-only Browser Source create/update/refresh worked from the
  HTTPS page to a loopback test server speaking the OBS WebSocket v5 JSON protocol. **This was a
  protocol test server, not a live OBS Studio install on Windows** — run the same steps with real
  OBS before a service.
- The local production server flow (`npm start`) was re-run and all earlier end-to-end checks
  passed.

## Remaining considerations before deploying

- The app has not yet been deployed to Vercel (deployment is intentionally left for approval).
  `vercel.json` follows the standard Vite static setup; verify the first preview deployment in
  Vercel's dashboard.
- Real OBS Studio on Windows should be smoke-tested once: enable WebSocket Server and Studio
  Mode, connect from the deployed operator page using `127.0.0.1`, set up the Preview source, and
  confirm Preview updates and OBS Studio's own Studio Mode transition takes it Live (using either
  the local relay URL or same-browser output).
- OBS Browser Source on Vercel without a reachable relay will stay on the "Waiting for the live
  presentation…" screen by design — use Option A, B or C above.
