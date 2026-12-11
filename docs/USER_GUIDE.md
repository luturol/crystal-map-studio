# User guide

Crystal Map Studio edits the maps and tilesets of a
[pokecrystal](https://github.com/pret/pokecrystal) project. It changes source files, never
a ROM, and nothing is written until you save.

## Before you begin

- Use Chrome or Edge, so that the editor can save to your folder. Firefox and Safari should
  work by importing the folder and downloading a zip, but have not been tested.
- **Commit your project with Git first.** `git diff` then shows exactly what the editor did,
  and `git restore` can take it back.

## Open a project

Choose **File → Open project folder…** and pick your pokecrystal folder. Problems found in
it are listed under **Validation**. Pokécenter 1F in Goldenrod has a character outside the
map in the original game too, so that warning is harmless.

## Edit maps

Choose a map in the project explorer. Then, in the toolbar:

| Tool            | Use it to                                                                    |
| --------------- | ---------------------------------------------------------------------------- |
| Paint (P)       | Draw with the block chosen on the right                                      |
| Fill (F)        | Replace a connected area of one block                                        |
| Rectangle (R)   | Draw a rectangle                                                             |
| Pick (I)        | Choose a block, or an area to paint with. Right-drag does this with any tool |
| Warps (W)       | Place doors and stairs, and choose where they lead                           |
| Events (E)      | Place characters, signs and triggers                                         |
| Connections (N) | Join maps at their edges, and line them up                                   |

**Collision** (C) shows where the player can walk, **Surroundings** shows the edges of
connected maps, and **Time** shows the map at another time of day. Zoom with + and −.

Some maps share one block file: all the ordinary houses, for example. The editor says when
editing a map changes others too.

### Create and resize maps

Use **Map → New map…** and **Map → Resize map…**. Resizing moves warps, events and
connections along with the ground, but not positions inside scripts. The dialog lists what
to check.

A new map cannot be reached until you connect it or place a warp to it.

### Scripts

Events run scripts by name. The editor suggests those in the map's own file, but does not
write scripts: do that in `maps/<Name>.asm`. Reopen the project afterwards.

## Edit tilesets

In the **Tilesets** tab, choose a block on the left and a tile on the right, then click in
the block to place it. Below it, set the collision of each quarter. A tile's palette is the
same in every block. Changes show at once on all maps that use the tileset.

## Replace images

The **Assets** tab shows the project's images. Choose one to see where it is used, export it
as a PNG, or replace it with one of your own.

A replacement must be the same size. Images of characters, icons and tilesets may use only
white, black and two grays (`#aaaaaa` and `#555555`), because the game colors them. Pictures
of trainers and Pokémon may use white, black and any two other colors. A Pokémon's front and
back must use the same two, so if you change its colors, replace both before saving.

## Save and build

1. Choose **File → Save changes…** (⌘S or Ctrl+S) and look over the changes.
2. Choose **Save to project**. The browser asks for permission the first time.
3. Run `make` in your project, as usual.

Saving clears the undo history.

If the editor lists problems, fix them first: they would break the game. If something else
changed a file since you opened the project, you can replace it, or cancel and open the
project again, which discards your edits.

If RGBLINK says that a section is too large, a map or tileset that grew does not fit in its
ROM bank. Make it smaller, or move it to another section in the source.

## Try it in the game

A change to a place you visited may not show in an old save, so start a new game if
something looks wrong.
