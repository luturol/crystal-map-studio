export type Direction = 'up' | 'down' | 'left' | 'right';

export type CollisionKind =
  | 'floor'
  | 'wall'
  | 'water'
  /** Where wild Pokémon appear. */
  | 'grass'
  | 'ice'
  /** Can be jumped in `directions`. */
  | 'ledge'
  /** Moves the player in `directions`. */
  | 'push'
  /** Doors, stairs, holes and the like. They need a warp to lead anywhere. */
  | 'warp'
  | 'unknown';

/** What one step of a block does. A block has four. */
export interface Collision {
  /** As in the project's source, e.g. `COLL_WALL`. */
  readonly name: string;
  readonly kind: CollisionKind;
  readonly directions: readonly Direction[];
  /** Sides that cannot be crossed, though the step can be stood on. */
  readonly walls: readonly Direction[];
}

/** Four for each block: top left, top right, bottom left, bottom right. */
export type TilesetCollision = readonly Collision[];
