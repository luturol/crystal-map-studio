# Agent instructions

Current phase: **CMS 2.10 (frames, sprite sheets and tile animations)**. Update this line when a
phase is approved.

## Scope

- State the phase of every task, and implement only the approved phase
  ([docs/ROADMAP.md](docs/ROADMAP.md)).
- Stop when the phase is complete and wait for approval.
- Major scope changes need approval.
- Never modify a pokecrystal checkout outside this repository. Reading one is fine.

## Git

- Never commit, push, publish or create a release automatically.
- Finish by suggesting an English commit message that contains the phase.
- Preserve existing user changes.

## Work

- Diagnose and report the root cause before fixing a defect.
- Verify behavior end to end: run it, do not infer it from reading code.
- Never silently weaken a test.
- Do not invent format details or hardware limits. Cite pokecrystal source, and record
  what you learn in [docs/TECHNICAL_CONSTRAINTS.md](docs/TECHNICAL_CONSTRAINTS.md).
- Ask before installing global software or system dependencies.
- Never add ROMs or Pokémon assets.
- Report blockers, limitations, assumptions and deviations.

## Commands

Use pnpm only. `pnpm check` runs everything CI does; see
[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) for the individual commands.

## Code

- Package boundaries are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and enforced by
  ESLint. Do not disable those rules.
- Create a package only when its first real code lands.
- The interface must not present unfinished features as working
  ([docs/UI_UX_GUIDELINES.md](docs/UI_UX_GUIDELINES.md)).
