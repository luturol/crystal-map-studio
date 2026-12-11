import type { AnimationCommand } from '@crystal-map-studio/core';

/** A frame being shown for a while. */
export interface PlayedStep {
  /** The command it comes from. */
  readonly command: number;
  readonly frame: number;
  readonly ticks: number;
}

/** Longer than this, an animation is taken to never end. */
const MAX_STEPS = 2000;

/** The game counts a byte down to 0, so that 0 goes all the way around. */
const inGame = (duration: number) => (duration === 0 ? 256 : duration);

/**
 * Plays an animation as the game does: see `PokeAnim_DoAnimScript`, in
 * `engine/gfx/pic_animation.asm`.
 *
 * @returns `undefined` if it never ends.
 */
export function playAnimation(
  commands: readonly AnimationCommand[],
): PlayedStep[] | undefined {
  const steps: PlayedStep[] = [];
  let repeats = 0;
  let next = 0;
  for (let count = 0; count < MAX_STEPS; count++) {
    const command = commands[next];
    if (!command) return steps;
    const here = next++;
    if (command.type === 'frame') {
      const { frame, duration } = command;
      steps.push({ command: here, frame, ticks: inGame(duration) });
    } else if (command.type === 'setRepeat') repeats = command.count;
    else {
      if (repeats > 0) repeats--;
      if (repeats > 0) next = command.to;
      else {
        // Having gone on costs the game a tick, for which nothing changes.
        const last = steps.at(-1);
        steps.push({ command: here, frame: last?.frame ?? 0, ticks: 1 });
      }
    }
  }
  return undefined;
}

/** What is shown at a time. `undefined` once it is over. */
export function stepAt(
  steps: readonly PlayedStep[],
  tick: number,
): PlayedStep | undefined {
  let end = 0;
  return steps.find(({ ticks }) => {
    end += ticks;
    return tick < end;
  });
}

/** Why the game could not play an animation, for the user, or `undefined` if it can. */
export function findAnimationProblem(
  commands: readonly AnimationCommand[],
  frameCount: number,
): string | undefined {
  const missing = commands.find(
    (command) => command.type === 'frame' && command.frame >= frameCount,
  );
  if (missing?.type === 'frame') {
    return `It shows frame ${missing.frame}, but the picture has only frames 0 to ${frameCount - 1}.`;
  }
  if (
    commands.some((command) => command.type === 'goBack' && command.to > commands.length)
  ) {
    return 'It goes back to a step that does not exist.';
  }
  if (!playAnimation(commands)) return 'It never ends.';
  return undefined;
}
