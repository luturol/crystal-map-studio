import type {
  Collision,
  CollisionKind,
  Direction,
  TilesetCollision,
} from '@crystal-map-studio/core';
import { STEPS_PER_BLOCK } from '@crystal-map-studio/core';
import { BLOCK_PIXELS } from '@crystal-map-studio/renderer';
import { useEffect, useRef } from 'react';

const STEP_PIXELS = BLOCK_PIXELS / STEPS_PER_BLOCK;
const GLYPH_PIXELS = 8;

/** Each kind has both a color and a symbol. These do not follow the theme. */
const STYLES: Readonly<
  Record<Exclude<CollisionKind, 'floor'>, { color: string; glyph: readonly string[] }>
> = {
  wall: {
    color: '#d01c1c',
    glyph: [
      'X......X',
      '.X....X.',
      '..X..X..',
      '...XX...',
      '...XX...',
      '..X..X..',
      '.X....X.',
      'X......X',
    ],
  },
  water: {
    color: '#1c5cff',
    glyph: [
      '........',
      '.XX..XX.',
      'X..XX..X',
      '........',
      '.XX..XX.',
      'X..XX..X',
      '........',
      '........',
    ],
  },
  grass: {
    color: '#0f8a2c',
    glyph: [
      '........',
      'X..X..X.',
      'X..X..X.',
      '.X.X.X..',
      '.X.X.X..',
      '..XXX...',
      '..XXX...',
      '........',
    ],
  },
  ice: {
    color: '#0fb8cc',
    glyph: [
      '...XX...',
      '..X..X..',
      '.X....X.',
      'X......X',
      'X......X',
      '.X....X.',
      '..X..X..',
      '...XX...',
    ],
  },
  ledge: {
    color: '#e06a00',
    glyph: [
      '...XX...',
      '...XX...',
      '...XX...',
      'XXXXXXXX',
      '.XXXXXX.',
      '..XXXX..',
      '...XX...',
      '........',
    ],
  },
  push: {
    color: '#b01cb0',
    glyph: [
      'X......X',
      '.X....X.',
      '..X..X..',
      '...XX...',
      'X......X',
      '.X....X.',
      '..X..X..',
      '...XX...',
    ],
  },
  warp: {
    color: '#e0b000',
    glyph: [
      'XXXXXXXX',
      'X......X',
      'X......X',
      'X..XX..X',
      'X..XX..X',
      'X......X',
      'X......X',
      'XXXXXXXX',
    ],
  },
  unknown: {
    color: '#606060',
    glyph: [
      '..XXXX..',
      '.X....X.',
      '......X.',
      '....XX..',
      '...X....',
      '...X....',
      '........',
      '...X....',
    ],
  },
};

const VECTORS: Readonly<Record<Direction, readonly [number, number]>> = {
  up: [0, -1],
  down: [0, 1],
  left: [-1, 0],
  right: [1, 0],
};

/** Turns a position in a glyph that points down. */
function turn(x: number, y: number, direction: Direction): [number, number] {
  const last = GLYPH_PIXELS - 1;
  switch (direction) {
    case 'down':
      return [x, y];
    case 'up':
      return [x, last - y];
    case 'right':
      return [y, x];
    case 'left':
      return [last - y, x];
  }
}

function drawGlyph(
  context: CanvasRenderingContext2D,
  glyph: readonly string[],
  left: number,
  top: number,
  direction: Direction = 'down',
) {
  for (const [color, offset] of [
    ['#000', 1],
    ['#fff', 0],
  ] as const) {
    context.fillStyle = color;
    glyph.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        if (row[x] !== 'X') continue;
        const [turnedX, turnedY] = turn(x, y, direction);
        context.fillRect(left + turnedX + offset, top + turnedY + offset, 1, 1);
      }
    });
  }
}

function drawStep(
  context: CanvasRenderingContext2D,
  { kind, directions, walls }: Collision,
  left: number,
  top: number,
) {
  if (kind !== 'floor') {
    const { color, glyph } = STYLES[kind];
    context.globalAlpha = 0.5;
    context.fillStyle = color;
    context.fillRect(left, top, STEP_PIXELS, STEP_PIXELS);
    context.globalAlpha = 1;
    const center = (STEP_PIXELS - GLYPH_PIXELS) / 2;
    if (directions.length === 0) drawGlyph(context, glyph, left + center, top + center);
    for (const direction of directions) {
      // Where there are two, each is moved its own way so that both can be seen.
      const distance = directions.length > 1 ? 3 : 0;
      const [x, y] = VECTORS[direction];
      drawGlyph(
        context,
        glyph,
        left + center + x * distance,
        top + center + y * distance,
        direction,
      );
    }
  }
  const thickness = 5;
  const far = STEP_PIXELS - thickness;
  for (const side of walls) {
    const across = side === 'up' || side === 'down';
    const rectangle = [
      left + (side === 'right' ? far : 0),
      top + (side === 'down' ? far : 0),
      across ? STEP_PIXELS : thickness,
      across ? thickness : STEP_PIXELS,
    ] as const;
    context.fillStyle = STYLES.wall.color;
    context.fillRect(...rectangle);
    context.strokeStyle = '#fff';
    context.strokeRect(
      rectangle[0] + 0.5,
      rectangle[1] + 0.5,
      rectangle[2] - 1,
      rectangle[3] - 1,
    );
  }
}

const UNKNOWN: Collision = { name: '?', kind: 'unknown', directions: [], walls: [] };

/** The four steps of a block. `undefined` if there is no such block. */
export function blockCollision(
  collision: TilesetCollision,
  block: number | undefined,
): Collision[] | undefined {
  if (block === undefined) return undefined;
  const first = block * STEPS_PER_BLOCK * STEPS_PER_BLOCK;
  return Array.from({ length: 4 }, (_, step) => collision[first + step] ?? UNKNOWN);
}

export interface CollisionCanvasProps {
  readonly collision: TilesetCollision;
  readonly blocks: Uint8Array;
  readonly width: number;
  readonly height: number;
}

/** Covers a drawing of the same blocks. */
export function CollisionCanvas({
  collision,
  blocks,
  width,
  height,
}: CollisionCanvasProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const context = ref.current?.getContext('2d');
    if (!context) return;
    context.clearRect(0, 0, width * BLOCK_PIXELS, height * BLOCK_PIXELS);
    for (let index = 0; index < width * height; index++) {
      blockCollision(collision, blocks[index])?.forEach((step, part) => {
        drawStep(
          context,
          step,
          (index % width) * BLOCK_PIXELS + (part % STEPS_PER_BLOCK) * STEP_PIXELS,
          Math.floor(index / width) * BLOCK_PIXELS +
            Math.floor(part / STEPS_PER_BLOCK) * STEP_PIXELS,
        );
      });
    }
  }, [collision, blocks, width, height]);
  return (
    <canvas
      ref={ref}
      className="collision"
      width={width * BLOCK_PIXELS}
      height={height * BLOCK_PIXELS}
      aria-hidden
    />
  );
}

function Swatch({ collision }: { readonly collision: Collision }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const context = ref.current?.getContext('2d');
    if (!context) return;
    context.clearRect(0, 0, STEP_PIXELS, STEP_PIXELS);
    drawStep(context, collision, 0, 0);
  }, [collision]);
  return <canvas ref={ref} width={STEP_PIXELS} height={STEP_PIXELS} aria-hidden />;
}

const sample = (
  kind: CollisionKind,
  directions: readonly Direction[] = [],
  walls: readonly Direction[] = [],
): Collision => ({ name: '', kind, directions, walls });

const LEGEND = [
  { label: 'Wall', collision: sample('wall') },
  { label: 'Wall on one side', collision: sample('floor', [], ['up']) },
  { label: 'Water', collision: sample('water') },
  { label: 'Wild grass', collision: sample('grass') },
  { label: 'Ice', collision: sample('ice') },
  { label: 'Ledge', collision: sample('ledge', ['down']) },
  { label: 'Moves the player', collision: sample('push', ['down']) },
  { label: 'Door, stairs or other warp', collision: sample('warp') },
  { label: 'Unknown', collision: sample('unknown') },
] as const;

/** Explains the symbols, only those in use. Floor has none. */
export function CollisionLegend({
  collision,
  blocks,
}: Pick<CollisionCanvasProps, 'collision' | 'blocks'>) {
  const steps = [...new Set(blocks)].flatMap(
    (block) => blockCollision(collision, block) ?? [],
  );
  const entries = LEGEND.filter(({ collision: { kind, walls } }) =>
    walls.length > 0
      ? steps.some((step) => step.walls.length > 0)
      : steps.some((step) => step.kind === kind),
  );
  return (
    <ul className="collision-legend" aria-label="Collision symbols">
      {entries.map((entry) => (
        <li key={entry.label}>
          <Swatch collision={entry.collision} />
          {entry.label}
        </li>
      ))}
    </ul>
  );
}
