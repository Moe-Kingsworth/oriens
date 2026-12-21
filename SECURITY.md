# Security policy

SHILOH is a local-first application with no server-side accounts, no telemetry and no cloud
storage. Library data, settings and uploaded media stay in the browser's IndexedDB; the optional
local relay only holds the latest live snapshot and media cache in memory for the running process.

## Reporting a vulnerability

Please **do not** open a public issue for security-sensitive reports. Use GitHub's private
vulnerability reporting (**Security → Report a vulnerability** on the repository) with:

- a description of the issue and its impact,
- steps to reproduce (a minimal scenario is enough),
- affected version/commit and browser.

Please avoid including real church data, passwords or personal information. Maintainers will
acknowledge the report and coordinate a fix and disclosure timeline with you.

## Security notes for operators

- The production server and dev/preview servers bind to `127.0.0.1` by default. Only change
  `HOST` if you intend to expose the app on your network, and understand that the relay has no
  authentication.
- The OBS WebSocket password is stored locally with your SHILOH settings and is sent only to the
  OBS WebSocket address you configure.
- Keep backups of your library data using **Settings → Data & backup**.
- Testimony details and documents are stored locally and are never included in generated
  projection slides unless you explicitly choose them.
