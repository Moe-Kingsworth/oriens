# Contributing to ORIENS

Thank you for considering a contribution! ORIENS is used during live church services, so
reliability, simplicity and clear operator feedback matter more than novelty.

## Getting started

1. Fork the repository and create a feature branch (`feat/...`, `fix/...`, `docs/...`).
2. Use Node.js 20+ (CI uses Node 22) and `npm ci`.
3. Run `npm run dev` for local development at `http://127.0.0.1:5173`.
4. Before opening a pull request run:

   ```bash
   npm run lint
   npm run format:check
   npm run typecheck
   npm run test
   npm run build
   ```

   Or `npm run check` to run lint, typecheck, tests and build in sequence (run
   `npm run format` first if Prettier reports formatting differences).

## Guidelines

- **No fake interfaces.** Every control must perform its real action. If something is not
  implemented, document it rather than showing a placeholder button.
- **Keep business logic framework-free.** Slide generation, Bible parsing/import, live-state
  computation, OBS handling, persistence and import/export belong in `src/lib/` with unit tests.
- **Separate operator and audience output.** Output pages must remain pure renderers of
  `LiveState` and must never read operator data stores.
- **Respect privacy by design.** Ordinary testimonies display only `TESTIMONY` and the name;
  documented testimony documents are private unless explicitly added to _Projected content_.
- **Respect copyright.** Do not add Bible translations, hymn lyrics or other copyrighted text
  unless they are public domain or clearly licensed, and always keep licence/source attribution.
- **No paid services, telemetry or mandatory cloud backends.** ORIENS must run locally and offline.
- **Avoid unnecessary dependencies.** Prefer small, focused code over adding packages, especially
  for UI primitives.
- **Accessibility and clarity.** Use semantic elements, labels for form controls, visible focus
  styles and keyboard-accessible alternatives to drag-and-drop. Keep screens uncluttered for
  non-technical operators.
- **Tests.** Add or update Vitest tests for logic changes, especially slide generation, live state
  transitions, persistence, import/export, media handling and the OBS controller.
- **Documentation.** Update the README and relevant docs when behaviour, setup or formats change.

## Commit and pull request expectations

- Keep commits coherent and focused; use clear messages.
- Fill in the pull request template (summary, type of change and verification checklist).
- Report test/build results and any known limitations honestly.
- Do not commit secrets, personal data, large media files or generated build output (`dist/`).

## Reporting bugs and requesting features

Use the GitHub issue templates. For security-sensitive reports, follow [SECURITY.md](SECURITY.md).

By contributing you agree that your contributions are licensed under the MIT License.
