import type { TrainerClass } from '@crystal-map-studio/core';
import { NAME_CODES } from '@crystal-map-studio/core';

import { AsmDocument, parseNumber, type AsmStatement } from './asm';
import { findIncludedFiles, statementsAfter } from './asmData';
import type { ProjectFiles } from './files';
import { readTable } from './sprites';

export const TRAINER_PATHS = {
  charmap: 'constants/charmap.asm',
  constants: 'constants/trainer_constants.asm',
  names: 'data/trainers/class_names.asm',
  palettes: 'data/trainers/palettes.asm',
  parties: 'data/trainers/parties.asm',
  partyPointers: 'data/trainers/party_pointers.asm',
  pictures: 'gfx/pics.asm',
  pointers: 'data/trainers/pic_pointers.asm',
} as const;

const unquoted = (text: string | undefined) => /^"([^"]*)"$/.exec(text ?? '')?.[1];

/** A statement for each class, in order. */
export const classNames = (document: AsmDocument): AsmStatement[] =>
  statementsAfter(document, 'TrainerClassNames').filter(({ name }) => name === 'li');

export const picturePointers = (document: AsmDocument): AsmStatement[] =>
  statementsAfter(document, 'TrainerPicPointers').filter(
    ({ name }) => name === 'dba_pic',
  );

/** A statement for each class, after that of no class. Some have labels of their own. */
export function classPalettes({ statements }: AsmDocument): AsmStatement[] {
  const start = statements.findIndex(({ labels }) => labels.includes('TrainerPalettes'));
  if (start < 0) return [];
  return statements.slice(start).filter(({ name }) => /^INCBIN$/i.test(name));
}

/** Reads the classes of trainers, as far as they can be read. */
export async function loadTrainers(files: ProjectFiles): Promise<TrainerClass[]> {
  const read = async (path: string) => {
    const bytes = await files.read(path);
    try {
      if (bytes) return AsmDocument.fromBytes(bytes);
    } catch {
      // Not text.
    }
    return AsmDocument.fromBytes(new Uint8Array());
  };
  const [constants, names, palettes, parties, partyPointers, pictures, pointers] =
    await Promise.all([
      read(TRAINER_PATHS.constants),
      read(TRAINER_PATHS.names),
      read(TRAINER_PATHS.palettes),
      read(TRAINER_PATHS.parties),
      read(TRAINER_PATHS.partyPointers),
      read(TRAINER_PATHS.pictures),
      read(TRAINER_PATHS.pointers),
    ]);
  const [, ...ids] = constants.statements
    .filter(({ name }) => name === 'trainerclass')
    .map(({ args }) => args[0]?.text ?? '');
  const nameList = classNames(names);
  const pictureList = picturePointers(pointers);
  const paletteList = classPalettes(palettes);
  const groups = readTable(partyPointers, 'TrainerGroups', 'dw');
  const paths = findIncludedFiles(pictures);
  return ids.flatMap((id, index) => {
    const picture = pictureList[index]?.args[0]?.text;
    if (picture === undefined) return [];
    const trainers = statementsAfter(parties, groups[index] ?? '').flatMap(
      ({ name, args }) => {
        const trainer = name === 'db' ? unquoted(args[0]?.text) : undefined;
        return trainer?.endsWith('@') ? [trainer.slice(0, -1)] : [];
      },
    );
    return [
      {
        id,
        number: index + 1,
        name: unquoted(nameList[index]?.args[0]?.text),
        picture,
        imagePath: paths.get(picture)?.replace(/\.2bpp(\.lz)?$/, '.png'),
        paletteLabel: paletteList[index + 1]?.labels[0],
        trainers: [...new Set(trainers)],
      },
    ];
  });
}

/** Where the characters of the font begin. */
const FIRST_LETTER = 0x7f;

/** Reads what names can contain. Empty if that is not known. */
export async function loadGlyphs(files: ProjectFiles): Promise<string[]> {
  const bytes = await files.read(TRAINER_PATHS.charmap);
  if (!bytes) return [];
  const { statements } = AsmDocument.fromBytes(bytes);
  // What follows is for other alphabets.
  const end = statements.findIndex(({ name }) => /^NEWCHARMAP$/i.test(name));
  const glyphs = statements
    .slice(0, end < 0 ? undefined : end)
    .filter(({ name }) => /^CHARMAP$/i.test(name))
    .flatMap(({ args }) => {
      const glyph = unquoted(args[0]?.text);
      const value = parseNumber(args[1]?.text ?? '') ?? 0;
      return glyph !== undefined && value >= FIRST_LETTER ? [glyph] : [];
    });
  return glyphs.length > 0 ? [...glyphs, ...NAME_CODES] : [];
}
