export interface Workspace {
  readonly id: string;
  readonly label: string;
}

export const WORKSPACES = [
  {
    id: 'maps',
    label: 'Maps',
  },
  {
    id: 'tilesets',
    label: 'Tilesets',
  },
  {
    id: 'characters',
    label: 'Characters',
  },
  {
    id: 'trainers',
    label: 'Trainers',
  },
  {
    id: 'pokemon',
    label: 'Pokémon',
  },
  {
    id: 'library',
    label: 'Library',
  },
  {
    id: 'assets',
    label: 'Assets',
  },
] as const satisfies readonly Workspace[];

export type WorkspaceId = (typeof WORKSPACES)[number]['id'];
