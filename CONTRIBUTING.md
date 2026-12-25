# Contributing

Set up your environment with [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md), then read
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for where code belongs.

## Before you start

Work follows the phases in [docs/ROADMAP.md](docs/ROADMAP.md). Open an issue before
working on anything outside the current phase.

## Pull requests

- Name the phase, for example `CMS 1.1`.
- Keep to one concern, and leave unrelated code alone.
- For a bug fix, explain the root cause and add a test that fails without the fix.
- Never weaken a test to make it pass.
- Justify each new dependency. Use pnpm only, and commit the lockfile.
- Run `pnpm check`. CI runs the same checks.

## Commits

Use [Conventional Commits](https://www.conventionalcommits.org/) in English, ending with
the phase: `feat: parse map headers (CMS 1.1)`.

## Copyrighted material

Never commit ROMs, saves, or graphics, maps or text from a Pokémon game, including in tests
and issues. Test fixtures must be synthetic.

The one exception is screenshots of the editor in use, which may show a project that is open
in it. They go in `docs/images`, and must show the editor, not only the game's art.

Contributions are licensed under the [MIT License](LICENSE).
