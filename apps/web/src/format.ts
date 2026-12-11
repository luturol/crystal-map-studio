/** `5` becomes `$05`, as in pokecrystal's source. */
export const formatBlock = (block: number) =>
  `$${block.toString(16).padStart(2, '0').toUpperCase()}`;

/** `LAKE_OF_RAGE` becomes `Lake Of Rage`. */
export const readable = (constant: string) =>
  constant
    .split('_')
    .map((word) => word.charAt(0) + word.slice(1).toLowerCase())
    .join(' ');
