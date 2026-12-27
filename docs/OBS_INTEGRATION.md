# OBS Studio integration

OBS integration is **optional**. ORIENS presents fully in a normal browser window without OBS.
When you do use OBS, there are two layers:

1. **Browser Source output** — the audience output URL rendered in OBS.
2. **OBS WebSocket control** — ORIENS talks to OBS only to set up, update or refresh a Browser
   Source in a verified **Preview-only scene**, never a scene or source assigned to Program.

## Critical rule: ORIENS never controls Program

ORIENS must ONLY prepare and publish content to OBS Studio Preview. OBS Studio controls the
transition from Preview to Program (Live) using its native Studio Mode controls.

ORIENS never:

- changes the OBS Program scene (`SetCurrentProgramScene`);
- modifies a Browser Source assigned to Program;
- triggers an OBS transition (`TriggerStudioModeTransition`, `TriggerStudioModeTransitionWithDuration`);
- blanks, hides, clears, replaces or navigates Program content;
- provides application-level Send to Live or Take Live controls.

The OBS Preview setup is **scene-safe** and **Studio Mode is required**: before any Browser
Source mutation ORIENS reads the current Program scene, the current Preview scene, the scene/source
inventory (recursively expanding every OBS group, including groups nested inside other groups) and
the Studio Mode state. ORIENS refuses the update if it cannot verify that the target is outside
Program, or if OBS Studio Mode is disabled or its state cannot be read. If a native OBS Studio Mode
transition swaps Preview and Program so the former Preview scene is now Program, ORIENS skips that
scene and picks or creates the next free dedicated Preview scene (`ORIENS Preview 2`,
`ORIENS Preview 3`, …) instead. Program and its sources (including sources nested in Program
groups) are never touched. ORIENS never enables Studio Mode itself.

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
- **Connected** — connected to OBS; OBS version and current Program scene are displayed
  read-only, together with whether the OBS Preview source is ready.
- **Reconnecting…** — connection dropped/failed and ORIENS is retrying with exponential back-off
  (2 s, 4 s, 8 s, capped at 15 s) when auto-reconnect is enabled.
- Errors (wrong password, wrong port, OBS closed) are shown as clear messages. Click
  **Disconnect** to stop retries.

## 4. Set up the OBS Preview Browser Source

With OBS connected and **Studio Mode** enabled, click **Set up OBS Preview source** (or **Update
OBS Preview source** once ready) in **Settings → OBS & output**. ORIENS:

- verifies the current Program scene, current Preview scene and scene/source membership;
- creates or reuses a dedicated scene that is **not** Program (default `ORIENS Preview`; numbered
  candidates `ORIENS Preview 2`, `ORIENS Preview 3`, … after OBS swaps Preview/Program);
- creates a Browser Source named `<source name> Preview` (default `ORIENS Presentation Preview`)
  in that safe scene, using the Preview URL (`#/output?view=preview`) and your configured display
  resolution (default 1920 × 1080);
- if the source already exists, updates its URL/size with `SetInputSettings` only when the input
  is verified to belong outside Program;
- makes that safe scene OBS's current Preview scene with `SetCurrentPreviewScene`.

ORIENS refuses the operation (with a clear error) when:

- **OBS Studio Mode is disabled** or its state cannot be read or is ambiguous. ORIENS does not
  call `CreateScene`, `CreateInput`, `SetInputSettings`, `CreateSceneItem`, `SetSceneItemEnabled`
  or `SetCurrentPreviewScene`, does not report the Preview source as ready, and tells the operator
  to enable Studio Mode in OBS Studio. The same rule applies to setup and refresh. ORIENS never
  enables Studio Mode automatically and never falls back to the old current-scene workflow.
- it cannot establish that the scene and source are outside Program, for example when the Program
  scene, Preview scene, scene list, scene item membership, or any nested group's membership cannot
  be read or is malformed. Group inspection is recursive and cycle-safe; a group lookup failure,
  malformed entry, missing membership information or cyclic group structure fails closed.

Available controls:

| Control                                | Effect                                                                                                    |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| **Set up / Update OBS Preview source** | Create/update the dedicated Preview scene and Browser Source and assign it as OBS's current Preview scene |
| **Refresh OBS Preview source**         | Reloads the Preview Browser Source; falls back to re-applying settings on older OBS versions              |
| **Disconnect**                         | Closes the WebSocket connection and stops reconnecting                                                    |

There are no legacy Program-scene source controls (no Add/update browser source in the current
scene, no Show/Hide in OBS, no Refresh source, no Send to OBS).

## 5. Prepare and publish to OBS Preview

Use Preview controls or keyboard shortcuts (`→`/`PageDown` next Preview slide, `←`/`PageUp`
previous Preview slide, `Enter` publish selected Preview content to OBS Preview, `F` full-screen
output). Arrow and PageUp/PageDown navigation publishes the resulting selection to OBS Preview.
Every change publishes a new Preview snapshot through the Preview channel; the OBS Preview Browser
Source updates immediately.

Enter and Bible rules:

- Enter on selected presentation content publishes it to OBS Preview.
- In Bible autocomplete, Enter first accepts the highlighted suggestion.
- Enter does not execute a second action after accepting that suggestion.
- Once the Bible reference is resolved and selected, Enter publishes that passage to OBS Preview.
- Enter never sends content directly to Program.

`B` and `H` are not keyboard shortcuts: no shortcut blanks, hides or otherwise modifies Program.

### Taking content Live in OBS Studio

1. ORIENS prepares content and sends it to OBS Preview.
2. Review the content in OBS Studio's Preview pane.
3. Use OBS Studio's native Studio Mode transition to take it Live.
4. ORIENS never controls Program or transitions.

> Tip: in OBS Browser Source properties, keep **Shutdown source when not visible** disabled if you
> want the Preview source to keep its connection while hidden by the scene, though the relay also
> sends the latest state whenever a source (re)connects.

## Manual Browser Source (no WebSocket)

You can skip the WebSocket connection entirely. Add a **Browser** source manually in OBS with the
Preview output URL:

1. Add a **Browser** source in OBS inside your dedicated Preview scene.
2. Set **URL** to `http://127.0.0.1:4173/#/output?view=preview` (adjust port if needed).
3. Set **Width** / **Height** to your ORIENS display resolution (Settings → OBS & output).
4. Prepare content from the operator dashboard in your normal browser; use OBS Studio's Studio
   Mode transition to take it to Program.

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
  transition to Program (Live). ORIENS has no Send to Live or Take Live control and never triggers
  an OBS transition.
- **Preview** (`#/output?view=preview`) is a separate audience-facing renderer for the prepared
  content. Selecting a passage, pressing Enter on selected content, changing settings or clearing
  Preview only updates Preview and never modifies Live.

To check the **actual OBS Studio Preview** before taking content Live:

1. Enable **Studio Mode** in OBS Studio (it has its own Preview and Program panes).
2. In ORIENS → **Settings → OBS & output**, click **Set up OBS Preview source**. ORIENS creates a
   verified dedicated scene (default `ORIENS Preview`) containing a Browser Source named
   `<source name> Preview` pointed at `#/output?view=preview`, and sets that scene as OBS's current
   Preview scene.
3. In any production panel press **OBS Preview** (or press **Enter** when not typing in a field) to
   publish the prepared content to the Preview channel. Check OBS Studio's Preview pane.
4. Use OBS Studio's own Studio Mode transition to move the Preview scene to Program. ORIENS never
   triggers this transition.

After OBS Studio runs a native Studio Mode transition, the Preview and Program scenes swap. ORIENS
detects that the former Preview scene is now Program and, on the next publish/update, selects or
creates another safe Preview scene instead of touching Program.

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
| `Connected` but no Preview source appears         | Enable Studio Mode in OBS and click **Set up OBS Preview source** in Settings → OBS & output.                                         |
| "Refusing to modify OBS" error                    | ORIENS could not verify that the target scene/source is outside Program. Check the OBS WebSocket connection and Studio Mode state.    |
| Output shows "Waiting for the live presentation…" | Is the operator dashboard open? Was ORIENS started with `npm start` (or `npm run dev`/`preview`)? Is the correct URL/port used?       |
| Output stops updating after OBS restarts          | ORIENS reconnects automatically when **Reconnect automatically** is on; check the status indicator.                                   |
| Images missing in OBS output                      | Ensure the media was uploaded in this session and the relay server is still the same process; large files may exceed the relay cache. |

## Static hosting (Vercel)

Vercel serves the built `dist/` as a static site; it does not run the Node relay (`/live`,
`/live/media`). ORIENS detects this automatically (a one-time health probe) and falls back to
BroadcastChannel + localStorage for an output window in the **same browser** without WebSocket
retries.

Because an OBS Browser Source is a separate embedded browser with its own storage, on Vercel it
needs a reachable relay:

1. Run the existing relay on the OBS computer: `npm run build && npm start` (relay
   `ws://127.0.0.1:4173`; `npm run dev` uses `ws://127.0.0.1:5173`).
2. In the deployed operator page open **Settings → OBS & output → Live relay for static hosting**
   and enter `ws://127.0.0.1:4173`.
3. Use the **Preview output URL** shown there — it becomes
   `https://YOUR-VERCEL-DOMAIN/#/output?view=preview&relay=ws%3A%2F%2F127.0.0.1%3A4173` — as the
   OBS Preview Browser Source URL (or let **Set up OBS Preview source** create it).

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
