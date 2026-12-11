import type { GameMap, MapEvent } from '@crystal-map-studio/core';

import { AsmDocument, parseNumber } from './asm';
import type { ProjectFiles } from './files';

const EVENT_KINDS: Readonly<Record<string, MapEvent['kind']>> = {
  warp_event: 'warp',
  coord_event: 'trigger',
  bg_event: 'sign',
  object_event: 'character',
};

export interface MapReferences {
  readonly eventsPath: string;
  /** `undefined` if the file is missing or not all of it is understood. */
  readonly events: readonly MapEvent[] | undefined;
  /** Names of the maps it connects with, in either direction. */
  readonly connections: readonly string[];
}

async function readAsm(files: ProjectFiles, path: string) {
  const bytes = await files.read(path);
  try {
    return bytes && AsmDocument.fromBytes(bytes);
  } catch {
    return undefined;
  }
}

function readEvents(document: AsmDocument): MapEvent[] | undefined {
  const events: MapEvent[] = [];
  for (const { name, args, line } of document.statements) {
    const kind = EVENT_KINDS[name];
    if (!kind) continue;
    const x = parseNumber(args[0]?.text ?? '');
    const y = parseNumber(args[1]?.text ?? '');
    if (x === undefined || y === undefined) return undefined;
    events.push({ kind, position: { x, y }, line });
  }
  return events;
}

/** Reads what depends on a map's size. */
export async function loadMapReferences(
  files: ProjectFiles,
  map: GameMap,
): Promise<MapReferences> {
  const eventsPath = `maps/${map.name}.asm`;
  const [script, attributes] = await Promise.all([
    readAsm(files, eventsPath),
    readAsm(files, 'data/maps/attributes.asm'),
  ]);
  const connections = new Set<string>();
  let owner = '';
  for (const { name, args } of attributes?.statements ?? []) {
    if (name === 'map_attributes') owner = args[0]?.text ?? '';
    if (name !== 'connection') continue;
    const target = args[1]?.text ?? '';
    if (owner === map.name) connections.add(target);
    if (target === map.name) connections.add(owner);
  }
  return {
    eventsPath,
    events: script && readEvents(script),
    connections: [...connections],
  };
}
