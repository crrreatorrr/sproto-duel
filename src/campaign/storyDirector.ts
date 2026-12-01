/**
 * In-fight quips for the Boss Gauntlet. The line sits on the HUD and never pauses the duel.
 * Sport modes, and the QA harness, leave it off.
 */
import type { Game } from '../core/Game';
import type { Match } from '../core/Match';
import { events } from '../core/events';
import type { HUD } from '../ui/HUD';
import type { Wizard } from '../wizard/Wizard';
import {
  SPEAKER_NAME,
  arenaVoiceLines,
  bossStingLines,
  calloutLine,
  fightBarks,
  fireLine,
  gauntletStartLine,
  hurtLine,
  infectionLine,
  lifeContestLine,
  lifePackLine,
  oasisGrantLine,
  partnerDownLine,
  pickLine,
  reflectLine,
  slipLines,
  stageEntryLine,
  ticketBurnedLine,
  ticketLine,
  type StoryLine,
} from './story';
import type { StoryState } from './storyState';

export class StoryDirector {
  private active = false;
  private pool: StoryLine[] = [];
  private cursor = 0;
  private hold = 0;
  private queue: StoryLine[] = [];
  private last = '';
  private slipPlayed = false;
  private infectionSpoken = false;
  private hurtAt = 0;
  private lastSip = -10;

  constructor(
    private readonly hud: HUD,
    private readonly game: Game,
    private readonly match: Match,
    private readonly story: StoryState,
  ) {
    events.on('roundIntro', () => this.onIntro());
    events.on('bossPower', (e) => {
      if (!this.active || e.phase !== 'cast' && e.phase !== 'fire') return;
      const id = this.fighterId(e.wizard);
      if (!id) return;
      const stage = this.game.stagesOf(e.wizard)?.stage ?? 0;
      if (e.phase === 'cast') this.say(calloutLine(id, stage, e.power.name), 2.6);
      if (e.phase === 'fire' && e.power.name === 'Infection' && !this.infectionSpoken) {
        this.infectionSpoken = true;
        this.say(infectionLine(this.game.player.manaBoost > 0), 3);
      }
    });
    events.on('volley', (e) => {
      if (!this.active || e.wizard.side !== 1) return;
      const id = this.fighterId(e.wizard);
      if (!id) return;
      this.say(calloutLine(id, this.game.stagesOf(e.wizard)?.stage ?? 0, e.name), 2.6);
    });
    events.on('castStart', (e) => {
      if (!this.active || e.spell !== 'ultimate' || e.wizard.side !== 1) return;
      const id = this.fighterId(e.wizard);
      if (!id) return;
      this.say(calloutLine(id, this.game.stagesOf(e.wizard)?.stage ?? 0, 'Ultimate'), 2.6);
    });
    events.on('damage', (e) => {
      if (!this.active || e.amount < 16 || e.target.side !== 1) return;
      if (this.match.elapsed - this.hurtAt < 7) return;
      const id = this.fighterId(e.target);
      if (!id) return;
      const line = hurtLine(id, this.game.stagesOf(e.target)?.stage ?? 0);
      if (!line) return;
      this.hurtAt = this.match.elapsed;
      this.say(line, 2.4);
    });
    events.on('ko', (e) => {
      if (!this.active || !this.match.boss?.partner) return;
      const id = this.fighterId(e.loser);
      const other = e.loser === this.game.enemy ? this.game.partner : this.game.enemy;
      if (!id || !other.alive) return;
      this.say(partnerDownLine(id), 2.8);
    });
    events.on('lifePackPickup', (e) => {
      if (!this.active || e.wizard !== this.game.player) return;
      this.say(lifePackLine(), 2.6);
      const boss = this.match.boss;
      if (boss && Math.random() < 0.35) this.queue.push(...[lifeContestLine(boss.id)].filter((l): l is StoryLine => !!l));
    });
    events.on('ticketPickup', (e) => {
      if (!this.active || e.wizard !== this.game.player) return;
      this.say(ticketLine(), 2.4);
    });
    events.on('ticketExpire', (e) => {
      if (!this.active || e.reason !== 'fire') return;
      this.say(ticketBurnedLine(), 2.4);
    });
    events.on('fightCap', () => {
      if (this.active) this.say(fireLine(), 2.8);
    });
    events.on('block', (e) => {
      if (!this.active || !e.perfect || e.wizard !== this.game.player) return;
      this.say(reflectLine(), 2.2);
    });
    events.on('springHeal', (e) => this.onSpring(e.wizard));
    events.on('bossEvolve', (e) => {
      if (!this.active || this.game.transformCinematics) return;
      const id = this.fighterId(e.wizard);
      if (!id) return;
      this.rebuild();
      this.say(stageEntryLine(id, e.stage), 2.8);
    });
    events.on('bossStage', () => {
      if (this.active) this.rebuild();
    });
  }

  /** Gauntlet fights only. Passing false clears the line. */
  arm(on: boolean): void {
    this.active = on;
    this.queue = [];
    this.cursor = 0;
    this.hold = 0;
    this.last = '';
    this.slipPlayed = false;
    this.infectionSpoken = false;
    this.hurtAt = -10;
    this.lastSip = -10;
    if (!on) {
      this.pool = [];
      this.hud.clearQuip();
      return;
    }
    this.rebuild();
  }

  tick(dt: number): void {
    if (!this.active || this.match.phase !== 'fight') return;
    this.hold = Math.max(0, this.hold - dt);
    if (this.hold > 0) return;
    const boss = this.match.boss;
    if (boss?.id === 'obama' && !this.slipPlayed && this.match.elapsed > 22) {
      this.slipPlayed = true;
      this.queue = slipLines();
    }
    if (this.queue.length) {
      this.say(this.queue.shift() ?? null, 3);
      return;
    }
    if (!this.pool.length) return;
    const line = this.pool[this.cursor % this.pool.length];
    this.cursor += 1;
    this.say(line, 3.2);
    this.hold = 8.5;
  }

  private onIntro(): void {
    if (!this.active || !this.match.boss) return;
    const line = this.match.bossIndex === 0
      ? gauntletStartLine()
      : pickLine(bossStingLines(this.match.boss.id)) ?? pickLine(arenaVoiceLines());
    this.say(line, 2.6);
  }

  private onSpring(wizard: Wizard): void {
    if (!this.active || wizard !== this.game.player || this.match.boss?.id !== 'sahil') return;
    if (this.match.elapsed - this.lastSip < 2.5) return;
    this.lastSip = this.match.elapsed;
    if (this.story.sipOasis()) this.say(oasisGrantLine(), 3.2);
  }

  private say(line: StoryLine | null, seconds: number): void {
    if (!this.active || !line || line.text === this.last) return;
    this.last = line.text;
    this.hold = seconds;
    this.hud.showQuip(SPEAKER_NAME[line.speaker], line.text, seconds);
  }

  private fighterId(w: Wizard): string | null {
    const boss = this.match.boss;
    if (!boss) return null;
    if (w === this.game.enemy) return boss.id;
    if (w === this.game.partner) return boss.partner?.id ?? null;
    return null;
  }

  private rebuild(): void {
    const boss = this.match.boss;
    if (!boss) {
      this.pool = [];
      return;
    }
    const stages: { fighterId: string; stage: number }[] = [];
    for (const w of this.game.enemies) {
      const fighterId = this.fighterId(w);
      if (!fighterId) continue;
      stages.push({ fighterId, stage: this.game.stagesOf(w)?.stage ?? 0 });
    }
    this.pool = fightBarks(boss.id, stages);
  }
}
