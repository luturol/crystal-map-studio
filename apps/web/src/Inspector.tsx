import type { Asset } from '@crystal-map-studio/pokecrystal';
import type { GameMap, Project, Tileset } from '@crystal-map-studio/core';

import { ASSET_LABELS } from './Assets';

function mapProperties(map: GameMap, project: Project): [string, string][] {
  const sharing = project.mapGroups
    .flatMap(({ maps }) => maps)
    .filter(
      ({ id, blocksPath }) => blocksPath === map.blocksPath && id !== map.id,
    ).length;
  return [
    ['Name', map.name],
    ['Constant', map.id],
    ['Size', `${map.width} × ${map.height} blocks`],
    ['Tileset', map.tilesetId],
    ['Environment', map.environment],
    ['Landmark', map.landmark],
    ['Music', map.music],
    ['Border block', map.borderBlock],
    ['Block file', map.blocksPath],
    ...(sharing > 0
      ? ([
          ['Shared with', sharing === 1 ? '1 other map' : `${sharing} other maps`],
        ] satisfies [string, string][])
      : []),
  ];
}

const tilesetProperties = (tileset: Tileset): [string, string][] => [
  ['Name', tileset.name],
  ['Constant', tileset.id],
  ['Metatiles', String(tileset.metatileCount)],
  ['Image', tileset.imagePath],
  ['Metatile file', tileset.metatilesPath],
  ['Collision file', tileset.collisionPath],
];

const assetProperties = (asset: Asset): [string, string][] => [
  ['Name', asset.name],
  ['File', asset.path],
  ['Kind', ASSET_LABELS[asset.category]],
  [
    'Colors',
    {
      gray: 'Four grays, colored by the game',
      color: 'White, black and two others',
      palette: 'Any the game can show',
    }[asset.colors],
  ],
  ...(asset.users.length > 0
    ? ([['Used by', asset.users.join(', ')]] satisfies [string, string][])
    : []),
];

export interface InspectorProps {
  readonly project: Project | undefined;
  readonly map: GameMap | undefined;
  readonly tileset: Tileset | undefined;
  readonly asset: Asset | undefined;
}

export function Inspector({ project, map, tileset, asset }: InspectorProps) {
  const properties =
    project && map
      ? mapProperties(map, project)
      : tileset
        ? tilesetProperties(tileset)
        : asset
          ? assetProperties(asset)
          : undefined;
  if (!properties) return <p>Nothing selected.</p>;
  return (
    <dl className="properties">
      {properties.map(([name, value]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
