import {
  applyChanges,
  createBlockDocument,
  disconnectMaps,
  isModified,
  resize,
  shiftLinks,
  type AnimationCommand,
  type BlockChanges,
  type CharacterSprite,
  type BlockDocument,
  type Color,
  type EventLimits,
  type GameMap,
  type LibraryItem,
  type MapGroup,
  type PokemonVariant,
  type LinkChanges,
  type Links,
  type Margins,
  type Project,
  type Size,
} from '@crystal-map-studio/core';
import {
  isSameVariant,
  LIBRARY_PATH,
  VARIANTS_PATH,
  type Look,
  type NewTileset,
} from '@crystal-map-studio/pokecrystal';

import {
  changedTilesetFiles,
  NO_TILESET_EDITS,
  type TilesetEdits,
  dropTilesetEdits,
} from './tilesetEdits';

export interface NewMap {
  readonly groupId: string;
  readonly map: GameMap;
  readonly blocks: Uint8Array;
}

/** Everything changed since the project was opened. Never changed in place. */
export interface Edits {
  /** By block file, because maps that share one are edited together. */
  readonly documents: ReadonlyMap<string, BlockDocument>;
  readonly newMaps: readonly NewMap[];
  readonly newTilesets: readonly NewTileset[];
  /** The tilesets of maps that were given another, by map. */
  readonly mapTilesets: ReadonlyMap<string, string>;
  /** By map id. Only maps whose links were edited. */
  readonly links: ReadonlyMap<string, Links>;
  readonly tilesets: TilesetEdits;
  /** PNGs, by path. */
  readonly images: ReadonlyMap<string, ImageEdit>;
  /** Every color of palette files, by path. */
  readonly palettes: ReadonlyMap<string, PaletteEdit>;
  /** Pokémon's animations, by path. */
  readonly animations: ReadonlyMap<string, AnimationEdit>;
  readonly newCharacters: readonly NewCharacter[];
  /** The palettes of characters that were given another, by sprite. */
  readonly characterPalettes: ReadonlyMap<string, string>;
  /** Sprites of outdoor maps, by the name of their list. */
  readonly outdoorSprites: ReadonlyMap<string, readonly string[]>;
  /** By class of trainer. */
  readonly trainerNames: ReadonlyMap<string, string>;
  readonly trainerPictures: ReadonlyMap<string, TrainerPicture>;
  /** Saved only if a class of trainer has them. */
  readonly newPictures: readonly NewPicture[];
  /** The icons of species that were given another. */
  readonly speciesIcons: ReadonlyMap<string, string>;
  readonly newVariants: readonly NewVariant[];
  readonly removedVariants: readonly PokemonVariant[];
  readonly newLibraryItems: readonly NewLibraryItem[];
  /** New names and folders, by item. */
  readonly libraryNames: ReadonlyMap<string, Pick<LibraryItem, 'name' | 'folder'>>;
  /** Those taken off the list, by id. Their files stay. */
  readonly removedLibraryItems: readonly string[];
}

export interface NewLibraryItem {
  readonly item: LibraryItem;
  /** What its files begin with, by path. */
  readonly files: ReadonlyMap<string, Uint8Array>;
}

export interface NewVariant extends PokemonVariant {
  readonly look: Look;
}

export interface TrainerPicture {
  /** Its label. */
  readonly picture: string;
  readonly imagePath: string;
}

export interface NewPicture extends TrainerPicture {
  /** A PNG, before any drawing. */
  readonly image: Uint8Array;
}

export interface NewCharacter {
  readonly sprite: CharacterSprite & { readonly imagePath: string };
  /** A PNG, before any drawing. */
  readonly image: Uint8Array;
}

export interface AnimationEdit {
  readonly original: readonly AnimationCommand[];
  readonly current: readonly AnimationCommand[];
}

export interface PaletteEdit {
  readonly original: readonly Color[];
  readonly current: readonly Color[];
}

export interface ImageEdit {
  readonly original: Uint8Array;
  readonly current: Uint8Array;
}

export const NO_EDITS: Edits = {
  documents: new Map(),
  newMaps: [],
  newTilesets: [],
  mapTilesets: new Map(),
  links: new Map(),
  tilesets: NO_TILESET_EDITS,
  images: new Map(),
  palettes: new Map(),
  animations: new Map(),
  newCharacters: [],
  characterPalettes: new Map(),
  outdoorSprites: new Map(),
  trainerNames: new Map(),
  trainerPictures: new Map(),
  newPictures: [],
  speciesIcons: new Map(),
  newVariants: [],
  removedVariants: [],
  newLibraryItems: [],
  libraryNames: new Map(),
  removedLibraryItems: [],
};

export const allMaps = (project: Project): GameMap[] =>
  project.mapGroups.flatMap(({ maps }) => maps);

/** What the game allows on a project's maps. */
export function eventLimits({ maxCharacters, mapGroups }: Project): EventLimits {
  const sprites = new Map<string, readonly string[]>();
  for (const { maps, outdoorSprites } of mapGroups) {
    if (!outdoorSprites) continue;
    for (const { id, environment } of maps) {
      // As in CheckOutdoorMap.
      if (/^(TOWN|ROUTE)$/.test(environment)) sprites.set(id, outdoorSprites);
    }
  }
  return { maxCharacters, sprites };
}

function outdoorSpritesOf({ outdoorLabel }: MapGroup, edits: Edits) {
  const outdoorSprites = edits.outdoorSprites.get(outdoorLabel ?? '');
  return outdoorSprites && { outdoorSprites };
}

/** The project as it would be with the edits. */
export function withEdits(project: Project, edits: Edits): Project {
  const { documents, newMaps, links, tilesets } = edits;
  const edited = (map: GameMap): GameMap => {
    const document = documents.get(map.blocksPath);
    // Maps of different sizes can share a file, but then it is never resized.
    const size =
      document && document.size !== document.originalSize ? document.size : undefined;
    const changed = links.get(map.id);
    const tilesetId = edits.mapTilesets.get(map.id);
    if (!size && !changed && tilesetId === undefined) return map;
    return {
      ...map,
      ...size,
      ...changed,
      ...(tilesetId !== undefined && { tilesetId }),
    };
  };
  return {
    ...project,
    sprites: [...project.sprites, ...edits.newCharacters.map(({ sprite }) => sprite)].map(
      (sprite) => ({
        ...sprite,
        palette: edits.characterPalettes.get(sprite.id) ?? sprite.palette,
      }),
    ),
    library:
      project.library &&
      [...project.library, ...edits.newLibraryItems.map(({ item }) => item)]
        .filter(({ id }) => !edits.removedLibraryItems.includes(id))
        .map((item) => ({ ...item, ...edits.libraryNames.get(item.id) })),
    variants: project.variants && [
      ...project.variants.filter(
        (one) => !edits.removedVariants.some((removed) => isSameVariant(one, removed)),
      ),
      ...edits.newVariants,
    ],
    species: project.species.map((one) => ({
      ...one,
      icon: edits.speciesIcons.get(one.id) ?? one.icon,
    })),
    trainers: project.trainers.map((trainer) => ({
      ...trainer,
      ...edits.trainerPictures.get(trainer.id),
      name: edits.trainerNames.get(trainer.id) ?? trainer.name,
    })),
    tilesets: [
      ...project.tilesets,
      ...edits.newTilesets.map(({ tileset }) => tileset),
    ].map((tileset) => {
      const metatiles = tilesets.metatiles.get(tileset.metatilesPath)?.current;
      return metatiles
        ? { ...tileset, metatileCount: Math.floor(metatiles.length / 16) }
        : tileset;
    }),
    mapGroups: project.mapGroups.map((group) => ({
      ...group,
      ...outdoorSpritesOf(group, edits),
      maps: [
        ...group.maps,
        ...newMaps.filter(({ groupId }) => groupId === group.id).map(({ map }) => map),
      ].map(edited),
    })),
  };
}

/** A block file, and what to use if this is its first edit. */
export interface BlockTarget {
  readonly path: string;
  readonly original: Uint8Array;
  readonly size: Size;
}

function editDocument(
  edits: Edits,
  { path, original, size }: BlockTarget,
  edit: (document: BlockDocument) => BlockDocument,
): Edits {
  const current = edits.documents.get(path) ?? createBlockDocument(original, size);
  const next = edit(current);
  if (next === current) return edits;
  return { ...edits, documents: new Map(edits.documents).set(path, next) };
}

export const paintBlocks = (
  edits: Edits,
  target: BlockTarget,
  changes: BlockChanges,
): Edits => editDocument(edits, target, (document) => applyChanges(document, changes));

/** Changes links, given the maps as they currently are. */
export function editLinks(
  edits: Edits,
  project: Project,
  edit: (maps: readonly GameMap[]) => LinkChanges,
): Edits {
  const changes = edit(allMaps(withEdits(project, edits)));
  if (changes.size === 0) return edits;
  return { ...edits, links: new Map([...edits.links, ...changes]) };
}

/** Resizes every map that uses a block file, and keeps their links in place. */
export function resizeMaps(
  edits: Edits,
  project: Project,
  target: BlockTarget,
  margins: Margins,
  fill: number,
): Edits {
  const resized = editDocument(edits, target, (document) =>
    resize(document, margins, fill),
  );
  return editLinks(resized, project, (maps) =>
    shiftLinks(
      maps,
      maps.filter(({ blocksPath }) => blocksPath === target.path).map(({ id }) => id),
      margins,
    ),
  );
}

/** Replaces an image, or restores it if it is the original again. */
export function replaceImage(
  edits: Edits,
  path: string,
  original: Uint8Array,
  current: Uint8Array,
): Edits {
  const images = new Map(edits.images);
  if (current === original) images.delete(path);
  else images.set(path, { original, current });
  return { ...edits, images };
}

/** Changes one color of a palette file. */
export function editPalette(
  edits: Edits,
  path: string,
  original: readonly Color[],
  index: number,
  color: Color,
): Edits {
  const before = edits.palettes.get(path)?.current ?? original;
  if (same(before[index], color)) return edits;
  const current = before.with(index, color);
  const palettes = new Map(edits.palettes);
  if (same(current, original)) palettes.delete(path);
  else palettes.set(path, { original, current });
  return { ...edits, palettes };
}

/** Changes a Pokémon's animation. */
export function editAnimation(
  edits: Edits,
  path: string,
  original: readonly AnimationCommand[],
  edit: (commands: readonly AnimationCommand[]) => readonly AnimationCommand[],
): Edits {
  const before = edits.animations.get(path)?.current ?? original;
  const current = edit(before);
  if (same(before, current)) return edits;
  const animations = new Map(edits.animations);
  if (same(current, original)) animations.delete(path);
  else animations.set(path, { original, current });
  return { ...edits, animations };
}

/** New pictures that a class of trainer has. */
export const usedPictures = ({ newPictures, trainerPictures }: Edits): NewPicture[] => {
  const used = new Set(Array.from(trainerPictures.values(), ({ picture }) => picture));
  return newPictures.filter(({ picture }) => used.has(picture));
};

/** Adds an item, unless it was just added, as when a button is clicked twice. */
export const addLibraryItem = (edits: Edits, added: NewLibraryItem): Edits =>
  edits.newLibraryItems.some(({ item }) => item.id === added.item.id)
    ? edits
    : { ...edits, newLibraryItems: [...edits.newLibraryItems, added] };

export function renameLibraryItem(
  edits: Edits,
  project: Project,
  id: string,
  names: Pick<LibraryItem, 'name' | 'folder'>,
): Edits {
  const before = withEdits(project, edits).library?.find((item) => item.id === id);
  if (!before || (before.name === names.name && before.folder === names.folder)) {
    return edits;
  }
  const libraryNames = new Map(edits.libraryNames);
  const original = project.library?.find((item) => item.id === id);
  if (original?.name === names.name && original.folder === names.folder) {
    libraryNames.delete(id);
  } else libraryNames.set(id, names);
  return { ...edits, libraryNames };
}

/** Takes an item off the list. One that was never saved is forgotten. */
export function removeLibraryItem(edits: Edits, id: string): Edits {
  const added = edits.newLibraryItems.find(({ item }) => item.id === id);
  const libraryNames = new Map(edits.libraryNames);
  libraryNames.delete(id);
  if (!added) {
    return {
      ...edits,
      libraryNames,
      removedLibraryItems: [...edits.removedLibraryItems, id],
    };
  }
  const paths = new Set(added.files.keys());
  const animations = new Map([...edits.animations].filter(([path]) => !paths.has(path)));
  return {
    ...edits,
    libraryNames,
    animations,
    images: new Map([...edits.images].filter(([path]) => !paths.has(path))),
    newLibraryItems: edits.newLibraryItems.filter((one) => one !== added),
  };
}

/** Adds a look, unless it was just added, as when a button is clicked twice. */
export const addVariant = (edits: Edits, variant: NewVariant): Edits =>
  edits.newVariants.some((one) => isSameVariant(one, variant))
    ? edits
    : { ...edits, newVariants: [...edits.newVariants, variant] };

export function removeVariant(edits: Edits, variant: PokemonVariant): Edits {
  const newVariants = edits.newVariants.filter((one) => !isSameVariant(one, variant));
  if (newVariants.length < edits.newVariants.length) return { ...edits, newVariants };
  return { ...edits, removedVariants: [...edits.removedVariants, variant] };
}

/** Replaces every color of a palette file. */
export function replacePalette(
  edits: Edits,
  path: string,
  original: readonly Color[],
  current: readonly Color[],
): Edits {
  // A file cannot get longer or shorter.
  if (current.length !== original.length) return edits;
  const palettes = new Map(edits.palettes);
  if (same(current, original)) palettes.delete(path);
  else palettes.set(path, { original, current });
  return { ...edits, palettes };
}

export const replaceAnimation = (
  edits: Edits,
  path: string,
  original: readonly AnimationCommand[],
  current: readonly AnimationCommand[],
): Edits => editAnimation(edits, path, original, () => current);

export function editSpeciesIcon(
  edits: Edits,
  project: Project,
  id: string,
  icon: string,
): Edits {
  const original = project.species.find((one) => one.id === id)?.icon;
  if ((edits.speciesIcons.get(id) ?? original) === icon) return edits;
  const speciesIcons = new Map(edits.speciesIcons);
  if (original === icon) speciesIcons.delete(id);
  else speciesIcons.set(id, icon);
  return { ...edits, speciesIcons };
}

export function editTrainerName(
  edits: Edits,
  project: Project,
  id: string,
  name: string,
): Edits {
  const original = project.trainers.find((one) => one.id === id)?.name;
  if ((edits.trainerNames.get(id) ?? original) === name) return edits;
  const trainerNames = new Map(edits.trainerNames);
  if (original === name) trainerNames.delete(id);
  else trainerNames.set(id, name);
  return { ...edits, trainerNames };
}

/** Gives a class of trainer another picture. */
export function editTrainerPicture(
  edits: Edits,
  project: Project,
  id: string,
  { picture, imagePath }: TrainerPicture,
): Edits {
  const original = project.trainers.find((one) => one.id === id)?.picture;
  const before = edits.trainerPictures.get(id)?.picture ?? original;
  if (before === picture) return edits;
  const trainerPictures = new Map(edits.trainerPictures);
  if (original === picture) trainerPictures.delete(id);
  else trainerPictures.set(id, { picture, imagePath });
  return { ...edits, trainerPictures };
}

/** Adds a picture, and gives it to a class of trainer. */
export const addTrainerPicture = (
  edits: Edits,
  project: Project,
  id: string,
  added: NewPicture,
): Edits =>
  editTrainerPicture(
    { ...edits, newPictures: [...edits.newPictures, added] },
    project,
    id,
    added,
  );

export const createCharacter = (edits: Edits, character: NewCharacter): Edits => ({
  ...edits,
  newCharacters: [...edits.newCharacters, character],
});

/** Removes a character that is not in the project's files yet. */
export function removeCharacter(edits: Edits, id: string): Edits {
  const removed = edits.newCharacters.find(({ sprite }) => sprite.id === id);
  if (!removed) return edits;
  const images = new Map(edits.images);
  images.delete(removed.sprite.imagePath);
  const characterPalettes = new Map(edits.characterPalettes);
  characterPalettes.delete(id);
  const rest = edits.newCharacters.filter((one) => one !== removed);
  const { number } = removed.sprite;
  return {
    ...edits,
    images,
    characterPalettes,
    // Numbers have to stay without gaps.
    newCharacters: rest.map((one) =>
      one.sprite.number < number
        ? one
        : { ...one, sprite: { ...one.sprite, number: one.sprite.number - 1 } },
    ),
  };
}

/** Gives a character another palette. */
export function editCharacterPalette(
  edits: Edits,
  project: Project,
  id: string,
  palette: string,
): Edits {
  const before = withEdits(project, edits).sprites.find((one) => one.id === id);
  if (!before || before.palette === palette) return edits;
  const characterPalettes = new Map(edits.characterPalettes);
  const original = project.sprites.find((one) => one.id === id);
  if (original?.palette === palette) characterPalettes.delete(id);
  else characterPalettes.set(id, palette);
  return { ...edits, characterPalettes };
}

/** Puts a sprite in a place of a list, or after its end. */
export function editOutdoorSprites(
  edits: Edits,
  project: Project,
  label: string,
  place: number,
  sprite: string,
): Edits {
  const original = project.mapGroups.find((one) => one.outdoorLabel === label);
  const before = edits.outdoorSprites.get(label) ?? original?.outdoorSprites;
  if (!before || place > before.length || before[place] === sprite) return edits;
  const current = before.toSpliced(place, 1, sprite);
  const outdoorSprites = new Map(edits.outdoorSprites);
  if (same(current, original?.outdoorSprites)) outdoorSprites.delete(label);
  else outdoorSprites.set(label, current);
  return { ...edits, outdoorSprites };
}

/** Removes a tileset that is not in the project's files yet. */
export function removeTileset(edits: Edits, id: string): Edits {
  const removed = edits.newTilesets.find(({ tileset }) => tileset.id === id);
  if (!removed) return edits;
  const paths = new Set(removed.files.keys());
  return {
    ...edits,
    newTilesets: edits.newTilesets.filter((one) => one !== removed),
    tilesets: dropTilesetEdits(edits.tilesets, paths),
    images: new Map([...edits.images].filter(([path]) => !paths.has(path))),
  };
}

export function editMapTileset(
  edits: Edits,
  project: Project,
  id: string,
  tilesetId: string,
): Edits {
  const map = allMaps(withEdits(project, edits)).find((one) => one.id === id);
  if (!map || map.tilesetId === tilesetId) return edits;
  const mapTilesets = new Map(edits.mapTilesets);
  const original = [
    ...allMaps(project),
    ...edits.newMaps.map((newMap) => newMap.map),
  ].find((one) => one.id === id);
  if (original?.tilesetId === tilesetId) mapTilesets.delete(id);
  else mapTilesets.set(id, tilesetId);
  return { ...edits, mapTilesets };
}

export function createMap(edits: Edits, newMap: NewMap): Edits {
  const { width, height, blocksPath } = newMap.map;
  return {
    ...edits,
    documents: new Map(edits.documents).set(
      blocksPath,
      createBlockDocument(newMap.blocks, { width, height }),
    ),
    newMaps: [...edits.newMaps, newMap],
  };
}

/** Removes a map that is not in the project's files yet. */
export function removeMap(edits: Edits, project: Project, map: GameMap): Edits {
  let next = edits;
  for (const { direction } of map.connections ?? []) {
    next = editLinks(next, project, (maps) => disconnectMaps(maps, map.id, direction));
  }
  const documents = new Map(next.documents);
  documents.delete(map.blocksPath);
  const links = new Map(next.links);
  links.delete(map.id);
  const mapTilesets = new Map(next.mapTilesets);
  mapTilesets.delete(map.id);
  return {
    ...next,
    documents,
    links,
    mapTilesets,
    newMaps: next.newMaps.filter((newMap) => newMap.map.id !== map.id),
  };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export interface Unsaved {
  /** Paths of the files that would change. */
  readonly files: ReadonlySet<string>;
  /** Ids of the maps that would change. */
  readonly maps: ReadonlySet<string>;
}

export function findUnsaved(project: Project, edits: Edits): Unsaved {
  const files = new Set<string>();
  const ids = new Set<string>();
  for (const [path, document] of edits.documents) {
    if (isModified(document)) files.add(path);
  }
  for (const { map } of edits.newMaps) {
    files.add(map.blocksPath);
    ids.add(map.id);
  }
  for (const path of changedTilesetFiles(edits.tilesets)) files.add(path);
  for (const one of edits.newTilesets) {
    for (const path of one.files.keys()) files.add(path);
    files.add('constants/tileset_constants.asm');
    files.add('data/tilesets.asm');
    files.add('gfx/tilesets.asm');
  }
  for (const id of edits.mapTilesets.keys()) {
    files.add('data/maps/maps.asm');
    ids.add(id);
  }
  const pictures = usedPictures(edits);
  const unused = new Set(
    edits.newPictures
      .filter((one) => !pictures.includes(one))
      .map(({ imagePath }) => imagePath),
  );
  for (const path of edits.images.keys()) if (!unused.has(path)) files.add(path);
  for (const { imagePath } of pictures) files.add(imagePath);
  const libraryEdits =
    edits.newLibraryItems.length +
    edits.libraryNames.size +
    edits.removedLibraryItems.length;
  if (libraryEdits > 0) files.add(LIBRARY_PATH);
  for (const { files: added } of edits.newLibraryItems) {
    for (const path of added.keys()) files.add(path);
  }
  if (edits.newVariants.length + edits.removedVariants.length > 0) {
    files.add(VARIANTS_PATH);
  }
  if (edits.speciesIcons.size > 0) files.add('data/pokemon/menu_icons.asm');
  if (edits.trainerNames.size > 0) files.add('data/trainers/class_names.asm');
  if (edits.trainerPictures.size > 0) {
    files.add('gfx/pics.asm');
    files.add('data/trainers/pic_pointers.asm');
    files.add('data/trainers/palettes.asm');
  }
  for (const path of edits.palettes.keys()) files.add(path);
  for (const path of edits.animations.keys()) files.add(path);
  for (const { sprite } of edits.newCharacters) {
    files.add(sprite.imagePath);
    files.add('constants/sprite_constants.asm');
    files.add('gfx/sprites.asm');
  }
  if (edits.newCharacters.length > 0 || edits.characterPalettes.size > 0) {
    files.add('data/sprites/sprites.asm');
  }
  if (edits.outdoorSprites.size > 0) files.add('data/maps/outdoor_sprites.asm');
  const before = new Map(allMaps(project).map((map) => [map.id, map]));
  for (const [id, { warps, connections, events }] of edits.links) {
    const map = before.get(id);
    if (!map) continue; // New, so already counted.
    if (!same(warps, map.warps) || !same(events, map.events)) {
      files.add(`maps/${map.name}.asm`);
      ids.add(id);
    }
    if (!same(connections, map.connections)) {
      files.add('data/maps/attributes.asm');
      ids.add(id);
    }
  }
  for (const map of before.values()) if (files.has(map.blocksPath)) ids.add(map.id);
  return { files, maps: ids };
}

export interface Place {
  readonly kind:
    'map' | 'tileset' | 'asset' | 'character' | 'trainer' | 'pokemon' | 'library';
  readonly id: string;
}

interface Step {
  readonly edits: Edits;
  /** What was open, to return to. */
  readonly place: Place;
  /** Changes with the same stroke are undone together. */
  readonly stroke?: number | undefined;
}

export interface History {
  readonly edits: Edits;
  readonly past: readonly Step[];
  readonly future: readonly Step[];
}

export const NEW_HISTORY: History = { edits: NO_EDITS, past: [], future: [] };

export type HistoryAction =
  | {
      readonly type: 'change';
      readonly place: Place;
      readonly stroke?: number;
      readonly change: (edits: Edits) => Edits;
    }
  | { readonly type: 'undo' | 'redo' | 'reset' };

/** The undo history covers the whole project, since one edit can change many maps. */
export function reduceHistory(history: History, action: HistoryAction): History {
  const { edits, past, future } = history;
  switch (action.type) {
    case 'change': {
      const next = action.change(edits);
      if (next === edits) return history;
      const { place, stroke } = action;
      const continues = stroke !== undefined && past.at(-1)?.stroke === stroke;
      return {
        edits: next,
        past: continues ? past : [...past, { edits, place, stroke }],
        future: [],
      };
    }
    case 'undo': {
      const step = past.at(-1);
      if (!step) return history;
      return {
        edits: step.edits,
        past: past.slice(0, -1),
        future: [...future, { edits, place: step.place }],
      };
    }
    case 'redo': {
      const step = future.at(-1);
      if (!step) return history;
      return {
        edits: step.edits,
        past: [...past, { edits, place: step.place }],
        future: future.slice(0, -1),
      };
    }
    case 'reset':
      return NEW_HISTORY;
  }
}
