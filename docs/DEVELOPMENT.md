# Development

## Environment

- Node.js: version in `.nvmrc` (accepted range in `package.json`, `engines`).
- pnpm: version in `package.json`, `packageManager`. Recent pnpm versions switch to it
  automatically.

No other global software is needed. End-to-end tests need Playwright's Chromium, once:

```bash
pnpm exec playwright install chromium
```

## Commands

| Command                            | Does                                           |
| ---------------------------------- | ---------------------------------------------- |
| `pnpm dev`                         | Start the development server                   |
| `pnpm build`, `pnpm preview`       | Build for production, then serve the build     |
| `pnpm typecheck`, `pnpm lint`      | Check types; check code and package boundaries |
| `pnpm format`, `pnpm format:check` | Apply or check formatting                      |
| `pnpm test`, `pnpm test:watch`     | Run unit and integration tests                 |
| `pnpm test:e2e`                    | Build, then run Playwright against the build   |
| `pnpm check`                       | Everything CI checks                           |

## pnpm conventions

- pnpm only. Never npm or Yarn.
- Versions are exact. Those shared by several packages live in the `catalog` of
  `pnpm-workspace.yaml`.
- There is one lockfile, `pnpm-lock.yaml`. CI installs with `--frozen-lockfile`.
- Workspace packages use `workspace:*`.
- Packages published in the last 24 hours are refused, as a supply-chain precaution. Do
  not add exemptions; use an older version.

### Version holds

| Package            | Held at      | Because                                                    |
| ------------------ | ------------ | ---------------------------------------------------------- |
| `typescript`       | 6.0          | typescript-eslint 8.75 supports versions below 6.1         |
| `@playwright/test` | 1.60         | Matches a browser already installed locally; safe to raise |
| CI runner          | Ubuntu 24.04 | Playwright 1.60 does not support Ubuntu 26.04              |

`eslint-plugin-jsx-a11y` is not used because it does not support ESLint 10. axe checks
accessibility in the end-to-end tests instead.

## Workflow

1. A phase is approved.
2. Implement only that phase. Report deviations.
3. Run `pnpm check`, and exercise the change in a browser.
4. Update the documentation and changelog.
5. Suggest a commit message with the phase, and stop for approval.

**A phase is accepted when** all checks pass, the new behavior is tested, the
documentation matches the code, and nothing outside the phase was added.

**Commits are manual.** Automated tools never commit, push, publish or release.

## Testing

- **Unit and integration** (Vitest): beside the code, as `*.test.ts`. Query by role and
  name, as a user would find things.
- **End-to-end** (Playwright, `tests/e2e`): runs against the production build. Covers real
  browser behavior such as storage, layout, accessibility and offline use.
- **Fixtures** (`tests/fixtures`): synthetic only.
- **Round trips**: reading and writing an unedited file must reproduce it byte for byte.
- **Real projects** (`tests/integration/realProject.test.ts`): skipped in CI, since game
  data cannot be committed. Run it before finishing any change to `packages/pokecrystal`.
  It only reads:

  ```bash
  POKECRYSTAL_DIR=/path/to/pokecrystal pnpm test realProject
  ```

A bug fix starts with a failing test.

## Continuous integration

- `ci.yml` runs what `pnpm check` does, on every pull request and on `main`.
- `security.yml` also runs weekly. It looks for known vulnerabilities with `pnpm audit`,
  and analyzes the code with CodeQL, which is skipped while the repository is private.
- Dependabot proposes updates weekly.
- Actions are pinned to commit hashes, since tags can be moved. Keep the version in a
  comment.

## Browser compatibility

| Browser      | Minimum | Project folders        |
| ------------ | ------- | ---------------------- |
| Chrome, Edge | 123     | Open and save directly |
| Firefox      | 121     | Import and export      |
| Safari       | 17.5    | Import and export      |

Minimums come from the CSS `light-dark()`
function and are also the build target in `apps/web/vite.config.ts`.

- Detect features, never browser names.
- Direct folder access needs `showDirectoryPicker()` and a secure context: HTTPS or
  `localhost`.
- Automated tests run in Chromium only. Firefox and Safari are untested so far.
- The editor is designed for desktop. Narrow windows stack the panels.

## Builds

Assets use relative URLs, so one build works at any path, including GitHub Pages.
Deployment is not configured yet.

Production builds have a Content Security Policy, set in `apps/web/vite.config.ts`. It
blocks inline scripts and styles, and every connection to a server.
