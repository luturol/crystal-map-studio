import { FIRST_POKEMON_SPRITE } from '@crystal-map-studio/core';
import type {
  AnimationCommand,
  Character,
  CharacterSprite,
  Color,
  Connection,
  GameMap,
  Project,
  Sign,
  Trigger,
  Warp,
} from '@crystal-map-studio/core';

import { AsmDocument, parseNumber, type AsmStatement } from './asm';
import { includedPath, readConstants, statementsAfter } from './asmData';
import { editAnimation, readAnimation } from './animations';
import { alignLists, AsmEditor, editStatements } from './asmEdit';
import { ProjectFormatError, type ProjectFiles } from './files';
import { loadProject } from './loadProject';
import { readColors } from './palettes';
import { isRedrawn, PictureSpace, pngPath } from './pictureSpace';
import { SPECIES_ICONS } from './species';
import { addTileset } from './newTileset';
import { classNames, classPalettes, picturePointers, TRAINER_PATHS } from './trainers';

export interface ProjectChanges {
  /** As the files have it. */
  readonly before: Project;
  /** As it should be. New maps come last in their groups. */
  readonly after: Project;
  readonly newMapIds: ReadonlySet<string>;
  /** What the files of new tilesets begin with, by path. */
  readonly newFiles: ReadonlyMap<string, Uint8Array>;
  /** Whole contents of binary files: blocks, and tilesets' metatiles. */
  readonly binaries: ReadonlyMap<string, Uint8Array>;
  /** Collision constants, four for each block, by path. */
  readonly collisions: ReadonlyMap<string, readonly string[]>;
  /** Palettes by tile number, by path. */
  readonly paletteMaps: ReadonlyMap<string, readonly number[]>;
  /** Every color of palette files, by path. */
  readonly palettes: ReadonlyMap<string, readonly Color[]>;
  /** Pokémon's animations, by path. */
  readonly animations: ReadonlyMap<string, readonly AnimationCommand[]>;
}

export interface FileChange {
  readonly path: string;
  /** Absent if the file is new. */
  readonly before: Uint8Array | undefined;
  readonly after: Uint8Array;
}

const PATHS = {
  attributes: 'data/maps/attributes.asm',
  blocks: 'data/maps/blocks.asm',
  mapConstants: 'constants/map_constants.asm',
  maps: 'data/maps/maps.asm',
  outdoorSprites: 'data/maps/outdoor_sprites.asm',
  scripts: 'data/maps/scripts.asm',
  spriteConstants: 'constants/sprite_constants.asm',
  spriteFiles: 'gfx/sprites.asm',
  sprites: 'data/sprites/sprites.asm',
  tilesetConstants: 'constants/tileset_constants.asm',
} as const;

const scriptPath = ({ name }: GameMap) => `maps/${name}.asm`;
const allMaps = ({ mapGroups }: Project) => mapGroups.flatMap(({ maps }) => maps);
const isSame = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const sameBytes = (a: Uint8Array, b: Uint8Array) =>
  a.length === b.length && a.every((byte, index) => byte === b[index]);

const coordinates = ({ position }: { position: Warp['position'] }) =>
  [String(position.x), String(position.y)] as const;
/** Lines up short coordinates, as most of pokecrystal's source does. */
const line = (macro: string, [x = '', y = '', ...rest]: readonly string[]) =>
  `\t${macro} ${[x.padStart(2), y.padStart(2), ...rest].join(', ')}`;

const warpArguments = (warp: Warp) => [
  ...coordinates(warp),
  warp.destination,
  String(warp.destinationWarp),
];
const triggerArguments = (trigger: Trigger) => [
  ...coordinates(trigger),
  trigger.scene,
  trigger.script,
];
const signArguments = (sign: Sign) => [...coordinates(sign), sign.type, sign.script];
const characterArguments = (character: Character) => [
  ...coordinates(character),
  character.sprite,
  character.movement,
  character.radiusX,
  character.radiusY,
  character.hourStart,
  character.hourEnd,
  character.palette,
  character.type,
  character.sightRange,
  character.script,
  character.flag,
];

const TIME_PALETTES = {
  morning: 'PALETTE_MORN',
  day: 'PALETTE_DAY',
  night: 'PALETTE_NITE',
  dark: 'PALETTE_DARK',
} as const;

/** Gives each unnamed character of a list a constant that none of the others has. */
function nameCharacters(
  map: GameMap,
  characters: readonly Character[],
  taken: ReadonlySet<string>,
): string[] {
  const used = new Set(taken);
  let number = 0;
  return characters.map(({ name }) => {
    if (name !== undefined) return name;
    let unused: string;
    do unused = `${map.name.toUpperCase()}_CHARACTER${++number}`;
    while (used.has(unused));
    used.add(unused);
    return unused;
  });
}

/** Every file being edited, read once. */
class Workspace {
  readonly #files: ProjectFiles;
  readonly #editors = new Map<string, Promise<AsmEditor>>();

  constructor(files: ProjectFiles) {
    this.#files = files;
  }

  edit(path: string): Promise<AsmEditor> {
    const known = this.#editors.get(path);
    if (known) return known;
    const opening = this.#open(path);
    this.#editors.set(path, opening);
    return opening;
  }

  async #open(path: string): Promise<AsmEditor> {
    const bytes = await this.#files.read(path);
    if (!bytes) throw new ProjectFormatError(`${path} is missing.`);
    return new AsmEditor(AsmDocument.fromBytes(bytes));
  }

  async results(): Promise<Map<string, Uint8Array>> {
    const results = new Map<string, Uint8Array>();
    for (const [path, editor] of this.#editors)
      results.set(path, (await editor).toBytes());
    return results;
  }
}

/** Edits one of the lists of events at the end of a map's script file. */
function editList<T>(
  editor: AsmEditor,
  start: string,
  macro: string,
  before: readonly T[],
  after: readonly T[],
  toArguments: (item: T) => readonly string[],
): void {
  if (isSame(before, after)) return;
  const { statements } = editor.document;
  const anchor = statements.find(({ name }) => name === start);
  if (!anchor) throw new Error(`No ${start}`);
  editStatements(editor, {
    anchor,
    statements: statements.filter(({ name }) => name === macro),
    before,
    after,
    steps: alignLists(before, after),
    toArguments,
    toLine: (item) => line(macro, toArguments(item)),
  });
}

function editCharacters(
  editor: AsmEditor,
  map: GameMap,
  before: readonly Character[],
  after: readonly Character[],
): void {
  if (isSame(before, after)) return;
  editList(
    editor,
    'def_object_events',
    'object_event',
    before,
    after,
    characterArguments,
  );
  // Scripts know characters by constants, which must stay in the same order.
  const { statements } = editor.document;
  const start = statements.findIndex(({ name }) => name === 'object_const_def');
  const anchor = statements[start];
  if (!anchor) return;
  const rest = statements.slice(start + 1);
  const end = rest.findIndex(({ name }) => name !== 'const');
  const constants = rest.slice(0, end < 0 ? undefined : end);
  // Otherwise they did not match before either.
  if (constants.length !== before.length) return;
  const oldNames = constants.map(({ args }) => args[0]?.text ?? '');
  const newNames = nameCharacters(map, after, new Set(oldNames));
  editStatements(editor, {
    anchor,
    statements: constants,
    before: oldNames,
    after: newNames,
    steps: alignLists(before, after),
    toArguments: (name) => [name],
    toLine: (name) => `\tconst ${name}`,
  });
}

async function editScript(workspace: Workspace, before: GameMap, after: GameMap) {
  const warps = !isSame(before.warps, after.warps);
  const events = !isSame(before.events, after.events);
  if (!warps && !events) return;
  const editor = await workspace.edit(scriptPath(after));
  if (before.warps && after.warps) {
    editList(
      editor,
      'def_warp_events',
      'warp_event',
      before.warps,
      after.warps,
      warpArguments,
    );
  }
  if (!before.events || !after.events) return;
  editList(
    editor,
    'def_coord_events',
    'coord_event',
    before.events.triggers,
    after.events.triggers,
    triggerArguments,
  );
  editList(
    editor,
    'def_bg_events',
    'bg_event',
    before.events.signs,
    after.events.signs,
    signArguments,
  );
  editCharacters(editor, after, before.events.characters, after.events.characters);
}

function connectionArguments(
  { direction, mapId, offset }: Connection,
  maps: ReadonlyMap<string, GameMap>,
): string[] {
  const map = maps.get(mapId);
  if (!map)
    throw new ProjectFormatError(`A connection leads to ${mapId}, which is not a map.`);
  return [direction, map.name, mapId, String(offset)];
}

function editConnections(
  editor: AsmEditor,
  before: GameMap,
  after: GameMap,
  maps: ReadonlyMap<string, GameMap>,
): void {
  if (!before.connections || !after.connections) return;
  if (isSame(before.connections, after.connections)) return;
  const { statements } = editor.document;
  const start = statements.findIndex(
    ({ name, args }) => name === 'map_attributes' && args[1]?.text === after.id,
  );
  const anchor = statements[start];
  if (!anchor) throw new Error(`No map_attributes for ${after.id}`);
  const rest = statements.slice(start + 1);
  const end = rest.findIndex(({ name }) => name !== 'connection');
  const own = rest.slice(0, end < 0 ? undefined : end);
  if (own.some(({ args }) => args.length === 6)) {
    throw new ProjectFormatError(
      `The connections of ${after.name} in ${PATHS.attributes} use an old form with six arguments. Update them to four before changing them here.`,
    );
  }
  const steps = alignLists(before.connections, after.connections);
  editStatements(editor, {
    anchor,
    statements: own,
    before: before.connections,
    after: after.connections,
    steps,
    toArguments: (connection) => connectionArguments(connection, maps),
    toLine: (connection) =>
      `\tconnection ${connectionArguments(connection, maps).join(', ')}`,
  });
}

function findMapConstant(editor: AsmEditor, id: string): AsmStatement {
  const statement = editor.document.statements.find(
    ({ name, args }) => name === 'map_const' && args[0]?.text === id,
  );
  if (!statement) throw new Error(`No map_const for ${id}`);
  return statement;
}

function newScript(map: GameMap): string {
  const { characters = [], signs = [], triggers = [] } = map.events ?? {};
  const names = nameCharacters(map, characters, new Set());
  return [
    '\tobject_const_def',
    ...names.map((name) => `\tconst ${name}`),
    '',
    `${map.name}_MapScripts:`,
    '\tdef_scene_scripts',
    '',
    '\tdef_callbacks',
    '',
    `${map.name}_MapEvents:`,
    '\tdb 0, 0 ; filler',
    '',
    '\tdef_warp_events',
    ...(map.warps ?? []).map((warp) => line('warp_event', warpArguments(warp))),
    '',
    '\tdef_coord_events',
    ...triggers.map((trigger) => line('coord_event', triggerArguments(trigger))),
    '',
    '\tdef_bg_events',
    ...signs.map((sign) => line('bg_event', signArguments(sign))),
    '',
    '\tdef_object_events',
    ...characters.map((character) => line('object_event', characterArguments(character))),
    '',
  ].join('\n');
}

/** Adds a map to every list that has to know about it. */
async function addMap(
  workspace: Workspace,
  files: ProjectFiles,
  groupIndex: number,
  previous: { readonly map: GameMap | undefined; readonly isNew: boolean },
  map: GameMap,
  position: number,
  maps: ReadonlyMap<string, GameMap>,
  results: Map<string, Uint8Array>,
): Promise<void> {
  const [constants, headers, attributes, blocks, scripts] = await Promise.all([
    workspace.edit(PATHS.mapConstants),
    workspace.edit(PATHS.maps),
    workspace.edit(PATHS.attributes),
    workspace.edit(PATHS.blocks),
    workspace.edit(PATHS.scripts),
  ]);
  const path = scriptPath(map);
  const label = `${map.name}_Blocks`;
  const isTaken =
    (await files.read(path)) !== undefined ||
    (await files.read(map.blocksPath)) !== undefined ||
    blocks.document.statements.some(({ labels }) => labels.includes(label));
  if (isTaken) {
    throw new ProjectFormatError(
      `The project already has files for a map called ${map.name}. Remove the new map, and create it with another name.`,
    );
  }

  // The map's number is its place in both lists, so both must end with the same map.
  const groupStarts = constants.document.statements.flatMap(({ name }, index) =>
    name === 'newgroup' ? [index] : [],
  );
  const groupConstants = constants.document.statements
    .slice(groupStarts[groupIndex], groupStarts[groupIndex + 1])
    .filter(({ name }) => name === 'map_const');
  const lastConstant = groupConstants.at(-1);
  const existing = previous.isNew ? undefined : previous.map;
  const lastId = lastConstant?.args[0]?.text;
  const lastMap = [...maps.values()].find(({ id }) => id === lastId);
  const lastHeader = headers.document.statements.find(
    ({ name, args }) => name === 'map' && args[0]?.text === lastMap?.name,
  );
  if (!lastConstant || !lastHeader || (existing && existing.id !== lastId)) {
    throw new ProjectFormatError(
      `${map.name} cannot be added, because its group in ${PATHS.mapConstants} and ${PATHS.maps} is empty or has problems.`,
    );
  }
  const next =
    headers.document.statements[headers.document.statements.indexOf(lastHeader) + 1];
  if (next?.name === 'map' && next.labels.length === 0) {
    throw new ProjectFormatError(
      `${map.name} cannot be added, because the maps of its group are in a different order in ${PATHS.mapConstants} and ${PATHS.maps}.`,
    );
  }

  // Numbers line up with the previous map's, where the name is short enough.
  const { text } = constants.document;
  const widthColumn =
    (lastConstant.args[1]?.end ?? 0) - (text.lastIndexOf('\n', lastConstant.start) + 1);
  const start = `\tmap_const ${map.id},`;
  const width = String(map.width);
  constants.insertAfter(
    lastConstant,
    `${start}${width.padStart(Math.max(width.length + 1, widthColumn - start.length))}, ${String(map.height).padStart(2)} ; ${String(position).padStart(2)}`,
  );

  const palette = map.fixedTime ? TIME_PALETTES[map.fixedTime] : 'PALETTE_AUTO';
  headers.insertAfter(
    lastHeader,
    `\tmap ${[
      map.name,
      map.tilesetId,
      map.environment,
      map.landmark,
      map.music,
      'FALSE',
      palette,
      // The last map's, since there is no choosing it yet.
      lastHeader.args[7]?.text ?? 'FISHGROUP_SHORE',
    ].join(', ')}`,
  );

  // Sections of their own, so that the linker can put them wherever there is room.
  attributes.append([
    '',
    '',
    `SECTION "${map.name} Attributes", ROMX`,
    '',
    `\tmap_attributes ${map.name}, ${map.id}, ${map.borderBlock}`,
    ...(map.connections ?? []).map(
      (connection) => `\tconnection ${connectionArguments(connection, maps).join(', ')}`,
    ),
  ]);
  blocks.append([
    '',
    '',
    `SECTION "${map.name} Blocks", ROMX`,
    '',
    `${label}:`,
    `\tINCBIN "${map.blocksPath}"`,
  ]);
  scripts.append([
    '',
    '',
    `SECTION "${map.name} Scripts", ROMX`,
    '',
    `INCLUDE "${path}"`,
  ]);
  results.set(path, new TextEncoder().encode(newScript(map)));
}

const SPRITE_TYPES = {
  walking: 'WALKING_SPRITE',
  standing: 'STANDING_SPRITE',
  still: 'STILL_SPRITE',
} as const;

/** Adds a character's look to every list that has to know about it. */
async function addSprite(
  workspace: Workspace,
  files: ProjectFiles,
  { id, graphics, imagePath, tiles, kind, palette }: CharacterSprite,
  number: number,
): Promise<void> {
  const [constants, entries, graphicsFile] = await Promise.all([
    workspace.edit(PATHS.spriteConstants),
    workspace.edit(PATHS.sprites),
    workspace.edit(PATHS.spriteFiles),
  ]);
  const numbers = readConstants(constants.document, 'SPRITE_');
  const isTaken =
    imagePath === undefined ||
    (await files.read(imagePath)) !== undefined ||
    numbers.has(id) ||
    graphicsFile.document.statements.some(({ labels }) => labels.includes(graphics));
  if (isTaken) {
    throw new ProjectFormatError(
      `The project already has files or names for ${id}. Remove the new character, and create it with another name.`,
    );
  }
  const own = [...numbers].filter(([, value]) => value < FIRST_POKEMON_SPRITE);
  const [lastName] = own.at(-1) ?? [];
  const last = constants.document.statements.find(
    ({ name, args }) => name === 'const' && args[0]?.text === lastName,
  );
  const list = statementsAfter(entries.document, 'OverworldSprites').filter(
    ({ name }) => name === 'overworld_sprite',
  );
  const lastEntry = list.at(-1);
  // A sprite's number is its place in both lists. The first constant is for no sprite.
  if (!last || !lastEntry || own.length !== list.length + 1) {
    throw new ProjectFormatError(
      `${id} cannot be added, because the sprites in ${PATHS.spriteConstants} and ${PATHS.sprites} do not match.`,
    );
  }
  if (number >= FIRST_POKEMON_SPRITE) {
    throw new ProjectFormatError(
      `${id} cannot be added, because the game has no more room.`,
    );
  }
  constants.insertAfter(last, `\tconst ${id} ; ${number.toString(16).padStart(2, '0')}`);
  entries.insertAfter(
    lastEntry,
    `\toverworld_sprite ${graphics}, ${tiles}, ${SPRITE_TYPES[kind]}, ${palette}`,
  );
  // A section of its own, since the others' banks are full.
  graphicsFile.append([
    '',
    '',
    `SECTION "${graphics}", ROMX`,
    '',
    `${graphics}:: INCBIN "${imagePath.replace(/\.png$/, '.2bpp')}"`,
  ]);
}

async function editSprites(
  workspace: Workspace,
  files: ProjectFiles,
  before: Project,
  after: Project,
): Promise<void> {
  const old = new Map(before.sprites.map((sprite) => [sprite.id, sprite]));
  for (const sprite of after.sprites) {
    const known = old.get(sprite.id);
    if (!known) {
      await addSprite(workspace, files, sprite, sprite.number);
    } else if (known.palette !== sprite.palette) {
      const editor = await workspace.edit(PATHS.sprites);
      const entry = statementsAfter(editor.document, 'OverworldSprites').filter(
        ({ name }) => name === 'overworld_sprite',
      )[sprite.number - 1];
      if (!entry) throw new Error(`No entry for ${sprite.id}`);
      editor.replaceArgument(entry, 3, sprite.palette);
    }
  }

  const done = new Set<string>();
  for (const [index, { outdoorSprites, outdoorLabel }] of after.mapGroups.entries()) {
    const list = before.mapGroups[index]?.outdoorSprites;
    if (!outdoorSprites || !list || outdoorLabel === undefined) continue;
    if (isSame(list, outdoorSprites) || done.has(outdoorLabel)) continue;
    done.add(outdoorLabel);
    const editor = await workspace.edit(PATHS.outdoorSprites);
    const statements = statementsAfter(editor.document, outdoorLabel).filter(
      ({ name }) => name === 'db',
    );
    const last = statements.at(-1);
    outdoorSprites.forEach((sprite, place) => {
      const statement = statements[place];
      if (statement) editor.replaceArgument(statement, 0, sprite);
      else if (last) editor.insertAfter(last, `\tdb ${sprite}`);
    });
  }
}

/** Adds a picture of trainers to the project's list. */
async function addPicture(
  workspace: Workspace,
  files: ProjectFiles,
  label: string,
  imagePath: string,
  space: PictureSpace,
  image: Uint8Array | undefined,
): Promise<void> {
  const editor = await workspace.edit(TRAINER_PATHS.pictures);
  const { statements } = editor.document;
  const isTaken =
    (await files.read(imagePath)) !== undefined ||
    statements.some(({ labels }) => labels.includes(label));
  if (isTaken) {
    throw new ProjectFormatError(
      `The project already has ${imagePath} or ${label}. Undo adding that picture, and add it again.`,
    );
  }
  // Pictures have to be in these sections: see FixPicBank, in engine/gfx/load_pics.asm.
  const sections = statements.filter(
    ({ name, args }) => name === 'SECTION' && /^"Pics\b/.test(args[0]?.text ?? ''),
  );
  const section =
    (image && (await space.take(imagePath, image))) ??
    sections.find(({ args }) => args[0]?.text === '"Pics 20"') ??
    sections.at(-1);
  if (!section) {
    throw new ProjectFormatError(
      `${imagePath} cannot be added, because ${TRAINER_PATHS.pictures} has no section for pictures.`,
    );
  }
  editor.insertAfter(
    section,
    `\n${label}: INCBIN "${imagePath.replace(/\.png$/, '.2bpp.lz')}"`,
  );
}

async function measureSpace(
  workspace: Workspace,
  files: ProjectFiles,
  binaries: ProjectChanges['binaries'],
): Promise<PictureSpace> {
  const { document } = await workspace.edit(TRAINER_PATHS.pictures);
  return new PictureSpace(
    document,
    async (path) => binaries.get(path) ?? (await files.read(path)),
  );
}

/**
 * Moves pictures that were redrawn to where there is room. They are compressed, so the
 * smallest change can make them too big for the place they are in.
 */
async function movePictures(
  workspace: Workspace,
  files: ProjectFiles,
  binaries: ProjectChanges['binaries'],
  space: PictureSpace,
  orphans: ReadonlySet<string>,
): Promise<void> {
  const editor = await workspace.edit(TRAINER_PATHS.pictures);
  const { document } = editor;
  interface Redrawn {
    readonly statement: AsmStatement;
    readonly current: AsmStatement;
    readonly line: string;
    readonly path: string;
    readonly before: Uint8Array;
    readonly after: Uint8Array;
  }
  const redrawn: Redrawn[] = [];
  let current: AsmStatement | undefined;
  for (const statement of document.statements) {
    if (statement.name === 'SECTION') current = statement;
    const built = includedPath(statement);
    const path = built === undefined ? undefined : pngPath(built);
    const after = path === undefined ? undefined : binaries.get(path);
    if (path === undefined || !current || !after) continue;
    if (orphans.has(path) || space.has(statement)) continue;
    const before = await files.read(path);
    if (!before || !(await isRedrawn(before, after))) continue;
    // Only a line that has all there is to it, which is how all of them are.
    const start = document.text.lastIndexOf('\n', statement.start - 1) + 1;
    const line = document.text.slice(start, statement.end).trimEnd();
    const [label] = statement.labels;
    if (statement.labels.length !== 1 || !line.startsWith(`${label}:`)) continue;
    redrawn.push({ statement, current, line, path, before, after });
  }

  const move = async (picture: Redrawn, section: AsmStatement) => {
    editor.removeLine(picture.statement);
    editor.insertAfter(section, `\n${picture.line}`);
    await space.leave(picture.current, picture.path, picture.before);
  };
  const others: Redrawn[] = [];
  for (const picture of redrawn) {
    const section = await space.take(picture.path, picture.after);
    if (section) await move(picture, section);
    else others.push(picture);
  }
  for (const picture of others) {
    if (space.wasLeft(picture.current)) continue;
    const section = await space.takeVacated(picture.path, picture.after);
    if (section) await move(picture, section);
  }
}

async function editTrainers(
  workspace: Workspace,
  files: ProjectFiles,
  { before, after, binaries }: ProjectChanges,
): Promise<void> {
  const space = await measureSpace(workspace, files, binaries);
  const orphans = new Set<string>();
  /** The files with new colors, by number of class. */
  const colors = new Map<number, string>();
  const old = new Map(before.trainers.map((trainer) => [trainer.id, trainer]));
  const pictures = new Set(before.trainers.map(({ picture }) => picture));
  for (const { id, number, name, picture, imagePath } of after.trainers) {
    const known = old.get(id);
    if (!known) continue;
    if (name !== undefined && known.name !== name) {
      const editor = await workspace.edit(TRAINER_PATHS.names);
      const statement = classNames(editor.document)[number - 1];
      if (!statement) throw new Error(`No name for ${id}`);
      editor.replaceArgument(statement, 0, `"${name}"`);
    }
    if (known.picture === picture || imagePath === undefined) continue;
    if (!pictures.has(picture)) {
      pictures.add(picture);
      await addPicture(
        workspace,
        files,
        picture,
        imagePath,
        space,
        binaries.get(imagePath),
      );
    }
    const pointers = await workspace.edit(TRAINER_PATHS.pointers);
    const pointer = picturePointers(pointers.document)[number - 1];
    if (!pointer) throw new Error(`No picture for ${id}`);
    pointers.replaceArgument(pointer, 0, picture);
    // Colors are not part of the picture.
    const palettes = await workspace.edit(TRAINER_PATHS.palettes);
    const list = classPalettes(palettes.document);
    const palette = list[number];
    if (!palette || list.length !== before.trainers.length + 1) {
      throw new ProjectFormatError(
        `The picture of ${id} cannot be changed, because ${TRAINER_PATHS.palettes} does not match the classes of trainers.`,
      );
    }
    const file = imagePath.replace(/\.png$/, '.gbcpal');
    palettes.replaceArgument(palette, 0, `"${file}"`);
    colors.set(number, `"${file}"`);
  }
  if (colors.size > 0) {
    // The build makes a trainer's picture only if its colors are used too, so one that no
    // class has any more would break it. Its PNG stays.
    const list = classPalettes((await workspace.edit(TRAINER_PATHS.palettes)).document);
    const usedColors = new Set(
      list.map(({ args }, index) => colors.get(index) ?? args[0]?.text),
    );
    const usedPictures = new Set(after.trainers.map(({ picture }) => picture));
    const editor = await workspace.edit(TRAINER_PATHS.pictures);
    for (const { picture, imagePath } of new Map(
      before.trainers.map((trainer) => [trainer.picture, trainer]),
    ).values()) {
      if (usedPictures.has(picture) || imagePath === undefined) continue;
      if (usedColors.has(`"${imagePath.replace(/\.png$/, '.gbcpal')}"`)) continue;
      const statement = editor.document.statements.find(({ labels }) =>
        labels.includes(picture),
      );
      if (statement) {
        editor.removeLine(statement);
        orphans.add(imagePath);
      }
    }
  }
  await movePictures(workspace, files, binaries, space, orphans);
}

async function editSpecies(
  workspace: Workspace,
  before: Project,
  after: Project,
): Promise<void> {
  const old = new Map(before.species.map(({ id, icon }) => [id, icon]));
  for (const { id, number, icon } of after.species) {
    if (old.get(id) === icon) continue;
    const editor = await workspace.edit(SPECIES_ICONS);
    const statement = statementsAfter(editor.document, 'MonMenuIcons').filter(
      ({ name }) => name === 'db',
    )[number - 1];
    if (!statement) throw new Error(`No icon for ${id}`);
    editor.replaceArgument(statement, 0, icon);
  }
}

function editCollision(editor: AsmEditor, names: readonly string[], path: string): void {
  const { statements } = editor.document;
  const short = names.map((name) => name.replace(/^COLL_/, ''));
  statements.forEach((statement, block) => {
    for (let step = 0; step < 4; step++) {
      const name = short[block * 4 + step];
      if (name !== undefined) editor.replaceArgument(statement, step, name);
    }
  });
  const last = statements.at(-1);
  if (!last) throw new ProjectFormatError(`${path} is empty.`);
  for (let block = statements.length; block * 4 < short.length; block++) {
    const steps = short.slice(block * 4, block * 4 + 4).join(', ');
    editor.insertAfter(
      last,
      `\ttilecoll ${steps} ; ${block.toString(16).padStart(2, '0')}`,
    );
  }
}

/** Where each tile's palette is written, or `undefined` if it is not simply written. */
function paletteArguments({ statements }: AsmDocument) {
  type Place = { readonly statement: AsmStatement; readonly index: number };
  const places: (Place | undefined)[] = [];
  const loops: { start: number; count: number }[] = [];
  for (const statement of statements) {
    const { name, args } = statement;
    if (name === 'tilepal') {
      args.slice(1).forEach((_, at) => {
        places.push(loops.length > 0 ? undefined : { statement, index: at + 1 });
      });
    } else if (name === 'db') {
      for (let i = 0; i < args.length * 2; i++) places.push(undefined);
    } else if (/^REPT$/i.test(name)) {
      loops.push({ start: places.length, count: parseNumber(args[0]?.text ?? '') ?? 1 });
    } else if (/^ENDR$/i.test(name)) {
      const loop = loops.pop();
      if (!loop) continue;
      const body = places.splice(loop.start);
      for (let i = 0; i < Math.min(loop.count, 256); i++) places.push(...body);
    }
  }
  return places;
}

async function editPaletteMap(
  workspace: Workspace,
  path: string,
  palettes: readonly number[],
): Promise<void> {
  const editor = await workspace.edit(path);
  const constants = readConstants(
    (await workspace.edit(PATHS.tilesetConstants)).document,
    'PAL_BG_',
  );
  const names = new Map(Array.from(constants, ([name, number]) => [number, name]));
  paletteArguments(editor.document).forEach((place, tile) => {
    const palette = palettes[tile];
    const name = palette === undefined ? undefined : names.get(palette & 7);
    if (!place || name === undefined) return;
    const current = place.statement.args[place.index]?.text;
    // Others may be written differently, so touch only what changes.
    if (constants.get(`PAL_BG_${current}`) === (palette ?? 0) % 8) return;
    editor.replaceArgument(place.statement, place.index, name.replace('PAL_BG_', ''));
  });
}

function editColors(editor: AsmEditor, colors: readonly Color[]): void {
  const { document } = editor;
  const before = readColors(document);
  let index = 0;
  for (const statement of document.statements) {
    if (statement.name !== 'RGB') continue;
    for (let at = 0; at + 3 <= statement.args.length; at += 3, index++) {
      const color = colors[index];
      if (!color || isSame(color, before[index])) continue;
      color.forEach((channel, part) => {
        // Most are written with two digits.
        const text = String(channel >> 3).padStart(2, '0');
        const old = statement.args[at + part]?.text ?? '';
        if (Number(old) !== channel >> 3)
          editor.replaceArgument(statement, at + part, text);
      });
    }
  }
}

/** What must survive being saved and read again. */
const essence = (project: Project) => ({
  sprites: project.sprites.map(({ number, ...sprite }) => [
    number,
    ...Object.entries(sprite).toSorted(([a], [b]) => a.localeCompare(b)),
  ]),
  species: project.species,
  tilesets: project.tilesets.map((tileset) => [
    tileset.id,
    tileset.name,
    tileset.imagePath,
    tileset.metatilesPath,
    tileset.collisionPath,
    tileset.paletteMapPath,
  ]),
  trainers: project.trainers.map(({ id, name, picture, imagePath }) => [
    id,
    name,
    picture,
    imagePath,
  ]),
  groups: project.mapGroups.map(({ id, outdoorSprites, maps }) => ({
    id,
    outdoorSprites,
    maps: maps.map((map) => ({
      id: map.id,
      name: map.name,
      size: [map.width, map.height],
      header: [map.tilesetId, map.environment, map.landmark, map.music, map.fixedTime],
      blocks: [map.borderBlock, map.blocksPath],
      warps: map.warps?.map(warpArguments),
      connections: map.connections?.map(({ direction, mapId, offset }) => [
        direction,
        mapId,
        offset,
      ]),
      characters: map.events?.characters.map(characterArguments),
      signs: map.events?.signs.map(signArguments),
      triggers: map.events?.triggers.map(triggerArguments),
    })),
  })),
});

/**
 * Finds what to write to the project's files. Nothing is written here. The result is read
 * back first, so that anything that would not be understood again is caught.
 *
 * @throws ProjectFormatError if the changes cannot be written. The message is for the user.
 */
export async function planExport(
  files: ProjectFiles,
  changes: ProjectChanges,
): Promise<FileChange[]> {
  const {
    before,
    after,
    newMapIds,
    newFiles,
    binaries,
    collisions,
    paletteMaps,
    palettes,
    animations,
  } = changes;
  const workspace = new Workspace({
    read: async (path) => newFiles.get(path) ?? files.read(path),
  });
  for (const path of newFiles.keys()) {
    if (await files.read(path)) {
      throw new ProjectFormatError(
        `The project already has ${path}. Remove the new ${path.startsWith('library/') ? 'picture' : 'tileset'}, and create it with another name.`,
      );
    }
  }
  const results = new Map<string, Uint8Array>([...newFiles, ...binaries]);
  const maps = new Map(allMaps(after).map((map) => [map.id, map]));

  const added: {
    map: GameMap;
    group: number;
    position: number;
    previous: GameMap | undefined;
  }[] = [];
  const oldMaps = new Map(allMaps(before).map((map) => [map.id, map]));
  for (const [group, { maps: list }] of after.mapGroups.entries()) {
    for (const [index, map] of list.entries()) {
      const old = oldMaps.get(map.id);
      if (old) {
        if (old.width !== map.width || old.height !== map.height) {
          const editor = await workspace.edit(PATHS.mapConstants);
          const statement = findMapConstant(editor, map.id);
          if (old.width !== map.width)
            editor.replaceArgument(statement, 1, String(map.width));
          if (old.height !== map.height) {
            editor.replaceArgument(statement, 2, String(map.height));
          }
        }
        if (old.tilesetId !== map.tilesetId) {
          const editor = await workspace.edit(PATHS.maps);
          const header = editor.document.statements.find(
            ({ name, args }) => name === 'map' && args[0]?.text === map.name,
          );
          if (!header) throw new Error(`No header for ${map.id}`);
          editor.replaceArgument(header, 1, map.tilesetId);
        }
        await editScript(workspace, old, map);
        if (!isSame(old.connections, map.connections)) {
          editConnections(await workspace.edit(PATHS.attributes), old, map, maps);
        }
      } else if (newMapIds.has(map.id)) {
        added.push({ map, group, position: index + 1, previous: list[index - 1] });
      }
    }
  }
  for (const { map, group, position, previous } of added) {
    await addMap(
      workspace,
      files,
      group,
      { map: previous, isNew: previous !== undefined && newMapIds.has(previous.id) },
      map,
      position,
      maps,
      results,
    );
  }
  let addedTilesets = 0;
  for (const tileset of after.tilesets) {
    if (before.tilesets.some(({ id }) => id === tileset.id)) continue;
    const base = before.tilesets.find(({ id }) => id === tileset.basedOn);
    if (!base) throw new Error(`${tileset.id} is a copy of nothing`);
    await addTileset(
      (path) => workspace.edit(path),
      files,
      tileset,
      base,
      addedTilesets++,
    );
  }
  await editSprites(workspace, files, before, after);
  const changesPictures =
    !isSame(before.trainers, after.trainers) ||
    [...binaries.keys()].some((path) => /^gfx\/(pokemon|trainers)\//.test(path));
  if (changesPictures) await editTrainers(workspace, files, changes);
  await editSpecies(workspace, before, after);
  for (const [path, names] of collisions) {
    editCollision(await workspace.edit(path), names, path);
  }
  for (const [path, palettes] of paletteMaps) {
    await editPaletteMap(workspace, path, palettes);
  }
  for (const [path, commands] of animations) {
    editAnimation(await workspace.edit(path), commands);
  }
  for (const [path, colors] of palettes) {
    editColors(await workspace.edit(path), colors);
  }
  for (const [path, bytes] of await workspace.results()) results.set(path, bytes);

  const planned: FileChange[] = [];
  for (const [path, bytes] of results) {
    const current = await files.read(path);
    if (!current || !sameBytes(current, bytes)) {
      planned.push({ path, before: current, after: bytes });
    }
  }
  await verify(files, planned, changes);
  return planned.toSorted((a, b) => a.path.localeCompare(b.path));
}

async function verify(
  files: ProjectFiles,
  planned: readonly FileChange[],
  { after, collisions, palettes, animations }: ProjectChanges,
): Promise<void> {
  const contents = new Map(planned.map((change) => [change.path, change.after]));
  const saved = await loadProject(after.name, {
    read: (path) => {
      const content = contents.get(path);
      return content ? Promise.resolve(content) : files.read(path);
    },
  });
  const isComplete = isSame(essence(saved), essence(after));
  const collisionIsRight = Array.from(collisions).every(([path, names]) => {
    const content = contents.get(path);
    if (!content) return true; // It did not change.
    const read = AsmDocument.fromBytes(content)
      .statements.filter(({ name }) => name === 'tilecoll')
      .flatMap(({ args }) => args.map(({ text }) => `COLL_${text}`));
    return isSame(read, names);
  });
  const colorsAreRight = Array.from(palettes).every(([path, colors]) => {
    const content = contents.get(path);
    return !content || isSame(readColors(AsmDocument.fromBytes(content)), colors);
  });
  const animationsAreRight = Array.from(animations).every(([path, commands]) => {
    const content = contents.get(path);
    return !content || isSame(readAnimation(AsmDocument.fromBytes(content)), commands);
  });
  if (!isComplete || !collisionIsRight || !colorsAreRight || !animationsAreRight) {
    throw new ProjectFormatError(
      'The changes would not be read back as they are now, which is a defect in the editor. Nothing was saved. Please report it.',
    );
  }
}
