import type {
  Character,
  MapEvents,
  MapScript,
  ScriptLabel,
  Sign,
  Trigger,
} from '@crystal-map-studio/core';

import type { AsmDocument, AsmStatement } from './asm';
import { parseInteger } from './links';

const LISTS = ['def_coord_events', 'def_bg_events', 'def_object_events'];

/** Reads a map's events, or `undefined` if any is not understood. */
export function readEvents(document: AsmDocument): MapEvents | undefined {
  const { statements } = document;
  // Otherwise it is not clear where the lists are.
  if (LISTS.some((list) => statements.filter(({ name }) => name === list).length !== 1)) {
    return undefined;
  }
  const characters: Character[] = [];
  const signs: Sign[] = [];
  const triggers: Trigger[] = [];
  for (const { name, args, conditional } of statements) {
    if (!/^(coord|bg|object)_event$/.test(name)) continue;
    const [xText = '', yText = '', ...texts] = args.map(({ text }) => text);
    const x = parseInteger(xText);
    const y = parseInteger(yText);
    const expected = name === 'object_event' ? 13 : 4;
    if (conditional || x === undefined || y === undefined || args.length !== expected) {
      return undefined;
    }
    const position = { x, y };
    const [first = '', second = ''] = texts;
    if (name === 'coord_event') triggers.push({ position, scene: first, script: second });
    else if (name === 'bg_event') signs.push({ position, type: first, script: second });
    else {
      const [
        sprite = '',
        movement = '',
        radiusX = '',
        radiusY = '',
        hourStart = '',
        hourEnd = '',
        palette = '',
        type = '',
        sightRange = '',
        script = '',
        flag = '',
      ] = texts;
      characters.push({
        position,
        name: undefined,
        sprite,
        movement,
        radiusX,
        radiusY,
        hourStart,
        hourEnd,
        palette,
        type,
        sightRange,
        script,
        flag,
      });
    }
  }
  const names = characterNames(statements);
  return {
    characters:
      names.length === characters.length
        ? characters.map((character, index) => ({ ...character, name: names[index] }))
        : characters,
    signs,
    triggers,
  };
}

/** The constants that scripts know characters by, in the same order. */
function characterNames(statements: readonly AsmStatement[]): string[] {
  const start = statements.findIndex(({ name }) => name === 'object_const_def');
  if (start < 0) return [];
  const rest = statements.slice(start + 1);
  const end = rest.findIndex(({ name }) => name !== 'const');
  return rest.slice(0, end < 0 ? undefined : end).map(({ args }) => args[0]?.text ?? '');
}

const LABEL_KINDS: Readonly<Record<string, ScriptLabel['kind']>> = {
  trainer: 'trainer',
  itemball: 'item',
  hiddenitem: 'hidden item',
  conditional_event: 'condition',
};
/** What text, movements and other data begin with. */
const NOT_SCRIPTS =
  /^(text\w*|db|dw|dba|dbw|step|\w+_step|turn_\w+|set_sliding|remove_sliding|step_\w+|hide_object|show_object|tree_shake|fix_facing|remove_fixed_facing|jump_step|elevfloor|menu_coords|def_\w+)$/;

/** Reads what a map's own scripts offer its events, and how they use its characters. */
export function readScript(document: AsmDocument, path: string): MapScript {
  const labels: ScriptLabel[] = [];
  const scenes: string[] = [];
  const mentions: { name: string; line: number }[] = [];
  const trainerClasses = new Set<string>();
  const names = new Set(characterNames(document.statements));
  for (const { labels: found, name, args, line } of document.statements) {
    const kind = LABEL_KINDS[name] ?? (NOT_SCRIPTS.test(name) ? undefined : 'script');
    for (const label of found) {
      const own = !label.startsWith('.') && !/_Map(Scripts|Events)$/.test(label);
      const trainerClass = kind === 'trainer' ? args[0]?.text : undefined;
      if (kind && own) {
        labels.push({ name: label, kind, ...(trainerClass && { trainerClass }) });
      }
    }
    if (name === 'scene_script' && args[1]) scenes.push(args[1].text);
    if (name === 'scene_const' && args[0]) scenes.push(args[0].text);
    if (/^(trainer|loadtrainer)$/.test(name) && args[0]) trainerClasses.add(args[0].text);
    if (name === 'const') continue;
    for (const { text } of args) {
      if (names.has(text)) mentions.push({ name: text, line });
    }
  }
  return { path, labels, scenes, trainerClasses: [...trainerClasses], mentions };
}
