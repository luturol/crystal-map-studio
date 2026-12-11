import type { CharacterSprite } from './characters';
import type { LibraryItem } from './library';
import type { TrainerClass } from './trainers';
import type { Links, ScriptedWarp } from './links';

export interface ScriptLabel {
  readonly name: string;
  /** The class of a trainer, e.g. `YOUNGSTER`. */
  readonly trainerClass?: string;
  readonly kind: 'script' | 'trainer' | 'item' | 'hidden item' | 'condition';
}

/** What a map's script file offers its events. */
export interface MapScript {
  readonly path: string;
  readonly labels: readonly ScriptLabel[];
  readonly scenes: readonly string[];
  /** The classes of trainers that are fought there. */
  readonly trainerClasses: readonly string[];
  /** Where scripts use the map's characters, by name. */
  readonly mentions: readonly { readonly name: string; readonly line: number }[];
}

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
  /** Absent for a new map, or if the file could not be read. */
  readonly script: MapScript | undefined;
  /** In its scripts. Absent if there are none. */
  readonly scriptedWarps?: readonly ScriptedWarp[];
  /** Absent if the lighting follows the clock. */
  readonly fixedTime?: TimeOfDay;
}

export interface MapGroup {
  readonly id: string;
  /** The only sprites its outdoor maps can show, if known. */
  readonly outdoorSprites?: readonly string[];
  /** What that list is called. */
  readonly outdoorLabel?: string;
  readonly maps: readonly GameMap[];
}

export interface Tileset {
  readonly id: string;
  readonly name: string;
  readonly metatileCount: number;
  readonly imagePath: string;
  readonly metatilesPath: string;
  readonly collisionPath: string;
  /** Which palette each tile uses. Absent if it could not be found. */
  readonly paletteMapPath: string | undefined;
  /** For one that is not in the files yet, the one it is a copy of. */
  readonly basedOn?: string;
}

export interface Species {
  /** E.g. `CHIKORITA`. */
  readonly id: string;
  /** Counted from 1. */
  readonly number: number;
  /** E.g. `ICON_ODDISH`. */
  readonly icon: string;
}

/** What Pokémon look like in the party, and on maps. */
export interface Icon {
  readonly id: string;
  /** Absent if it could not be found. */
  readonly imagePath: string | undefined;
}

/** Another look of a Pokémon, which is not in the game. */
export interface PokemonVariant {
  /** Whose it is, e.g. `chikorita`. */
  readonly folder: string;
  /** The name of its own folder, unique within that of the Pokémon. */
  readonly id: string;
  /** For people. */
  readonly name: string;
}

export interface Project {
  readonly name: string;
  /** Bytes the game has for a map's blocks and its surroundings. */
  readonly blockBufferSize: number;
  readonly maxCharacters: number;
  readonly mapGroups: readonly MapGroup[];
  /** What characters can look like, apart from Pokémon. */
  readonly sprites: readonly CharacterSprite[];
  /** How many sprites the game reads from each group's list. */
  readonly maxOutdoorSprites: number;
  readonly species: readonly Species[];
  readonly icons: readonly Icon[];
  /** Absent if there is a list of them that was not understood. */
  readonly variants: readonly PokemonVariant[] | undefined;
  /** Absent if there is a list of it that was not understood. */
  readonly library: readonly LibraryItem[] | undefined;
  readonly trainers: readonly TrainerClass[];
  /** What the game's font has. Empty if that is not known. */
  readonly glyphs: readonly string[];
  readonly tilesets: readonly Tileset[];
  readonly diagnostics: readonly Diagnostic[];
}
