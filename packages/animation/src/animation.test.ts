// @vitest-environment node
import type { AnimationCommand } from '@crystal-map-studio/core';
import { describe, expect, it } from 'vitest';

import {
  addCommand,
  addRepeat,
  changeCommand,
  findAnimationProblem,
  moveCommand,
  playAnimation,
  removeCommand,
  removeFrameFrom,
  frameMover,
  renumberFrames,
  stepAt,
} from '.';

const frame = (number: number, duration: number): AnimationCommand => ({
  type: 'frame',
  frame: number,
  duration,
});
const setRepeat = (count: number): AnimationCommand => ({ type: 'setRepeat', count });
const goBack = (to: number): AnimationCommand => ({ type: 'goBack', to });
const play = (...commands: AnimationCommand[]) =>
  playAnimation(commands)?.map(({ frame: number, ticks }) => `${number}:${ticks}`);

describe('playAnimation', () => {
  it('shows frames in order', () => {
    expect(play(frame(0, 4), frame(1, 24))).toEqual(['0:4', '1:24']);
  });

  it('plays what is repeated as often as it says, and then holds for a tick', () => {
    expect(play(frame(0, 8), setRepeat(2), frame(2, 3), frame(3, 4), goBack(2))).toEqual([
      '0:8',
      '2:3',
      '3:4',
      '2:3',
      '3:4',
      '3:1',
    ]);
  });

  it.each([0, 1])('plays once if set to repeat %d times', (count) => {
    expect(play(setRepeat(count), frame(1, 5), goBack(1))).toEqual(['1:5', '1:1']);
  });

  it('counts down from 0 as the game does', () => {
    expect(play(frame(0, 0))).toEqual(['0:256']);
  });

  it('notices what never ends', () => {
    expect(play(setRepeat(2), frame(1, 5), goBack(0))).toBeUndefined();
  });
});

describe('stepAt', () => {
  const steps = playAnimation([frame(0, 2), frame(5, 3)]) ?? [];

  it.each([
    [0, 0],
    [1, 0],
    [2, 5],
    [4, 5],
    [5, undefined],
  ])('finds what is shown at tick %d', (tick, expected) => {
    expect(stepAt(steps, tick)?.frame).toBe(expected);
  });
});

describe('findAnimationProblem', () => {
  it.each([
    [[frame(3, 1)], undefined],
    [[], undefined],
    // Going back to the end ends it.
    [[frame(0, 1), goBack(2)], undefined],
    [[frame(4, 1)], 'frames 0 to 3'],
    [[frame(0, 1), goBack(7)], 'does not exist'],
    [[setRepeat(2), frame(0, 1), goBack(0)], 'never ends'],
  ])('checks %j', (commands, message) => {
    const problem = findAnimationProblem(commands, 4);
    if (message === undefined) expect(problem).toBeUndefined();
    else expect(problem).toContain(message);
  });
});

describe('editing', () => {
  const commands = [frame(0, 1), setRepeat(2), frame(1, 1), frame(2, 1), goBack(2)];
  const text = (list: readonly AnimationCommand[]) =>
    list
      .map((command) =>
        command.type === 'frame'
          ? `f${command.frame}`
          : command.type === 'setRepeat'
            ? `s${command.count}`
            : `b${command.to}`,
      )
      .join(' ');

  it('keeps what goes back going to the same command', () => {
    expect(text(commands)).toBe('f0 s2 f1 f2 b2');
    expect(text(addCommand(commands, 0, frame(9, 1)))).toBe('f9 f0 s2 f1 f2 b3');
    expect(text(addCommand(commands, 2, frame(9, 1)))).toBe('f0 s2 f9 f1 f2 b3');
    expect(text(addCommand(commands, 5, frame(9, 1)))).toBe('f0 s2 f1 f2 b2 f9');
    expect(text(removeCommand(commands, 0))).toBe('s2 f1 f2 b1');
    expect(text(removeCommand(commands, 2))).toBe('f0 s2 f2 b2');
    expect(text(moveCommand(commands, 2, 3))).toBe('f0 s2 f2 f1 b3');
    expect(text(moveCommand(commands, 0, 4))).toBe('s2 f1 f2 b1 f0');
  });

  it('never goes back to nothing', () => {
    expect(text(removeCommand([frame(0, 1), goBack(1)], 0))).toBe('b0');
  });

  it('does not move anything out of the list', () => {
    expect(moveCommand(commands, 0, -1)).toBe(commands);
    expect(moveCommand(commands, 4, 5)).toBe(commands);
  });

  it('follows frames that move', () => {
    const list = [frame(0, 1), frame(1, 1), frame(2, 1)];
    expect(text(renumberFrames(list, frameMover(2, 0)))).toBe('f1 f2 f0');
    expect(text(renumberFrames(list, frameMover(0, 2)))).toBe('f2 f0 f1');
  });

  it('follows the removal of a frame', () => {
    const list = [frame(1, 1), frame(2, 1), frame(3, 1), goBack(2)];
    expect(text(removeFrameFrom(list, 2))).toBe('f1 f0 f2 b2');
  });

  it('changes and repeats a command', () => {
    expect(text(changeCommand(commands, 1, setRepeat(7)))).toBe('f0 s7 f1 f2 b2');
    const repeated = addRepeat([frame(0, 1), frame(1, 1), frame(2, 1)], 1, 3);
    expect(text(repeated)).toBe('f0 s3 f1 b2 f2');
    expect(playAnimation(repeated)?.map((step) => step.frame)).toEqual([
      0, 1, 1, 1, 1, 2,
    ]);
  });
});
