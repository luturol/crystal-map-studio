// @vitest-environment node
import type { AnimationCommand } from '@crystal-map-studio/core';
import { describe, expect, it } from 'vitest';

import { editAnimation, readAnimation } from './animations';
import { AsmDocument } from './asm';
import { AsmEditor } from './asmEdit';

const parse = (text: string) => AsmDocument.fromBytes(new TextEncoder().encode(text));
const SOURCE = `	frame 0, 04 ; begin
	setrepeat 2
	frame 2, 03
	dorepeat 2
	endanim
`;
const COMMANDS: AnimationCommand[] = [
  { type: 'frame', frame: 0, duration: 4 },
  { type: 'setRepeat', count: 2 },
  { type: 'frame', frame: 2, duration: 3 },
  { type: 'goBack', to: 2 },
];

describe('readAnimation', () => {
  it('reads every command', () => {
    expect(readAnimation(parse(SOURCE))).toEqual(COMMANDS);
  });

  it.each([
    ['another command', SOURCE.replace('setrepeat 2', 'wait 2')],
    ['something that is not a number', SOURCE.replace('frame 2', 'frame X')],
    ['a missing number', SOURCE.replace('frame 2, 03', 'frame 2')],
    ['no end', SOURCE.replace('\tendanim\n', '')],
    ['a condition', SOURCE.replace('\tsetrepeat 2\n', 'IF X\n\tsetrepeat 2\nENDC\n')],
  ])('gives up on %s', (_, text) => {
    expect(readAnimation(parse(text))).toBeUndefined();
  });
});

describe('editAnimation', () => {
  const [first, second, third, fourth] = COMMANDS;
  if (!first || !second || !third || !fourth) throw new Error('No commands');
  const added: AnimationCommand = { type: 'frame', frame: 5, duration: 120 };

  it.each<[string, AnimationCommand[], string]>([
    ['nothing', COMMANDS, SOURCE],
    [
      'a number',
      [{ type: 'frame', frame: 0, duration: 9 }, second, third, fourth],
      SOURCE.replace('0, 04 ;', '0, 09 ;'),
    ],
    ['the beginning', [added, ...COMMANDS], `\tframe 5, 120\n${SOURCE}`],
    [
      'the end',
      [...COMMANDS, added],
      SOURCE.replace('\tendanim', '\tframe 5, 120\n\tendanim'),
    ],
    [
      'the first command',
      [second, third, fourth],
      SOURCE.replace('\tframe 0, 04 ; begin\n', ''),
    ],
    ['everything', [added], '\tframe 5, 120 ; begin\n\tendanim\n'],
    ['all there was', [], '\tendanim\n'],
    [
      'the kind of a command',
      [first, added, third, fourth],
      SOURCE.replace('setrepeat 2', 'frame 5, 120'),
    ],
  ])('changes %s', (_, after, expected) => {
    const editor = new AsmEditor(parse(SOURCE));
    editAnimation(editor, after);
    const bytes = editor.toBytes();
    expect(new TextDecoder().decode(bytes)).toBe(expected);
    expect(readAnimation(AsmDocument.fromBytes(bytes))).toEqual(after);
  });
});
