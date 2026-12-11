/** A kind of trainer, such as a hiker, with its picture in battle. */
export interface TrainerClass {
  /** E.g. `BUG_CATCHER`. */
  readonly id: string;
  /** Counted from 1. */
  readonly number: number;
  /** As written in the source, e.g. `#MANIAC`. Absent if it is not simply written. */
  readonly name: string | undefined;
  /** The label of its picture, e.g. `BugCatcherPic`. */
  readonly picture: string;
  /** Absent if it could not be found. */
  readonly imagePath: string | undefined;
  /** Whose colors they are too, e.g. `KrisPalette`. */
  readonly paletteLabel: string | undefined;
  /** The names of its trainers. */
  readonly trainers: readonly string[];
}

/** As `list_start` asserts, in `data/trainers/class_names.asm`. */
export const MAX_CLASS_NAME = 12;
/** Letters that fit in a line of a text box. */
export const TEXT_WIDTH = 18;

/** What the game writes in place of some codes. */
const LONG_CODES: Readonly<Record<string, string>> = {
  '#': 'POKé',
  '<POKE>': 'POKé',
  '<PKMN>': 'PKMN',
  '<TRAINER>': 'TRAINER',
  '<ROCKET>': 'ROCKET',
  '<PC>': 'PC',
  '<TM>': 'TM',
};
export const NAME_CODES: readonly string[] = Object.keys(LONG_CODES);
/** These two are drawn in less room than their letters. */
const WIDTHS: Readonly<Record<string, number>> = { '<PKMN>': 2 };

/** Cuts text into what the game stores as one byte, the longest first. */
function splitText(text: string, glyphs: readonly string[]): string[] {
  const known = new Set([...glyphs, ...NAME_CODES]);
  const longest = Math.max(1, ...Array.from(known, ({ length }) => length));
  const parts: string[] = [];
  for (let at = 0; at < text.length;) {
    let length = Math.min(longest, text.length - at);
    while (length > 1 && !known.has(text.slice(at, at + length))) length--;
    parts.push(text.slice(at, at + length));
    at += length;
  }
  return parts;
}

/** Text as the game shows it. */
export const shownText = (text: string): string =>
  splitText(text, [])
    .map((part) => LONG_CODES[part] ?? part)
    .join('');

/** How many letters wide the game shows text. */
export const shownWidth = (text: string, glyphs: readonly string[]): number =>
  splitText(text, glyphs).reduce(
    (sum, part) => sum + (WIDTHS[part] ?? LONG_CODES[part]?.length ?? 1),
    0,
  );

/**
 * Why a class cannot have a name, for the user, or `undefined` if it can.
 *
 * @param glyphs What the game can show. If empty, that is not known.
 */
export function classNameProblem(
  name: string,
  glyphs: readonly string[],
): string | undefined {
  if (name.trim() === '') return 'The name is empty.';
  const parts = splitText(name, glyphs);
  const known = new Set([...glyphs, ...NAME_CODES]);
  const unknown = parts.find(
    (part) => /["\\{}@]/.test(part) || (glyphs.length > 0 && !known.has(part)),
  );
  if (unknown !== undefined) return `The game cannot show ${unknown} in a name.`;
  if (parts.length > MAX_CLASS_NAME) {
    return `The name can have at most ${MAX_CLASS_NAME} letters, but it has ${parts.length}.`;
  }
  return undefined;
}

/** The trainers whose names, with that of their class, are too wide for a text box. */
export const tooWide = (
  { name, trainers }: TrainerClass,
  glyphs: readonly string[],
): string[] =>
  name === undefined
    ? []
    : trainers.filter((trainer) => shownWidth(`${name} ${trainer}`, glyphs) > TEXT_WIDTH);
