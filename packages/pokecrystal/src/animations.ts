import type { AnimationCommand } from '@crystal-map-studio/core';

import { parseNumber, type AsmDocument } from './asm';
import { alignLists, AsmEditor, editStatements } from './asmEdit';

function readCommand(name: string, numbers: readonly (number | undefined)[]) {
  const [first, second] = numbers;
  if (first === undefined) return undefined;
  switch (name) {
    case 'frame':
      return second === undefined || numbers.length !== 2
        ? undefined
        : ({ type: 'frame', frame: first, duration: second } as const);
    case 'setrepeat':
      return { type: 'setRepeat', count: first } as const;
    case 'dorepeat':
      return { type: 'goBack', to: first } as const;
    default:
      return undefined;
  }
}

/** Reads a Pokémon's animation, or `undefined` if any of it is not understood. */
export function readAnimation({
  statements,
}: AsmDocument): AnimationCommand[] | undefined {
  if (statements.at(-1)?.name !== 'endanim') return undefined;
  const commands: AnimationCommand[] = [];
  for (const { name, args, conditional } of statements.slice(0, -1)) {
    const command = readCommand(
      name,
      args.map(({ text }) => parseNumber(text)),
    );
    if (!command || conditional) return undefined;
    commands.push(command);
  }
  return commands;
}

/** Nearly all durations are written with two digits. */
function commandArguments(command: AnimationCommand): string[] {
  switch (command.type) {
    case 'frame':
      return [String(command.frame), String(command.duration).padStart(2, '0')];
    case 'setRepeat':
      return [String(command.count)];
    case 'goBack':
      return [String(command.to)];
  }
}

const MACROS = { frame: 'frame', setRepeat: 'setrepeat', goBack: 'dorepeat' } as const;

const commandLine = (command: AnimationCommand) =>
  `\t${MACROS[command.type]} ${commandArguments(command).join(', ')}`;

/** The contents of a file with an animation. */
export const writeAnimation = (commands: readonly AnimationCommand[]): string =>
  [...commands.map(commandLine), '\tendanim', ''].join('\n');

/** Writes an animation, changing only what is different. */
export function editAnimation(
  editor: AsmEditor,
  after: readonly AnimationCommand[],
): void {
  const { statements } = editor.document;
  const end = statements.at(-1);
  const before = readAnimation(editor.document);
  if (!before || !end) throw new Error('The animation is not understood');
  const steps = alignLists(before, after).flatMap((step) => {
    // One kind of command cannot be changed into another.
    const isOther =
      step.type === 'change' && before[step.before]?.type !== after[step.after]?.type;
    return isOther
      ? ([
          { type: 'remove', before: step.before },
          { type: 'add', after: step.after },
        ] as const)
      : [step];
  });
  editStatements(editor, {
    end,
    statements: statements.slice(0, -1),
    before,
    after,
    steps,
    toArguments: commandArguments,
    toLine: commandLine,
  });
}
