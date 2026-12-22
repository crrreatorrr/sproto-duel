/**
 * A phone or tablet with nothing but touch: no mouse, trackpad or stylus anywhere, so no way to aim.
 * (A controller also works: callers check for one.) Desktops with a touch screen have a fine pointer.
 */
export function touchOnly(match: (query: string) => boolean = (q) => typeof matchMedia === 'function' && matchMedia(q).matches): boolean {
  return match('(pointer: coarse)') && !match('(any-pointer: fine)');
}
