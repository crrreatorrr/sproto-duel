import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { Emitter, type GameEvents } from '../core/events';
import type { Game } from '../core/Game';
import { FakeEngine, busOnFrom, type FakeVoice } from './testing/fakeEngine';
import {
  CLOCK_TICK, COUNTDOWN_GO, COUNTDOWN_RATES, COUNTDOWN_TICK, CUES, EQUIP_TAG_S, IDS, REVEAL_IMPACT, REVEAL_POP_S,
  REVEAL_SHIMMER, REVEAL_WHOOSH, UI_IDS, bindUiSounds, type MenuCue,
} from './uiSounds';
import { ALL_GAME_EVENTS } from './eventCoverage';

function setup() {
  const engine = new FakeEngine();
  const em = new Emitter<GameEvents>();
  const player = { alive: true, staff: null as { id: string } | null, cd: { bolt: 0, blast: 0, shield: 0, stun: 0, dodge: 0, blink: 0 } };
  const match = { phase: 'intro', single: false, timer: 60 };
  const game = { player, match, practice: false, wizards: [player], localSeats: [0] };
  const ui = bindUiSounds(engine, engine.sfx, game as unknown as Game, busOnFrom(em, () => engine.gameplayMuted));
  /** Advances the fake clock and runs ui.frame each step. */
  const run = (seconds: number, step = 1 / 60, each?: (dt: number) => void) => {
    let left = seconds;
    while (left > 1e-9) {
      const dt = Math.min(step, left);
      engine.advance(dt);
      each?.(dt);
      ui.frame(dt);
      left -= dt;
    }
  };
  return { engine, em, ui, game, player, match, run };
}

describe('uiSounds: cue map', () => {
  it('every simple cue plays its manifest id', () => {
    for (const [kind, spec] of Object.entries(CUES)) {
      const { engine, ui } = setup();
      ui.cue(kind as MenuCue);
      expect(engine.playedIds()[0]).toBe(spec.id);
    }
  });

  it('maps the main cues as SOUND_MAP says', () => {
    const map: [MenuCue, string][] = [
      ['hover', 'ui_hover'], ['click', 'ui_click'], ['back', 'ui_back'], ['toggle', 'ui_toggle_on'],
      ['toggleOff', 'ui_toggle_off'], ['slider', 'ui_slider_tick'], ['error', 'ui_error'], ['pause', 'ui_pause'],
      ['resume', 'ui_unpause'], ['toast', 'ui_toast'], ['equip', 'ui_staff_equip'], ['open', 'ui_menu_open'],
      ['close', 'ui_menu_close'], ['start', 'ui_start_match'], ['scroll', 'ui_staff_rack_scroll'],
      ['bossCard', 'ui_boss_card_reveal'], ['story', 'ui_story_advance'], ['matchFound', 'ui_match_found'],
      ['peerLeft', 'ui_toast'], ['lessonComplete', 'ui_lesson_complete'], ['unlock', 'ui_unlock'],
    ];
    for (const [kind, id] of map) {
      const { engine, ui } = setup();
      ui.cue(kind);
      expect([kind, engine.playedIds()]).toEqual([kind, [id]]);
    }
  });

  it('throttles hover (40 ms) and slider ticks (50 ms); a toast and its online notice sound once', () => {
    const { engine, ui } = setup();
    ui.cue('hover');
    ui.cue('hover');
    engine.advance(0.02);
    ui.cue('hover');
    expect(engine.playsOf('ui_hover')).toHaveLength(1);
    engine.advance(0.03);
    ui.cue('hover');
    expect(engine.playsOf('ui_hover')).toHaveLength(2);

    for (let i = 0; i < 10; i++) {
      ui.cue('slider');
      engine.advance(0.01);
    }
    expect(engine.playsOf('ui_slider_tick')).toHaveLength(2);

    ui.cue('peerLeft');
    ui.cue('toast');
    expect(engine.playsOf('ui_toast')).toHaveLength(1);
  });

  it('equip tags the staff\'s own cast 120 ms later', () => {
    const { engine, ui, player } = setup();
    engine.advance(1);
    player.staff = { id: 'duel_staff_moonward' };
    ui.cue('equip');
    expect(engine.playedIds()).toEqual(['ui_staff_equip', 'sfx_staff_moonward_cast']);
    expect(engine.playsOf('sfx_staff_moonward_cast')[0].opts.when).toBeCloseTo(1 + EQUIP_TAG_S);
  });
});

describe('uiSounds: reward reveal', () => {
  it('whoosh now, impact and shimmer on the icon pop, shimmer held until revealEnd', () => {
    const { engine, ui } = setup();
    engine.advance(2);
    ui.cue('revealStart');
    expect(engine.playedIds()).toEqual([REVEAL_WHOOSH, REVEAL_IMPACT, REVEAL_SHIMMER]);
    expect(engine.playsOf(REVEAL_WHOOSH)[0].opts.when).toBeUndefined();
    expect(engine.playsOf(REVEAL_IMPACT)[0].opts.when).toBeCloseTo(2 + REVEAL_POP_S);
    const shimmer = engine.playsOf(REVEAL_SHIMMER)[0];
    expect(shimmer.opts.when).toBeCloseTo(2 + REVEAL_POP_S);
    expect(shimmer.opts.loop).toBe(true);

    engine.run(20);
    expect((shimmer.handle as FakeVoice).alive).toBe(true);
    ui.cue('revealEnd');
    expect((shimmer.handle as FakeVoice).opsOf('stop')[0].args[0]).toBe(1000);
    engine.run(1.1);
    expect(engine.liveVoices()).toHaveLength(0);
  });

  it('leaving before the pop cancels the scheduled impact', () => {
    const { engine, ui } = setup();
    ui.cue('revealStart');
    engine.advance(0.05);
    ui.cue('revealEnd');
    const impact = engine.playsOf(REVEAL_IMPACT)[0].handle as FakeVoice;
    expect(impact.opsOf('stop')[0].args[0]).toBe(0);
  });

  it('revealPop on its own plays the hit and starts the shimmer once', () => {
    const { engine, ui } = setup();
    ui.cue('revealPop');
    ui.cue('revealPop');
    expect(engine.playsOf(REVEAL_IMPACT)).toHaveLength(1);
    expect(engine.playsOf(REVEAL_SHIMMER)).toHaveLength(1);
  });
});

describe('uiSounds: HUD cues', () => {
  it('countdown ticks step up in pitch 3 → 2 → 1, then go on roundStart', () => {
    const { engine, em } = setup();
    for (const value of [3, 2, 1]) em.emit('countdown', { value });
    em.emit('roundStart', { round: 1 });
    const ticks = engine.playsOf(COUNTDOWN_TICK);
    expect(ticks.map((p) => p.opts.rate)).toEqual([COUNTDOWN_RATES[3], COUNTDOWN_RATES[2], COUNTDOWN_RATES[1]]);
    expect(ticks.map((p) => p.opts.rate)).toEqual([1, 1.12, 1.26]);
    expect(ticks.every((p) => p.opts.exactPitch)).toBe(true);
    expect(engine.playsOf(COUNTDOWN_GO)).toHaveLength(1);
  });

  it('the attract duel (gameplay muted) has no countdown', () => {
    const { engine, em } = setup();
    engine.gameplayMuted = true;
    em.emit('countdown', { value: 3 });
    expect(engine.playedIds()).toEqual([]);
  });

  it('the clock ticks each whole second from 10 to 1, alternating variants', () => {
    const { engine, match, run } = setup();
    match.phase = 'fight';
    match.timer = 12;
    run(13, 1 / 60, (dt) => { match.timer = Math.max(0, match.timer - dt); });
    const ticks = engine.playsOf(CLOCK_TICK);
    expect(ticks).toHaveLength(10);
    expect(ticks.map((p) => p.opts.variant)).toEqual([0, 1, 0, 1, 0, 1, 0, 1, 0, 1]);
    // Tick n lands as the timer crosses n.
    expect(ticks[0].t).toBeCloseTo(2, 1);
    expect(ticks[9].t).toBeCloseTo(11, 1);
  });

  it('no clock tick in a gauntlet fight, practice, the attract duel or outside the fight phase', () => {
    for (const tweak of ['single', 'practice', 'muted', 'intro'] as const) {
      const { engine, match, game, run } = setup();
      match.phase = tweak === 'intro' ? 'intro' : 'fight';
      match.single = tweak === 'single';
      game.practice = tweak === 'practice';
      engine.gameplayMuted = tweak === 'muted';
      match.timer = 11;
      run(12, 1 / 30, (dt) => { match.timer = Math.max(0, match.timer - dt); });
      expect([tweak, engine.playsOf(CLOCK_TICK).length]).toEqual([tweak, 0]);
    }
  });

  it('a Blast / Shield / Stun cooldown coming back plays the ready cue', () => {
    const { engine, match, player, run } = setup();
    match.phase = 'fight';
    run(0.1);
    player.cd.blast = 2;
    run(2.5, 1 / 60, (dt) => { player.cd.blast = Math.max(0, player.cd.blast - dt); });
    expect(engine.playsOf('ui_cooldown_ready')).toHaveLength(1);
    // A short cooldown (dodge-like) does not count.
    player.cd.shield = 0.4;
    run(0.6, 1 / 60, (dt) => { player.cd.shield = Math.max(0, player.cd.shield - dt); });
    expect(engine.playsOf('ui_cooldown_ready')).toHaveLength(1);
  });
});

describe('uiSounds ids', () => {
  it('UI_IDS and IDS are manifest ids; UI_IDS are boot-loadable ui/reward/countdown ids', () => {
    const manifest = JSON.parse(readFileSync(new URL('./sound_manifest.json', import.meta.url), 'utf8')) as { sounds: { id: string }[] };
    const known = new Set(manifest.sounds.map((s) => s.id));
    expect(IDS.filter((id) => !known.has(id))).toEqual([]);
    expect(UI_IDS.every((id) => IDS.includes(id))).toBe(true);
    expect(UI_IDS).toEqual(expect.arrayContaining([REVEAL_WHOOSH, REVEAL_IMPACT, REVEAL_SHIMMER, COUNTDOWN_TICK, CLOCK_TICK]));
  });
});

describe('uiSounds: per-frame soak and robustness', () => {
  it('a long fight with steady cooldowns and a paused clock plays nothing', () => {
    const { engine, match, player, run } = setup();
    match.phase = 'fight';
    player.cd.blast = 3;
    run(20, 1 / 60, () => {
      match.timer = 60; // held (Infinity-like) clock: no ticks
    });
    expect(engine.plays).toHaveLength(0);
  });

  it('frame and cues never throw with no player, no cooldowns or no match', () => {
    const { em, ui, game } = setup();
    const g = game as unknown as { player: unknown; match: unknown };
    g.match = { phase: 'fight', single: false, timer: 5 };
    g.player = { alive: true };
    expect(() => ui.frame(1 / 60)).not.toThrow();
    g.player = null;
    g.match = null;
    expect(() => ui.frame(1 / 60)).not.toThrow();
    expect(() => ui.cue('equip')).not.toThrow();
    for (const k of ALL_GAME_EVENTS) expect(() => em.emit(k, {} as never), k).not.toThrow();
  });
});
