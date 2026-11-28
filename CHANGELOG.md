# Changelog

All notable changes to this project are documented here. This project follows [Semantic Versioning](https://semver.org/).

## Unreleased

### Added
- **Flex Studio**: the Playground is redesigned as a Thai-first workspace. It has form editing, synced JSON editing with undo/redo, an S/M/L phone preview, drafts and autosave, file import with drag-and-drop, JSON download and share links. Opening a shared link first saves your current work as a draft.
- **Live send (self-hosted)** with `line-dx/live`. `createLiveApp()` is a Fetch-style server for LINE Login and Messaging API test sends. It covers:
  - PKCE, state, nonce and ID-token verification
  - CSRF and Origin checks
  - an OA friendship check
  - validation by both line-dx and LINE before push
  - `X-Line-Retry-Key` idempotency
  - per-user and daily quotas
  - single-use 15-minute invitations with explicit consent and revocation
- `createLiveStore()` provides atomic JSON storage for a single process.
- `createNodeHandler()` is a `node:http` adapter.
- Run it with `npm run playground:live`. The owner guide is `setup.html`.
- `line-dx/studio`: `getStudioFields()`, `setStudioField()` and `prepareFlexSend()`.
- The invitation QR codes are generated in the browser. The `qrcode` package is bundled at build time only, so there are still no runtime dependencies.

## 0.2.0 — 2026-11-28

### Added
- **Visual Flex renderer** (`line-dx/render`): `renderFlexHtml()`, `renderChatHtml()`, `renderFlexDocument()`, `FLEX_PREVIEW_CSS` and `bindFlexActions()`. Renders bubbles and carousels as HTML that looks like the LINE chat. Works in Node and the browser and is safe for untrusted JSON.
- **Devtools panel** (`line-dx/devtools`): `mountDevtools(client)` adds a floating in-page panel showing sent and blocked messages (rendered), validation errors with paths, one-click persona switching, login/logout, and context / ID token inspection. Toggle with Alt+Shift+D.
- **CLI**: `npx line-dx validate <files>` (with `file:line:column`, `--json`, `--quiet`, `--max-bytes`, stdin) and `npx line-dx preview <files> --open`.
- **Online Playground** (GitHub Pages): paste JSON, get a live preview, a size meter and clickable errors, plus shareable links. Includes a LIFF devtools demo app.
- `client.subscribe(listener)` emits `init`, `send`, `blocked`, `warning`, `error` and `state` events in both modes.
- `locateJsonPath()` / `indexJsonPaths()` map validator paths to line and column in JSON source.
- `createPlaygroundUrl()` / `readPlaygroundHash()` for shareable Playground links.
- Example payloads in `examples/`.

### Changed
- The built-in `admin` persona no longer has a placeholder `pictureUrl` (it pointed to a non-existent image).

## 0.1.0 — 2026-11-28

- Initial release: strict Flex Message types, functional helpers and `FlexBuilder`, `validateFlexPayload()`, `createLiffClient()` with the localhost mock engine and personas.
