import { CONFIG } from '../config';
import { keyLabel } from '../input/controlPrefs';

const ARROWS = ['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight'];

/**
 * The movement keys as bound now: "W A S D / arrows" by default. `alternates` false leaves the second
 * set out (Practice's lesson text).
 */
export function moveKeys(alternates = true): string {
  const K = CONFIG.controls;
  const actions: readonly (readonly string[])[] = [K.forward, K.left, K.back, K.right];
  const set = (slot: number) => {
    const codes = actions.map((codes) => codes[slot]).filter(Boolean);
    return codes.join() === ARROWS.join() ? 'arrows' : codes.map(keyLabel).join(' ');
  };
  return [set(0), alternates ? set(1) : ''].filter(Boolean).join(' / ');
}
