# Contributing to line-dx

Thanks for helping make LINE development nicer! 💚

## Ground rules

- **Renderer output must stay safe for untrusted JSON.** Escape all text and only emit validated colors, lengths and `https://` URLs. Add a test for any new property you render.
- **Zero runtime dependencies.** `line-dx` must stay dependency-free. `@line/liff` is an *optional* peer and is only loaded lazily in real mode.
- **Strict TypeScript.** `npm run typecheck` must pass with no errors and no `any` leaking into public types.
- **Every behavior change comes with a test.** Validator rules need a test that asserts the exact JSON path and error code.

## Getting started

```bash
git clone https://github.com/code-dee-official/line-dx.git
cd line-dx
npm install
npm test
```

| Script | What it does |
| --- | --- |
| `npm test` | Run the Vitest suite once |
| `npm run test:watch` | Vitest in watch mode |
| `npm run typecheck` | `tsc --noEmit` over `src` and `tests` |
| `npm run build` | Build ESM + CJS + `.d.ts` into `dist/` with tsup |
| `npm run playground` | Build and serve the Playground and devtools demo at http://localhost:5173 |

## Project layout

```
src/
  flex/        Flex Message types, helpers, chainable builder, validator, JSON path locator
  render/      Visual HTML renderer (renderFlexHtml, renderChatHtml) and Playground links
  liff/        createLiffClient(), mock engine, personas, message validation, events
  devtools/    In-page devtools panel (Shadow DOM)
  cli/         `line-dx` CLI logic (runCli) — src/cli.ts is the binary entry
  errors.ts    LineDxError / FlexValidationError
  index.ts     Public entry point
playground/    Static Playground + LIFF devtools demo (deployed to GitHub Pages)
examples/      Example Flex payloads used by the Playground, CLI demo and tests
tests/         Vitest suites (devtools tests run in happy-dom)
```

## Adding a validation rule

1. Add a new code to `FlexIssueCode` in `src/flex/validator.ts`.
2. Emit it with `ctx.error(path, code, message)` (or `ctx.warn` for non-blocking issues). Messages should say what is wrong **and** what is expected.
3. Add a test in `tests/flex.test.ts` asserting the path and code.
4. Document the rule in the README's validator table.

Only add hard errors for things the LINE Messaging API actually rejects. If you are unsure, make it a warning and link the relevant LINE docs in your PR.

## Commit & PR checklist

- [ ] `npm run typecheck && npm test && npm run build` pass locally
- [ ] Public API changes are reflected in `README.md`
- [ ] New exports are added to `src/index.ts` (and the relevant subpath `index.ts`)

We use [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:` …) so changelogs can be generated automatically.

## Reporting bugs

Please include the Flex JSON (or a minimal reproduction), the `line-dx` version, and the actual vs. expected result. For validator false positives, a link to the LINE docs or the API error response is extremely helpful.

## Code of conduct

Be kind and constructive. Harassment of any kind is not tolerated.
