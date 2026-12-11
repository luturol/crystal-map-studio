# Architecture

Crystal Map Studio is a static, client-side application in a pnpm monorepo.

## Packages

| Package                | Responsibility                                       | Starts in  |
| ---------------------- | ---------------------------------------------------- | ---------- |
| `apps/web`             | React application: workspaces, browser APIs, storage | **Exists** |
| `packages/ui`          | Presentational editor components and design tokens   | **Exists** |
| `packages/core`        | Domain models, editing operations, validation, undo  | **Exists** |
| `packages/pokecrystal` | Reading and writing pokecrystal source files         | **Exists** |
| `packages/renderer`    | Drawing maps, tilesets and palettes to pixels        | **Exists** |
| `packages/assets`      | Asset management and conversion                      | **Exists** |
| `packages/animation`   | Frame-based animation                                | **Exists** |

A package is created when its first real code lands. Beside them, `tests/fixtures` holds
a synthetic pokecrystal project, `tests/integration` tests packages against it, and
`tests/e2e` holds the Playwright tests.

## Dependency rules

```mermaid
graph TD
  web[apps/web] --> ui[packages/ui]
  web --> pokecrystal
  web --> renderer
  web --> assets
  web --> animation
  pokecrystal --> core
  pokecrystal --> assets
  renderer --> core
  assets --> core
  animation --> core
```

Enforced by ESLint in `eslint.config.js`:

1. Packages never import from `apps`.
2. Only `apps/web` and `packages/ui` use React.
3. `core`, `pokecrystal`, `assets` and `animation` use no browser globals, so they run in tests,
   Web Workers and Node.js alike.
4. `packages/ui` imports no other workspace package. It receives data through props.
5. Packages are imported through their public entry point, never `src`.

## Decisions

**Packages export TypeScript source.** Vite compiles it directly, so there is no build
order or watch process. Revisit if a package is published to npm.

**File access belongs to the application.** `packages/pokecrystal` reads through a small
`ProjectFiles` interface and will return proposed changes. `apps/web` decides how bytes are read and written: the File
System Access API, or import and export where that is unavailable.

**Support for other disassemblies** means adding a sibling of `packages/pokecrystal` that
produces `core` models. No adapter interface is defined yet: one implementation is not
enough to design it well.

**Engine extensions**, such as visual variants of a species, will live outside
`packages/pokecrystal`, so standard projects can never receive nonstandard output.

**State** is plain React state, with one reducer for edits and undo.

**Preferences** are stored in IndexedDB and checked field by field when read. If storage
is blocked, the application uses defaults.

## How a project opens

1. `apps/web` asks for a folder, read-only, and wraps it as `ProjectFiles`. With the File
   System Access API, files are read only as needed. Otherwise a folder input lists them
   all first.
2. `loadProject` reads seven assembly files, and each map's script file for its warps. `AsmDocument` keeps each file's exact text
   and finds statements in it, with offsets. It does not evaluate assembly: macro bodies
   are skipped, and anything inside `IF` or `REPT` produces a warning.
3. Entries are joined by name into `core` models. A map needs `map_const`,
   `map_attributes`, `map` and a block file.
4. Problems become diagnostics, and the rest still opens. Only a folder that cannot be a
   project throws `ProjectFormatError`.

## How a map is drawn

1. `createArtworkLoader`, in `packages/pokecrystal`, reads what a map needs when it is first
   shown: block file, metatiles, tile image, palette map and colors. It applies the game's
   rules and returns a `MapArtwork`, which contains no pokecrystal details beyond them.
   Files shared between maps are read once per opened project.
2. `renderMap`, in `packages/renderer`, turns that into RGBA pixels. It has no browser
   code, so tests check exact pixels.
3. `MapView`, in `apps/web`, puts them on a canvas at one pixel per map pixel. CSS scales
   it, so zooming never draws again.

PNGs are decoded by our own decoder, in `packages/assets`, rather than by the browser.
Browsers only give pixels back through a canvas, which some alter slightly to prevent
fingerprinting. Those drawn on maps have to be grayscale, like pokecrystal's own.

Anything missing is left transparent and counted, so one bad block does not hide a map. If
`LoadSpecialMapPalette` was changed beyond what the editor follows, the map is drawn in
ordinary colors with a notice.

Collision is read separately, so a problem with it does not prevent drawing the map.
`packages/pokecrystal` turns each step into a kind, such as wall or ledge, and
`CollisionCanvas` draws that over the map.

## How a map is edited

Editing operations are plain functions in `packages/core`. They never change their input.

- A `BlockDocument` holds one block file: its original bytes and its current ones.
  Documents belong to block files rather than maps, because maps can share a file. A map
  whose block file is too short is not editable.
- `links.ts` edits warps, connections, and events: characters, signs and triggers. One edit can change several maps: deleting a warp
  renumbers the warps that lead to later ones, and a connection changes on both sides.
  Resizing a map moves all of them along with its blocks.

- `tilesetEdits.ts`, in `apps/web/src`, holds new contents for tileset files, by path, since
  tilesets share them. The artwork loader draws with these in place of the project's files.

`Edits`, in `apps/web/src/mapEdits.ts`, is everything changed since the project was opened.
`withEdits` gives the project as it would be; the project as read is never changed. Undo
keeps earlier `Edits`, which share whatever did not change. It covers the whole project and
opens the map where the change was made. Changes made in one drag undo together.

Edits are kept in memory until they are saved.

## Images

`loadAssets`, in `packages/pokecrystal`, finds the project's images from the source that
includes them, and what uses each. `prepareImage`, in `packages/assets`, checks a
replacement against the rules for its kind, and encodes it as the project's own images are.
The artwork loader draws with replaced images, and they are saved like any other edit.

Drawing makes a new PNG with every stroke, so that it can be undone like anything else.
Those PNGs are not compressed until they are saved, and `imageEdits.ts` remembers what each
holds, so that none is decoded twice. Pictures that share a palette are recolored together.

## Library

Pictures that belong to nothing yet are in the project's `library` folder, listed in
`library/library.json`. `packages/pokecrystal` turns each into an `Asset`, so that the
same editors draw and animate them. Using one copies it to where the game wants it.

## Looks

Other looks of Pokémon are files in the project's `variants` folder, and a list of them in
`variants/pokemon.json`, since folders cannot be listed. Using one is an edit to the files
that the game is built from, like any other.

## Animations

`packages/animation` plays a Pokémon's animation as the game would, into a list of frames
and how long each is shown, and edits its commands. Those that go back to an earlier step
are corrected when steps move. `packages/pokecrystal` reads and writes the commands, and
`Player`, in `apps/web`, shows the frames at 59.73 ticks a second.

## How edits are saved

1. `planExport`, in `packages/pokecrystal`, compares the project as read with the project as
   edited, and finds the new contents of each file. `AsmEditor` replaces only the arguments
   and lines that differ. Nothing is written yet.
2. It reads the result back with `loadProject`. If that gives anything but the edited
   project, saving is refused: it would be a defect in the editor.
3. `SaveDialog` shows every change. Errors that would break the game or its build, and that
   the edits caused, prevent saving.
4. Each file is compared with what was read when the project was opened. If something else
   changed it, the user has to agree to replace it. This is checked again on saving.
5. Files are written one by one, each replaced only when complete. If one fails, the user is
   told how many were saved, and can try again.
6. The project is read again, which clears the undo history.

Browsers that cannot write to folders download a zip of the changed files instead.

A new map is given ROM sections of its own for its attributes, blocks and scripts, which
the linker places wherever there is room.

## Non-destructive editing policy

Binding on every phase that writes files:

1. Nothing is written without the user seeing the pending changes and confirming.
2. Parsing keeps the original text. Edits replace only the affected ranges, so comments,
   formatting, scripts and unrecognized macros survive byte for byte.
3. A file that is read and not edited is never rewritten.
4. Before writing, the file on disk is compared with what was read. If it changed, the
   user is asked.
5. Anything unsupported produces a message, never a guess.
6. Species identifiers, persistent structures and save formats are never changed silently.
