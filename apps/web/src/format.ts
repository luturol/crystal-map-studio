/** `5` becomes `$05`, as in pokecrystal's source. */
export const formatBlock = (block: number) =>
  `$${block.toString(16).padStart(2, '0').toUpperCase()}`;
