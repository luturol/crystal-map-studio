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

### Create tilesets

Open a tileset and choose **Copy as new tileset…**, or name one when you create a map. It
starts as a copy, and changing it leaves the original alone. **Draw tiles** opens its image.

A map's toolbar chooses its tileset, and opens it. Blocks are numbered, so giving a map one
that is not a copy of its own usually changes what the whole map looks like.

## Replace images

The **Assets** tab shows the project's images. Choose one to see where it is used, export it
as a PNG, or replace it with one of your own.

A replacement must be the same size. Images of characters, icons and tilesets may use only
white, black and two grays (`#aaaaaa` and `#555555`), because the game colors them. Pictures
of trainers and Pokémon may use white, black and any two other colors. A Pokémon's front and
back must use the same two, so if you change its colors, replace both before saving.

### Draw on images

Choosing an image opens it to draw on, with a pencil (P), fill (F), line (L), rectangle (R),
color picker (I, or right-click) and selection (S). Keys 1 to 4 choose a color. A selection
can be dragged, moved with the arrow keys, copied, cut and pasted, even into another image,
and flipped.

Images of characters and tilesets are shown in the game's colors, which you can turn off.

### Change colors

- **Pokémon and trainers:** use the sliders beside the picture. A Pokémon's front and back
  change together, and its shiny colors are below.
- **Everything else:** choose **Palettes** in the Assets tab. These colors are shared, so a
  change can show in many places.

### Animate Pokémon

A Pokémon's front picture has its frames one below the other. Below the drawing is a
timeline of its entrance, and of the idle animation that menus add.

- **Play** it, or go from step to step.
- Choose a step to change its frame or how many ticks it lasts. There are about 60 ticks in
  a second.
- Add, delete and move steps. **Repeat** makes a step play more than once.
- **Show the frame before**, above the drawing, shows it faintly where a frame is white.

Characters and icons show how they move beside the drawing. The game decides their speed.

### If a picture does not fit

The game compresses the pictures of Pokémon and trainers into banks that are full. When you
save one that was redrawn, its line in `gfx/pics.asm` moves to a section with room, which
fits about 20. If building then says that a section grew too big, there is no room left for
so many.

## Characters

The **Characters** tab shows what people and objects on maps can look like.

- **New character…** starts as a copy of another, or from a PNG of the same size. It moves as
  the one it was copied from. **Draw** opens it for drawing.
- **Palette** is what it has unless a map says otherwise.
- A new character can be removed until you save, if nothing uses it.

Indoor maps can show any character. Towns and routes can show only those in the list of their
group, under **Towns and routes** in the project explorer. Choose a place in the list to put
another character there. The game has little memory for them, so:

- **no steps** means that the character glides when it walks.
- **no room** means that it would look broken. Saving is not possible until you fix it.

## Trainers

The **Trainers** tab shows each class of trainer as a battle with it begins.

- **Name in battle** is what comes before the trainer's own name.
- **Picture** can be that of another class. Its colors come with it.
- **Use a copy** gives the class a picture of its own, to draw on without changing others.
- **Use a new PNG…** takes a picture of 56 × 56 pixels, in white, black and two other colors.

A picture that no class has any more is taken out of the game when you save, but its PNG
stays in the project's folder. New pictures go to the section "Pics 20" of `gfx/pics.asm`,
which has room for about a dozen. Creating classes is not possible yet.

## Pokémon

The **Pokémon** tab shows each one where battles do, with its frames, colors, icon and
animations.

- **Draw front** and **Draw back** open its pictures.
- **Add a copy of frame** adds one to the end. Draw on it, and then choose it in the
  timeline. Removing a frame corrects the animations.
- The game has room for only so many tiles that differ from the first frame. The count is
  below the frames.
- The icon is what the party shows, and maps. Drawing on it changes every Pokémon with it.

### Frames

Below a front's picture, in the **Pokémon** tab and in the library, are its frames.
**Duplicate**, **Move earlier**, **Move later** and **Remove** change them, and the
animations follow, so that they show the same pictures. Frame 0 is the one that does not
move.

Under the timeline, **Export steps** saves an animation as a file, and **Import steps…**
takes one, such as from another project. With **Replace…**, a front can take a sprite
sheet with any number of frames.

### Looks

A Pokémon can have several looks, of which the game has one. A look is its pictures, colors
and animations.

1. Under **Looks**, give the current one a name and choose **Save this look**.
2. Change the Pokémon, and save that look too.
3. Choose **Use** to put one in the game, in the place of the other, and save.

If the current look is not among those saved, you are asked whether to keep it. Looks are in
the project's `variants` folder, which building ignores. Deleting one takes it off the list,
but leaves its files there.

## From one thing to another

- A character on a map leads to what it looks like, and to its class if it is a trainer.
  **New look for it…** makes one for that character alone, and loads it outdoors if needed.
- **Edits not saved**, at the bottom, lists what you edited and leads to each.
- **Help**, **Build and test the game…** says how to make the game after saving.

## Tile animations

**Assets**, **Tile animations** has the parts of tilesets that move, such as water and
flowers. Each frame is an image, shown with the others of its animation. How fast they
change is code in `engine/tilesets/tileset_anims.asm`, which the editor leaves as it is.

Characters that turn, in the library, are shown facing each way.

## Library

The **Library** tab keeps pictures that belong to nothing in the game yet, such as the
artwork of a new Pokémon. They are in the project's `library` folder, which building
ignores, so nothing of the game changes until you use them.

1. Choose **New picture…**, a name, a folder and a kind. Start blank, from a PNG, or from a
   copy of an image of the project. Its size and colors are checked.
2. Draw and animate it as any other image. Fronts of Pokémon have their own animations.
3. Rename, duplicate or delete it. Deleting takes it off the list, but leaves its files.
4. Use it when you want to:
   - a character becomes a new character;
   - a trainer becomes the picture of a class;
   - a front, with a back if you choose one, becomes a look of a Pokémon. Several can be
     made for one species, and none replaces it until you choose **Use** there.

Icons and other pictures can be drawn and exported, but the game has no place to put them
yet. Registering a new species is not possible: see the roadmap.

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
