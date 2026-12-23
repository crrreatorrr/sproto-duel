type Match = (query: string) => boolean;
const media: Match = (q) => typeof matchMedia === 'function' && matchMedia(q).matches;

/** The main way to point here is a finger: a phone or a tablet, whatever else is attached. */
export function coarsePointer(match: Match = media): boolean {
  return match('(pointer: coarse)');
}

/**
 * A phone or tablet with nothing but touch: no mouse, trackpad or stylus anywhere. The game starts on
 * its touch controls there; elsewhere the first tap brings them up. Desktops with a touch screen have
 * a fine pointer.
 */
export function touchOnly(match: Match = media): boolean {
  return coarsePointer(match) && !match('(any-pointer: fine)');
}
