import {
  COMPASS,
  type Connection,
  type Links,
  type ScriptedWarp,
  type Warp,
} from '@crystal-map-studio/core';

import { parseNumber, type AsmDocument, type AsmStatement } from './asm';

/** Like `parseNumber`, with an optional sign. */
export function parseInteger(text: string): number | undefined {
  if (!text.startsWith('-')) return parseNumber(text);
  const value = parseNumber(text.slice(1).trim());
  return value === undefined || value === 0 ? value : -value;
}

const texts = ({ args }: AsmStatement) => args.map(({ text }) => text);

/** Reads a map's warps, or `undefined` if any is not understood. */
export function readWarps({ statements }: AsmDocument): Links['warps'] {
  // Otherwise it is not clear where the list is.
  if (statements.filter(({ name }) => name === 'def_warp_events').length !== 1) {
    return undefined;
  }
  const warps: Warp[] = [];
  for (const statement of statements) {
    if (statement.name !== 'warp_event') continue;
    const [x = '', y = '', destination = '', warp = ''] = texts(statement);
    const numbers = [x, y, warp].map(parseInteger);
    const [left, top, destinationWarp] = numbers;
    if (
      statement.conditional ||
      !destination ||
      left === undefined ||
      top === undefined ||
      destinationWarp === undefined
    ) {
      return undefined;
    }
    warps.push({ position: { x: left, y: top }, destination, destinationWarp });
  }
  return warps;
}

/** Finds scripts that use warps by number: elevators and warps that get redirected. */
export function readScriptedWarps(document: AsmDocument, path: string): ScriptedWarp[] {
  return document.statements.flatMap((statement) => {
    const args = texts(statement);
    const [warpText = '', mapId = ''] =
      statement.name === 'elevfloor'
        ? args.slice(1)
        : statement.name === 'warpmod'
          ? args
          : [];
    const warp = parseInteger(warpText);
    return warp === undefined ? [] : [{ mapId, warp, path, line: statement.line }];
  });
}

function readConnection(statement: AsmStatement): Connection | undefined {
  const args = texts(statement);
  const direction = COMPASS.find((candidate) => candidate === args[0]);
  const mapId = args[2];
  const numbers = args.slice(3).map(parseInteger);
  // Older projects give six arguments, and the offset is the difference of two.
  const [offset, second = 0] = args.length === 6 ? numbers : numbers.slice(0, 1);
  const complete =
    (args.length === 4 || args.length === 6) &&
    numbers.every((number) => number !== undefined);
  if (!direction || !mapId || !complete || offset === undefined) return undefined;
  return { direction, mapId, offset: offset - second };
}

/** Reads every map's connections, by map id, or `undefined` if any is not understood. */
export function readConnections(
  document: AsmDocument,
): Map<string, readonly Connection[] | undefined> {
  const connections = new Map<string, readonly Connection[] | undefined>();
  let id = '';
  for (const statement of document.statements) {
    if (statement.name === 'map_attributes') {
      id = statement.args[1]?.text ?? '';
      connections.set(id, []);
    } else if (statement.name === 'connection') {
      const connection = statement.conditional ? undefined : readConnection(statement);
      const list = connections.get(id);
      connections.set(id, connection && list && [...list, connection]);
    }
  }
  return connections;
}
