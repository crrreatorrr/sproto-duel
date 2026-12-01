import type { GameMode } from '../App';
import quick from './sigil-art/quick.webp';
import gauntlet from './sigil-art/gauntlet.webp';
import versus from './sigil-art/versus.webp';
import online from './sigil-art/online.webp';
import practice from './sigil-art/practice.webp';
import './spellMenu.css';

export const MODES = {
  quick: { name: 'Quick Duel', description: 'Best of three against an AI rival.', art: quick, color: '#ffd27a' },
  gauntlet: { name: 'Boss Gauntlet', description: 'Five bosses. One life per fight.', art: gauntlet, color: '#d995ff' },
  versus: { name: 'Local Versus', description: 'Two players, one screen.', art: versus, color: '#7df1ff' },
  online: { name: 'Online Duel', description: 'Best of three against another wizard.', art: online, color: '#91c8ff' },
  practice: { name: 'Practice', description: 'Learn movement, aiming and spells in the training arena.', art: practice, color: '#9df8c7' },
} satisfies Record<GameMode, { name: string; description: string; art: string; color: string }>;

export const MODE_ORDER: GameMode[] = ['quick', 'gauntlet', 'versus', 'online', 'practice'];

export function seal(mode: GameMode): string {
  const item = MODES[mode];
  return `<span class="spell-seal" aria-hidden="true" style="--rune:${item.color}"><i></i><img src="${item.art}" alt=""></span>`;
}

export const BRAND = '<div class="duel-brand" aria-label="Sproto Duel">Sproto<strong>Duel</strong></div>';

export function sheet(mode: GameMode, context: string, title: string, subtitle: string, content: string, footer: string): string {
  return `<div class="sheet-brand" aria-hidden="true">${BRAND}</div>
    <section class="menu-panel rune-sheet" aria-label="${title}">
      <header class="sheet-heading"><div><div class="rune-context">${context}</div><h2>${title}</h2>${subtitle}</div>${seal(mode)}</header>
      <div class="sheet-body">${content}</div><footer class="sheet-foot">${footer}</footer>
    </section>`;
}
