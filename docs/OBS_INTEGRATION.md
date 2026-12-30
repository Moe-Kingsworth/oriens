# OBS Studio integration

ORIENS uses a **single persistent audience output**. Directory OBS WebSocket
integration is **optional diagnostics only**.

## The two OBS URLs

You only need two URLs with OBS Studio:

| #   | Purpose                                                                                                     | URL                                                                                       |
| --- | ----------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| 1   | **ORIENS Control Panel** — operator interface where content is selected, previewed internally and projected | `https://shiloh-six.vercel.app/` (or your local `http://127.0.0.1:4173/`)                 |
| 2   | **Audience Output** — the single persistent OBS Browser Source that renders what the audience sees          | `https://shiloh-six.vercel.app/#/output` (or your local `http://127.0.0.1:4173/#/output`) |

When using static hosting such as Vercel with the existing local relay, the
Audience Output URL includes the relay as a hash query parameter automatically
(for example `#/output?relay=ws%3A%2F%2F127.0.0.1%3A4173`). There is **no**
preview view, channel parameter or per-slot OBS URL. The control panel's
internal preview is never shown to the audience unless published.

## How it works

1. **Internal preview** — select Bible verses, hymns, choir lyrics, prayers,
   announcements, notes, testimonies, speakers, programme items or custom
   presentations. Before projection, selections update only the internal
   ORIENS preview.
2. **Project** — pressing **Project** publishes the selected content to the
   persistent audience output and enables projection mode. The single OBS
   Browser Source displays it.
3. **Projection mode active** — selecting another item (including switching
   categories, e.g. Bible → Hymns, or another verse/lyric line) automatically
   updates the same persistent audience output. No second output, scene or
   Browser Source is allocated, and Project does not need to be pressed again
   for each selection.
4. **Stop projection** — stops automatic updates but preserves the last
   published audience output on screen. Subsequent selections update only the
   internal preview. Pressing **Project** again publishes the current selection
   and re-enables automatic updates.
5. **Clear output** — explicitly clears/blanks the audience output. This is a
   separate action from stopping projection.

**ORIENS Project is not an OBS transition.** OBS Studio remains solely
responsible for scene selection, visibility and transitions. ORIENS never
calls `SetCurrentProgramScene`, `TriggerStudioModeTransition`,
`TriggerStudioModeTransitionWithDuration` or `SetCurrentPreviewScene`, and does
not mutate OBS scenes or sources over WebSocket.

## Setting up OBS Studio (no OBS WebSocket required)

1. Open your OBS Studio scene and add **one** Browser Source.
2. Set its URL to the Audience Output URL (`https://shiloh-six.vercel.app/#/output`,
   optionally with `?relay=ws%3A%2F%2F127.0.0.1%3A4173`), width/height to your
   display resolution (usually 1920 × 1080).
3. Open the Control Panel URL in your browser (or as an OBS Custom Browser Dock).
4. Select content, press **Project**, and use OBS Studio's own scene controls
   for transitions.

No OBS WebSocket connection, Studio Mode, Preview scene allocation or Program
identity inspection is needed for ordinary publishing.

## Optional OBS WebSocket diagnostics

Settings → OBS & output still offers an optional read-only WebSocket
connection for status: OBS version, current Program/Preview scene names and
whether a Browser Source matching the Audience Output URL exists. It only calls
read requests (`GetVersion`, `GetCurrentProgramScene`,
`GetStudioModeEnabled`, `GetCurrentPreviewScene`, `GetSceneList`,
`GetSceneItemList`, `GetGroupSceneItemList`, `GetInputSettings`). Publishing
and audience output are unaffected when OBS WebSocket is disconnected or not
configured.

## Local relay (works offline)

OBS Browser Sources have separate browser storage from the operator's browser,
so to reach an OBS Browser Source (or another browser) run the existing local
relay:

```bash
npm run build
npm start          # serves dist/ and the relay at http://127.0.0.1:4173
```

- Local relay WebSocket: `ws://127.0.0.1:4173/live` (media cache at
  `http://127.0.0.1:4173/live/media/:id`).
- `npm run dev` embeds the same relay at `ws://127.0.0.1:5173/live`.
- On Vercel, enter `ws://127.0.0.1:4173` in Settings → OBS & output → Local relay
  URL. The Audience Output URL then automatically includes `?relay=…`.
- Everything runs on the local computer and works without internet.

The control panel and audience output also sync in the same browser through
BroadcastChannel and IndexedDB persistence, even if the relay is temporarily
unavailable.

## Communication protocol

One persistent channel (`oriens-live` BroadcastChannel + `/live?role=…`
WebSocket relay + IndexedDB `oriens-output` database + localStorage mirror):

- **PREVIEW_UPDATE / PREVIEW_CLEAR** — internal control-panel preview only; never
  transmitted or stored as audience output.
- **PROJECT / UPDATE / CLEAR** — publish, update or explicitly clear the
  persistent audience output.
- **DISPLAY_HELLO** — sent by the audience display on start/reconnect; the
  control panel/relay replies with **STATE_SYNC** (latest valid persisted state).
- **DELIVERY_ACK** — sent by the audience display after applying an output
  message; correlated by session and message id. The control panel shows
  “Published — waiting for audience display acknowledgement” until this arrives,
  so “sent” is never confused with “received”.
- Every envelope carries a monotonic `seq` and `ts`; duplicate and stale
  messages are rejected so old content can never overwrite newer content.
  Ordering is session-aware: `seq` is only compared within one session; a
  different session takes authority only with a strictly newer timestamp.
- State persists in IndexedDB (`oriens-output`, additive separate database) and
  a localStorage mirror on both control panel and audience output; existing
  application data in `shiloh-db` is untouched.
- The service worker never auto-activates updates or auto-reloads during a
  projection. The control panel offers **Apply update** only when projection is
  inactive; the audience output stays visible and restores latest persisted
  output after reload.

## OBS WebSocket vs local relay

OBS WebSocket (`ws://127.0.0.1:4455` by default) and the ORIENS local relay
(`ws://127.0.0.1:4173`) are different services. The relay carries ORIENS
audience output; OBS WebSocket is optional diagnostics only.
