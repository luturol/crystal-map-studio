let last = 0;

/** A number for changes that are to be undone together. Never the same twice. */
export const nextStroke = (): number => ++last;
