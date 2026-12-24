# OBS Studio integration

OBS integration is **optional**. ORIENS presents fully in a normal browser window without OBS.
When you do use OBS, there are two layers:

1. **Browser Source output** — the audience output URL rendered in OBS.
2. **OBS WebSocket control** — ORIENS talks to OBS to create/update the Browser Source, show or
   hide it in the current scene, and refresh it.

## 1. Run ORIENS with the local relay

OBS's Browser Source runs in its own embedded browser with its own storage. The relay server
syncs live slides, ticker, lower thirds and media to it.

```bash
npm run build
npm start          # http://127.0.0.1:4173/ (operator)
```

- Operator dashboard: `http://127.0.0.1:4173/`
- Audience output: `http://127.0.0.1:4173/#/output`

`PORT` and `HOST` environment variables can override the defaults (`4173`, `127.0.0.1`). The
relay has no authentication, so keep the default loopback binding unless you understand the risk.

During development, `npm run dev` (port 5173) and `npm run preview` (port 4173) attach the same
relay automatically.

### Using the dock inside OBS

The operator page is the OBS dock. In OBS Studio open **Docks → Custom Browser Docks**, enter a
name (for example `ORIENS Control`) and the operator URL (`http://127.0.0.1:4173/` locally, or
your static deployment URL). The compact header, pill tabs, 16:9 preview and active-output rows
are designed to fit narrow dock panels. Drag the dock's resize handle to widen it when you need
more room for library editors.

## 2. Enable OBS WebSocket

1. Open OBS Studio (version 28 or newer includes WebSocket Server 5.x).
2. Go to **Tools → WebSocket Server Settings**.
3. Tick **Enable WebSocket server**.
4. Note the **Server Port** (default `4455`) and set/copy a **Server Password**.
5. Click **Apply** / **OK**.

## 3. Connect ORIENS to OBS

1. In ORIENS open **Settings → OBS Studio**.
2. Enter:
   - **Address**: `127.0.0.1` for OBS on the same computer (or the OBS machine's address).
   - **Port**: default `4455`.
   - **Password**: the password from OBS.
   - **Browser source name**: defaults to `ORIENS Presentation`.
   - **Reconnect automatically**: recommended.
3. Click **Connect to OBS**.

The status indicator (the dock header chip, Settings and the Dock page) shows connection state:

- **Not connected** — idle or manual disconnect.
- **Connecting…** — attempting to connect.
- **Connected** — connected to OBS; OBS version and current program scene are displayed.
- **Reconnecting…** — connection dropped/failed and ORIENS is retrying with exponential back-off
  (2 s, 4 s, 8 s, capped at 15 s) when auto-reconnect is enabled.
- Errors (wrong password, wrong port, OBS closed) are shown as clear messages. Click
  **Disconnect** to stop retries.

## 4. Create or update the Browser Source

With OBS connected, click **Add / update browser source** (Settings or Dashboard **Send to OBS**).

ORIENS:

- uses the **current program scene** in OBS,
- creates a Browser Source named as configured (default `ORIENS Presentation`) if it does not
  exist, using the output URL and your configured display resolution (default 1920 × 1080),
- if the source already exists, updates its URL/size with `SetInputSettings` and ensures it is
  present in the current scene,
- shows the source (or hides it, depending on the action).

Available controls:

| Control                                           | Effect                                                                                                 |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| **Send to OBS** / **Add / update browser source** | Create/update the source and show it in the current scene                                              |
| **Show in OBS** / **Hide in OBS**                 | Toggle the scene item enabled state (or create it if missing)                                          |
| **Refresh**                                       | Presses OBS's browser-source refresh button without restarting OBS; falls back to re-applying settings |
| **Disconnect**                                    | Closes the WebSocket connection and stops reconnecting                                                 |

The Dashboard `LiveControls` row also shows a quick show/hide button next to the live status when
OBS is connected.

## 5. Present

Use the Dashboard controls or keyboard shortcuts (`→`, `←`, `B` blank, `H` hide/show, `F` full
screen output). Every change publishes a new `LiveState` snapshot through the relay; the OBS
Browser Source updates immediately.

### Output modes in OBS

- **Live** — current slide with the theme background, ticker and lower third.
- **Blank (`B`)** — solid black screen covering everything.
- **Hidden (`H`)** — slide and theme background are removed and the canvas becomes transparent, so
  the OBS scene underneath shows through. The ticker and lower third can still be shown if enabled
  (useful for a camera shot with a lower third and ticker). In a normal browser window the page
  background is black, so use **Blank** there if you want black.

> Tip: in OBS Browser Source properties, keep **Shutdown source when not visible** disabled if you
> want the source to keep its connection while hidden by the scene, though the relay also sends the
> latest state whenever a source (re)connects.

## Manual Browser Source (no WebSocket)

You can skip the WebSocket connection entirely:

1. Add a **Browser** source in OBS.
2. Set **URL** to `http://127.0.0.1:4173/#/output` (adjust port if needed).
3. Set **Width** / **Height** to your ORIENS display resolution (Settings → Display & layouts).
4. Present from the operator dashboard in your normal browser.

## Media in OBS (images, backgrounds, speaker photos)

Because the OBS Browser Source cannot access the operator browser's IndexedDB, ORIENS pushes
media blobs referenced by the live presentation (slide image/video, per-slide background, theme
background image, lower-third speaker photo) to the relay cache at `/live/media/<id>`. The output
resolves media from IndexedDB first and falls back to the relay.

- The relay cache is **in memory for the life of the server process**.
- Files up to ~140 MB are pushed; very large videos may exceed the cache limit
  (512 MB total, 150 MB per file by default) and are reported in the Media Library upload
  messages.
- If the server restarts, refresh the operator page or present the content again; media is
  re-pushed automatically after the relay reconnects.

## Independent Preview and Live (OBS Studio Mode)

ORIENS keeps **Preview** and **Live** as completely independent channels:

- **Live** (`#/output`) is the broadcast output rendered in the OBS Program scene. ORIENS publishes
  presentation content only to OBS Studio Preview; OBS Studio's native Studio Mode controls the
  transition to Program (Live). ORIENS has no Send to Live control and never triggers an OBS
  transition.
- **Preview** (`#/output?view=preview`) is a separate audience-facing renderer for the prepared
  content. Selecting a passage, pressing Enter on selected content, changing settings or clearing
  Preview only updates Preview and never modifies Live.

To check the **actual OBS Studio Preview** before taking content Live:

1. Enable **Studio Mode** in OBS Studio (it has its own Preview and Program panes).
2. In ORIENS → **Settings → OBS Studio**, click **Add / update OBS Preview source**. ORIENS
   creates a dedicated scene (default `ORIENS Preview`) containing a Browser Source named
   `<source name> Preview` pointed at `#/output?view=preview`, and sets that scene as OBS's current
   Preview scene.
3. In any production panel press **OBS Preview** (or press **Enter** when not typing in a field) to
   publish the prepared content to the Preview channel. Check OBS Studio's Preview pane.
4. Use OBS Studio's own Studio Mode transition to move the Preview scene to Program. ORIENS never
   triggers this transition.

Without OBS Studio Mode, Preview and Live can still be checked as separate browser outputs:
`#/output` (Live) and `#/output?view=preview` (Preview).

For Bible passages there are exactly two audience-facing presentation modes: **Fullscreen** and
**Lower Third**. Lower Third mode renders a transparent overlay (for OBS compositing over cameras
and scenes) with configurable width, vertical anchoring, alignment, corner radius, independent
scripture/reference typography, wrapping with automatic height, and background options. Scripture
text is never automatically shrunk to fit.

## Troubleshooting

| Symptom                                           | Things to check                                                                                                                       |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Connection refused / timed out                    | Is OBS running? Is the WebSocket server enabled? Correct port and address?                                                            |
| Authentication failed                             | Re-enter the password from OBS → Tools → WebSocket Server Settings.                                                                   |
| `Connected` but no source appears                 | Click **Add / update browser source** while the desired scene is the current program scene in OBS.                                    |
| Output shows "Waiting for the live presentation…" | Is the operator dashboard open? Was ORIENS started with `npm start` (or `npm run dev`/`preview`)? Is the correct URL/port used?       |
| Output stops updating after OBS restarts          | ORIENS reconnects automatically when **Reconnect automatically** is on; check the status indicator.                                   |
| Images missing in OBS output                      | Ensure the media was uploaded in this session and the relay server is still the same process; large files may exceed the relay cache. |
| Output is blank when hiding                       | That's intended: hidden mode is transparent for OBS compositing. Use **Blank** for black.                                             |

## Static hosting (Vercel)

Vercel serves the built `dist/` as a static site; it does not run the Node relay (`/live`,
`/live/media`). ORIENS detects this automatically (a one-time health probe) and falls back to
BroadcastChannel + localStorage for an output window in the **same browser** without WebSocket
retries.

Because an OBS Browser Source is a separate embedded browser with its own storage, on Vercel it
needs a reachable relay:

1. Run the existing relay on the OBS computer: `npm run build && npm start` (relay
   `ws://127.0.0.1:4173`; `npm run dev` uses `ws://127.0.0.1:5173`).
2. In the deployed operator page open **Settings → OBS Studio → Live relay for static hosting**
   and enter `ws://127.0.0.1:4173`.
3. Use the **Audience output URL** shown there — it becomes
   `https://YOUR-VERCEL-DOMAIN/#/output?relay=ws%3A%2F%2F127.0.0.1%3A4173` — as the OBS Browser
   Source URL (or let **Add / update browser source** create it).

### OBS WebSocket from an HTTPS deployment

- OBS WebSocket stays on the local computer: use address `127.0.0.1` (or `localhost`) and port
  `4455`. Never port-forward OBS WebSocket or put its password in public environment variables.
- **Verified in Chromium:** an HTTPS page can connect to `ws://127.0.0.1:<port>` and
  `http://127.0.0.1:<port>` (loopback is treated as potentially trustworthy), so the deployed
  operator page can control local OBS and load relay media. This was tested against a
  protocol-faithful fake OBS v5 server, not a real OBS Studio install.
- **Limitation:** browsers block `ws://` from HTTPS pages to non-loopback hosts as mixed content;
  the Settings page warns when the OBS address is not loopback on an HTTPS deployment. For OBS on
  another computer, run ORIENS locally over `http://` (`npm start`). Other browsers may also block
  loopback mixed content; use local `http://` mode if the connection fails.

Full details and verification notes: [VERCEL_DEPLOYMENT.md](VERCEL_DEPLOYMENT.md).
