import type { AnimationCommand } from '@crystal-map-studio/core';

type Commands = readonly AnimationCommand[];

/** Rewrites where commands go back to, after places changed. */
const retarget = (commands: Commands, place: (old: number) => number): Commands =>
  commands.map((command) =>
    command.type === 'goBack' ? { ...command, to: place(command.to) } : command,
  );

export const changeCommand = (
  commands: Commands,
  index: number,
  command: AnimationCommand,
): Commands => commands.with(index, command);

/** Adds a command before the one at an index. Those that go back there still do. */
export function addCommand(
  commands: Commands,
  index: number,
  command: AnimationCommand,
): Commands {
  const moved = retarget(commands, (old) => (old >= index ? old + 1 : old));
  return moved.toSpliced(index, 0, command);
}

export function removeCommand(commands: Commands, index: number): Commands {
  const rest = commands.toSpliced(index, 1);
  // What went back to it goes to what took its place.
  const last = Math.max(0, rest.length - 1);
  return retarget(rest, (old) => Math.min(last, old > index ? old - 1 : old));
}

export function moveCommand(commands: Commands, from: number, to: number): Commands {
  const command = commands[from];
  if (!command || to < 0 || to >= commands.length) return commands;
  const order = commands.map((_, index) => index);
  const moved = order.toSpliced(from, 1).toSpliced(to, 0, from);
  return retarget(commands.toSpliced(from, 1).toSpliced(to, 0, command), (old) =>
    moved.indexOf(old),
  );
}

/** Makes one command play several times. */
export function addRepeat(commands: Commands, index: number, count: number): Commands {
  const started = addCommand(commands, index, { type: 'setRepeat', count });
  // The command is now after the one that was added.
  return addCommand(started, index + 2, { type: 'goBack', to: index + 1 });
}

/** Follows the removal of a frame of the picture. The first one is shown in its place. */
export const removeFrameFrom = (commands: Commands, frame: number): Commands =>
  commands.map((command) => {
    if (command.type !== 'frame' || command.frame < frame) return command;
    return { ...command, frame: command.frame === frame ? 0 : command.frame - 1 };
  });

/** Gives each frame shown the number it has after the picture's frames moved. */
export const renumberFrames = (
  commands: Commands,
  numberOf: (frame: number) => number,
): Commands =>
  commands.map((command) =>
    command.type === 'frame' ? { ...command, frame: numberOf(command.frame) } : command,
  );

/** Where each frame goes when one moves, as `moveFrame` in packages/assets does. */
export function frameMover(from: number, to: number): (frame: number) => number {
  return (frame) => {
    if (frame === from) return to;
    if (from < to && frame > from && frame <= to) return frame - 1;
    if (to < from && frame >= to && frame < from) return frame + 1;
    return frame;
  };
}
