import type { ArtworkLoader } from '@crystal-map-studio/pokecrystal';

import { useEventOptions } from './EventsPanel';
import { NewCharacterDialog, type NewCharacterDialogProps } from './NewCharacterDialog';

/** Creates a look for a character on a map, starting from the one it has. */
export function NewLookDialog({
  loader,
  sprite,
  ...props
}: Omit<NewCharacterDialogProps, 'basedOn' | 'taken'> & {
  readonly loader: ArtworkLoader;
  readonly sprite: string | undefined;
}) {
  const options = useEventOptions(loader);
  if (!options) return null;
  const { sprites } = props.project;
  return (
    <NewCharacterDialog
      {...props}
      basedOn={sprites.find(({ id }) => id === sprite)}
      taken={[...options.sprites, ...sprites.map(({ id }) => id)]}
    />
  );
}
