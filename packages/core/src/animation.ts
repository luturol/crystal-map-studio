/** One step of a Pokémon's animation, as in its `anim.asm`. */
export type AnimationCommand =
  /** Shows a frame of its picture for a number of ticks. Frame 0 is the first. */
  | { readonly type: 'frame'; readonly frame: number; readonly duration: number }
  /** Sets how many times the next `goBack` lets what is before it play. */
  | { readonly type: 'setRepeat'; readonly count: number }
  /** Goes back to a command, counted from 0, unless it has repeated often enough. */
  | { readonly type: 'goBack'; readonly to: number };
