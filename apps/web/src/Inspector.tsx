import type { GameMap, Project, Tileset } from '@crystal-map-studio/core';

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

export interface InspectorProps {
  readonly project: Project | undefined;
  readonly map: GameMap | undefined;
  readonly tileset: Tileset | undefined;
}

export function Inspector({ project, map, tileset }: InspectorProps) {
  const properties =
    project && map
      ? mapProperties(map, project)
      : tileset
        ? tilesetProperties(tileset)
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
