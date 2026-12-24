# Crystal Map Studio

A browser-based visual editor for ROM hacks built on the
[pret/pokecrystal](https://github.com/pret/pokecrystal) disassembly. It edits the
disassembly's source files, never a compiled ROM.

**Status: CMS 2.0, the first stable map editor.** Open a pokecrystal project, edit its maps
and tilesets, save the result to the project, and build it as usual. Start with the
[user guide](docs/USER_GUIDE.md). It can also draw on
the project's images, change palettes and Pokémon's animations, create tilesets and characters, change trainers and Pokémon, and keep a library of
new artwork. See the
[roadmap](docs/ROADMAP.md).

## Principles

- **Local-first.** Everything runs in your browser. No backend, account or upload.
- **Non-destructive.** Source the editor does not understand is preserved, and nothing
  is overwritten without confirmation.
- **Standard pokecrystal first.** Features needing engine changes are optional and
  clearly marked.
- **Bring your own project.** No ROMs or Pokémon assets are included.

## Run it

You need Node.js 22.22.2 or later in the 22 line (or 24.15+) and
[pnpm](https://pnpm.io/installation).

```bash
pnpm install
pnpm dev
```

## Documentation

- [User guide](docs/USER_GUIDE.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Roadmap](docs/ROADMAP.md)
- [Development](docs/DEVELOPMENT.md), including browser compatibility
- [Technical constraints and risks](docs/TECHNICAL_CONSTRAINTS.md)
- [UI/UX guidelines](docs/UI_UX_GUIDELINES.md)
- [Contributing](CONTRIBUTING.md)
- [Reporting a vulnerability](SECURITY.md)

## License

Original code is under the [MIT License](LICENSE). Pokémon and Pokémon Crystal are
trademarks of their respective owners. This is an unofficial fan project, not affiliated
with or endorsed by Nintendo, Game Freak, Creatures or The Pokémon Company.
