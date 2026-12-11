# UI/UX guidelines

Crystal Map Studio is a development tool: compact, quiet and quick from the keyboard. It
takes cues from Tiled, Aseprite, Porymap, Godot and Visual Studio Code without copying
their assets or interfaces.

## Layout

```
┌──────────────────────────────────────────────┐
│ Menus                             Workspaces │
├───────────┬──────────────────────┬───────────┤
│ Project   │        Canvas        │ Inspector │
│ explorer  │                      │           │
├───────────┴──────────────────────┴───────────┤
│ Validation (later also the timeline)         │
├──────────────────────────────────────────────┤
│ Status                                       │
└──────────────────────────────────────────────┘
```

Panels resize and hide; the choice is remembered. The empty canvas shows one Game Boy
Color screen, 160×144 pixels at 3×, divided into 32-pixel metatiles: the units people
using this tool think in.

## Visual design

Tokens are in `packages/ui/src/styles.css`. Use them instead of literal values.

- **Color:** cool slate surfaces and one ice-blue accent, for selection and focus only. The
  interface stays muted because the user's artwork is the colorful part.
- **Type:** the system font at 12 and 13 pixels, so the tool feels native and loads nothing.
- **Space:** multiples of 4 pixels.
- **Structure:** one-pixel lines. No cards, gradients or shadows.
- **Themes:** light, dark, or matching the system. Check changes in both.

## Artwork

- Scale by whole numbers with nearest-neighbor sampling (`image-rendering: pixelated`).
- Show what is missing as checks, never as invented artwork.
- Never let the theme affect the colors of artwork.

## Honesty

- Never show a control that looks usable but does nothing.
- An unfinished feature may appear only as text, or as a disabled menu item naming its
  phase.
- Empty states say what belongs there and, when possible, how to begin.
- Unsaved changes are visible at all times, and discarding them needs confirmation.

## Writing

Sentence case and plain verbs. Errors say what happened and how to fix it. An action keeps
one name everywhere.

## Keyboard

| Action                                            | macOS                       | Windows, Linux         |
| ------------------------------------------------- | --------------------------- | ---------------------- |
| Open project folder                               | ⌘O                          | Ctrl+O                 |
| Draw: pencil, fill, line, rectangle, pick, select | P, F, L, R, I, S            | P, F, L, R, I, S       |
| Draw: choose a color                              | 1 to 4                      | 1 to 4                 |
| Save changes                                      | ⌘S                          | Ctrl+S                 |
| Toggle project explorer                           | ⌘B                          | Ctrl+B                 |
| Toggle inspector                                  | ⌘I                          | Ctrl+I                 |
| Toggle validation                                 | ⌘J                          | Ctrl+J                 |
| Undo, redo                                        | ⌘Z, ⇧⌘Z                     | Ctrl+Z, Ctrl+Shift+Z   |
| Paint, fill, rectangle, pick                      | P, F, R, I                  | P, F, R, I             |
| Warps, events, connections                        | W, E, N                     | W, E, N                |
| Move the focused warp or event                    | Arrows                      | Arrows                 |
| Show or hide collision                            | C                           | C                      |
| Move over the map, use the tool                   | Arrows, Enter or Space      | Arrows, Enter or Space |
| Pick blocks with any tool                         | Right-drag                  | Right-drag             |
| Cancel a rectangle or pick                        | Escape                      | Escape                 |
| Zoom, with the map focused                        | + and −                     | + and −                |
| Zoom at the pointer                               | ⌘ or Ctrl + wheel, or pinch | Ctrl + wheel, or pinch |

Shortcuts appear in menus or tooltips, and do nothing while the user is typing. Those that
are a single key work only while focus is in the map editor.

## Accessibility

Target WCAG 2.2 AA.

- Everything works from the keyboard, with a visible focus outline.
- Follow the [WAI-ARIA patterns](https://www.w3.org/WAI/ARIA/apg/patterns/).
- Disabled menu items stay focusable, so that everyone can learn why.
- Color is never the only signal.
- Automated axe checks run in both themes. They do not replace trying it yourself.
