export interface Workspace {
  readonly id: string;
  readonly label: string;
  readonly summary: string;
  /** Roadmap phase that makes this workspace functional. See docs/ROADMAP.md. */
  readonly phase: string;
}

export const WORKSPACES = [
  {
    id: 'maps',
    label: 'Maps',
    summary: 'Paint map blocks and place warps, connections, characters and events.',
    phase: 'CMS 1.3',
  },
  {
    id: 'tilesets',
    label: 'Tilesets',
    summary: 'Draw tiles, compose metatiles, and set their palettes and collision.',
    phase: 'CMS 1.8',
  },
  {
    id: 'characters',
    label: 'Characters',
    summary: 'Create characters, and choose which ones towns and routes load.',
    phase: 'CMS 2.4',
  },
  {
    id: 'trainers',
    label: 'Trainers',
    summary: 'Choose what each class of trainer looks like in battle.',
    phase: 'CMS 2.5',
  },
  {
    id: 'pokemon',
    label: 'Pokémon',
    summary: 'Edit front, back and icon sprites, palettes and entrance animations.',
    phase: 'CMS 2.6',
  },
  {
    id: 'assets',
    label: 'Assets',
    summary: 'Browse project graphics and see which maps and characters use them.',
    phase: 'CMS 2.1',
  },
] as const satisfies readonly Workspace[];

export type WorkspaceId = (typeof WORKSPACES)[number]['id'];
