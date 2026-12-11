import type { Links, ScriptedWarp } from './links';

/** A problem found in the user's project, for them to see and fix. */
export interface Diagnostic {
  readonly severity: 'error' | 'warning';
  readonly message: string;
  readonly path: string;
  /** 1-based. Absent when the problem concerns the whole file. */
  readonly line?: number;
}

export type TimeOfDay = 'morning' | 'day' | 'night' | 'dark';

export interface GameMap extends Links {
  /** Unique within the project, e.g. `NEW_BARK_TOWN`. */
  readonly id: string;
  /** As written in the project's source, e.g. `NewBarkTown`. */
  readonly name: string;
  /** In blocks. */
  readonly width: number;
  readonly height: number;
  readonly tilesetId: string;
  readonly environment: string;
  readonly landmark: string;
  readonly music: string;
  /** The block drawn beyond the edges, exactly as written in the source. */
  readonly borderBlock: string;
  /** Several maps may share one file, so editing one can change the others. */
  readonly blocksPath: string;
  /** In its scripts. */
  readonly scriptedWarps: readonly ScriptedWarp[];
  /** Absent if the lighting follows the clock. */
  readonly fixedTime?: TimeOfDay;
}

export interface MapGroup {
  readonly id: string;
  readonly maps: readonly GameMap[];
}

export interface Tileset {
  readonly id: string;
  readonly name: string;
  readonly metatileCount: number;
  readonly imagePath: string;
  readonly metatilesPath: string;
  readonly collisionPath: string;
}

export interface Project {
  readonly name: string;
  /** Bytes the game has for a map's blocks and its surroundings. */
  readonly blockBufferSize: number;
  readonly mapGroups: readonly MapGroup[];
  readonly tilesets: readonly Tileset[];
  readonly diagnostics: readonly Diagnostic[];
}
