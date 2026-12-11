import {
  frameMover,
  removeFrameFrom,
  renumberFrames,
} from '@crystal-map-studio/animation';
import {
  countExtraTiles,
  countFrames,
  duplicateFrame,
  maxExtraTiles,
  moveFrame,
  removeFrame,
  type IndexedImage,
} from '@crystal-map-studio/assets';
import type { AnimationCommand, Cell, Color } from '@crystal-map-studio/core';
import type { ProjectFiles } from '@crystal-map-studio/pokecrystal';
import { useState } from 'react';

import { Frame } from './Animation';
import { editImage } from './imageEdits';
import { editAnimation, type Edits } from './mapEdits';
import { useAnimation } from './Timeline';

const MIN_FRAMES = 2;

type Commands = readonly AnimationCommand[];

export interface FramesPanelProps {
  readonly image: IndexedImage;
  readonly colorsAt: (cell: Cell) => readonly Color[];
  readonly path: string;
  /** As the files have it. */
  readonly original: Uint8Array | undefined;
  readonly animations: { readonly entrance: string; readonly idle: string };
  readonly files: ProjectFiles;
  readonly dispatch: (change: (before: Edits) => Edits) => void;
}

/** The frames of an animated picture, which can be added, moved and removed. */
export function FramesPanel({
  image,
  colorsAt,
  path,
  original,
  animations,
  files,
  dispatch,
}: FramesPanelProps) {
  const [chosen, setChosen] = useState(0);
  const entrance = useAnimation(files, animations.entrance);
  const idle = useAnimation(files, animations.idle);
  const count = countFrames(image);
  const selected = Math.min(chosen, count - 1);
  const extra = countExtraTiles(image);
  const most = maxExtraTiles(image.width);
  // Animations change with the frames, so both have to be understood.
  const canChange = original !== undefined && entrance && idle;

  /** Changes the picture, and the animations so that they show the same frames. */
  const change = (
    picture: (current: IndexedImage) => IndexedImage,
    renumber: (commands: Commands) => Commands,
  ) => {
    if (!canChange) return;
    dispatch((before) =>
      [[animations.entrance, entrance] as const, [animations.idle, idle] as const].reduce(
        (current, [animation, commands]) =>
          editAnimation(current, animation, commands, renumber),
        editImage(before, path, original, picture),
      ),
    );
  };
  const move = (to: number) => {
    change(
      (current) => moveFrame(current, selected, to),
      (commands) => renumberFrames(commands, frameMover(selected, to)),
    );
    setChosen(to);
  };

  return (
    <section aria-label="Frames">
      <h3>Frames</h3>
      <ul className="frame-list" aria-label="Frames">
        {Array.from({ length: count }, (_, frame) => (
          <li key={frame}>
            <button
              type="button"
              aria-pressed={frame === selected}
              onClick={() => {
                setChosen(frame);
              }}
            >
              <Frame
                image={image}
                frame={frame}
                colorsAt={colorsAt}
                isTransparent={false}
                scale={1}
              />
              <span>{frame}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className={extra > most ? 'severity-error' : ''} aria-live="polite">
        Tiles that differ from frame 0: {extra} of {most}.
        {extra > most &&
          ' The game has no room for more, so make frames more alike, or remove some.'}
      </p>
      <div className="trainer-actions">
        <button
          type="button"
          className="cms-link"
          disabled={!canChange}
          onClick={() => {
            // Frames after it move up, and the animations with them.
            change(
              (current) => duplicateFrame(current, selected),
              (commands) =>
                renumberFrames(commands, (frame) =>
                  frame > selected ? frame + 1 : frame,
                ),
            );
            setChosen(selected + 1);
          }}
        >
          Duplicate frame {selected}
        </button>
        <button
          type="button"
          className="cms-link"
          disabled={!canChange || selected === 0}
          onClick={() => {
            move(selected - 1);
          }}
        >
          Move earlier
        </button>
        <button
          type="button"
          className="cms-link"
          disabled={!canChange || selected === count - 1}
          onClick={() => {
            move(selected + 1);
          }}
        >
          Move later
        </button>
        <button
          type="button"
          className="cms-link"
          disabled={!canChange || count <= MIN_FRAMES}
          onClick={() => {
            change(
              (current) => removeFrame(current, selected),
              (commands) => removeFrameFrom(commands, selected),
            );
            setChosen(Math.max(0, selected - 1));
          }}
        >
          Remove frame {selected}
        </button>
      </div>
      {selected === 0 && count > 1 && (
        <p>Frame 0 is the picture that is shown when the Pokémon does not move.</p>
      )}
    </section>
  );
}
