import type { Project, Tileset } from '@crystal-map-studio/core';

import type { AsmStatement } from './asm';
import { readConstants } from './asmData';
import type { AsmEditor } from './asmEdit';
import { ProjectFormatError, type ProjectFiles } from './files';
import { constantFromName } from './mapRules';

const PATHS = {
  animations: 'data/tileset_anims.asm',
  constants: 'constants/tileset_constants.asm',
  files: 'gfx/tilesets.asm',
  list: 'data/tilesets.asm',
  paletteMaps: 'gfx/tileset_palette_maps.asm',
} as const;

/**
 * Where the game treats some tilesets in ways of their own: colors, roofs, and which maps
 * are Pokémon Centers. A copy is to be treated the same.
 */
const SPECIAL_CASES = [
  'engine/tilesets/tileset_palettes.asm',
  'home/map.asm',
  'engine/overworld/warp_connection.asm',
];

export interface NewTileset {
  readonly tileset: Tileset & { readonly basedOn: string };
  /** What its files begin with, by path. */
  readonly files: ReadonlyMap<string, Uint8Array>;
}

/** Why a new tileset cannot have this name, for the user, or `undefined` if it can. */
export function tilesetNameProblem(
  name: string,
  { tilesets }: Pick<Project, 'tilesets'>,
): string | undefined {
  if (!/^[A-Z][A-Za-z\d]*$/.test(name)) {
    return 'The name must start with a capital letter and contain only letters and digits, such as PineForest.';
  }
  const id = `TILESET_${constantFromName(name)}`;
  const clash = tilesets.find(
    (one) => one.id === id || one.name.toLowerCase() === `tileset${name}`.toLowerCase(),
  );
  return clash && `The project already has ${clash.id}.`;
}

/**
 * Makes a tileset that begins as a copy of another.
 *
 * @throws ProjectFormatError if it cannot be. The message is for the user.
 */
export async function copyTileset(
  files: ProjectFiles,
  base: Tileset,
  name: string,
): Promise<NewTileset> {
  const constant = constantFromName(name);
  const file = constant.toLowerCase();
  if (base.paletteMapPath === undefined || base.basedOn !== undefined) {
    throw new ProjectFormatError(
      `${base.name} cannot be copied. Save it first, or choose another.`,
    );
  }
  const paths = {
    imagePath: `gfx/tilesets/${file}.png`,
    metatilesPath: `data/tilesets/${file}_metatiles.bin`,
    collisionPath: `data/tilesets/${file}_collision.asm`,
    paletteMapPath: `gfx/tilesets/${file}_palette_map.asm`,
  };
  const contents = new Map<string, Uint8Array>();
  for (const key of Object.keys(paths) as (keyof typeof paths)[]) {
    const bytes = await files.read(base[key] ?? '');
    if (!bytes) throw new ProjectFormatError(`${base[key]} is missing.`);
    if (await files.read(paths[key])) {
      throw new ProjectFormatError(
        `The project already has ${paths[key]}. Choose another name.`,
      );
    }
    contents.set(paths[key], bytes);
  }
  return {
    files: contents,
    tileset: {
      ...base,
      ...paths,
      id: `TILESET_${constant}`,
      name: `Tileset${name}`,
      basedOn: base.id,
    },
  };
}

/** Adds a tileset to every list that has to know about it. */
export async function addTileset(
  edit: (path: string) => Promise<AsmEditor>,
  files: ProjectFiles,
  tileset: Tileset,
  base: Tileset,
  /** How many were added before it. */
  added: number,
): Promise<void> {
  const { id, name } = tileset;
  const [constants, list, fileList, paletteMaps, animations] = await Promise.all([
    edit(PATHS.constants),
    edit(PATHS.list),
    edit(PATHS.files),
    edit(PATHS.paletteMaps),
    edit(PATHS.animations),
  ]);
  const numbers = [...readConstants(constants.document, 'TILESET_')];
  const [lastId, lastNumber = 0] = numbers.at(-1) ?? [];
  const lastConstant = constants.document.statements.find(
    (one) => one.name === 'const' && one.args[0]?.text === lastId,
  );
  const entries = list.document.statements.filter((one) => one.name === 'tileset');
  const lastEntry = entries.at(-1);
  const has = (editor: AsmEditor, label: string) =>
    editor.document.statements.find(({ labels }) => labels.includes(label));
  const animation = has(animations, `${base.name}Anim`);
  // A tileset's number is its place in both lists. The first is for none.
  if (!lastConstant || !lastEntry || entries.length !== lastNumber + 1) {
    throw new ProjectFormatError(
      `${id} cannot be added, because the tilesets in ${PATHS.constants} and ${PATHS.list} do not match.`,
    );
  }
  if (!animation) {
    throw new ProjectFormatError(
      `${id} cannot be added, because ${base.name}Anim is not in ${PATHS.animations}.`,
    );
  }
  if (has(fileList, `${name}GFX`) || numbers.some(([known]) => known === id)) {
    throw new ProjectFormatError(`The project already has ${id}.`);
  }
  const number = lastNumber + 1 + added;
  constants.insertAfter(
    lastConstant,
    `\tconst ${id} ; ${number.toString(16).padStart(2, '0')}`,
  );
  list.insertAfter(lastEntry, `\ttileset ${name}`);
  fileList.append([
    '',
    '',
    `SECTION "${name} Graphics", ROMX`,
    '',
    `${name}GFX::`,
    `INCBIN "${tileset.imagePath.replace(/\.png$/, '.2bpp.lz')}"`,
    '',
    '',
    `SECTION "${name} Blocks", ROMX`,
    '',
    `${name}Meta::`,
    `INCBIN "${tileset.metatilesPath}"`,
    '',
    `${name}Coll::`,
    `INCLUDE "${tileset.collisionPath}"`,
  ]);
  // No section, since this is included in the middle of one.
  paletteMaps.append(['', `${name}PalMap:`, `INCLUDE "${tileset.paletteMapPath}"`]);
  animations.insertBefore(animation, `${name}Anim:`);

  for (const path of SPECIAL_CASES) {
    if (!(await files.read(path))) continue;
    const { statements } = (await edit(path)).document;
    for (const [index, statement] of statements.entries()) {
      const next: AsmStatement | undefined = statements[index + 1];
      const isCase =
        statement.name === 'cp' &&
        statement.args[0]?.text === base.id &&
        next !== undefined &&
        /^j[rp]$/.test(next.name) &&
        next.args[0]?.text === 'z';
      if (!isCase) continue;
      (await edit(path)).insertAfter(
        next,
        `\tcp ${id}\n\t${next.name} z, ${next.args[1]?.text ?? ''}`,
      );
    }
  }
}
