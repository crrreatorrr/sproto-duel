/**
 * Items from the other games are looks (src/staff/itemLooks.ts). These scenarios play the same fight
 * without one and with each, in every mode, and compare every hash of the sim, the fight's log and
 * every online message: a look that changed one tick, or told the other player anything, fails here.
 */
import type { App } from '../App';
import { CONFIG } from '../config';
import type { Game } from '../core/Game';
import { ONLINE, QUICK } from '../core/rules';
import type { WornLook } from '../hub/sharedItems';
import { FakeArenaServer } from '../net/FakeArenaServer';
import type { IntentFrame } from '../net/intent';
import { OnlineController } from '../net/OnlineController';
import { OnlineSession, type OnlineLobby } from '../net/OnlineSession';
import { OP } from '../net/protocol';
import { captureSnapshot } from '../net/snapshot';
import { ManualScheduler, type NetTransport } from '../net/transport';
import { withSeededRandom, withStashedSave } from './campaignScenarios';
import type { Ctx, QAHarness } from './QAHarness';
import { live, script, ticks } from './simScenarios';

const DT = CONFIG.sim.fixedDt;
const N = CONFIG.net;
const NONE: WornLook = { staff: null, bolt: null };
const LOOKS: [string, WornLook][] = [
  ['the Anchor and static', { staff: 'marina_anchor', bolt: 'static' }],
  ['the Gavel', { staff: 'pb_gavel', bolt: null }],
];

/** Wear `look` as if the hub had said so, with its model loaded, for as long as `fn` runs. */
async function wearing<T>(game: Game, app: App, look: WornLook, fn: () => T | Promise<T>): Promise<T> {
  await Promise.all(['marina_anchor', 'the_gavel'].map((name) => game.assets.loadProp(`models/staffs/look_${name}.glb`)));
  app.items.look = () => look;
  try {
    app.looks.start();
    app.looks.refresh(true);
    return await fn();
  } finally {
    delete (app.items as Partial<typeof app.items>).look;
    app.looks.refresh(true);
  }
}

/** What the player holds and throws: proof that the look was on while the fight ran. */
class Seen {
  readonly bolts = new Set<string>();
  staff = '';

  constructor(private readonly game: Game) {}

  note(): void {
    const p = this.game.player;
    for (const b of this.game.spells.pool.active) if (b.caster === p && b.kind === 'bolt') this.bolts.add(b.color.toString(16));
    const held = p.visual.root.getObjectByName('socket_staff')?.children.map((o) => o.getObjectByProperty('isMesh', true)?.parent?.name ?? '') ?? [];
    this.staff = held.join();
  }
}

/** The player's seat: moves and casts everything, by the tick alone. */
function everything(game: Game): (t: number) => void {
  const it = game.player.intent;
  return (t) => {
    it.move.set(t % 240 < 120 ? 0.7 : -0.7, 0, t % 400 < 200 ? 0.4 : -0.4);
    it.holdBolt = t % 90 < 60;
    if (t % 200 === 70) it.press('blast');
    if (t % 260 === 100) it.press('shield');
    if (t % 330 === 40) it.press('stun');
    if (t % 170 === 20) it.press('dodge');
    if (t % 300 === 0) it.press('ultimate');
  };
}

/** What the fight before leaves on the wizards, and a snapshot would send along: the same for every run. */
function clean(game: Game): void {
  for (const w of [game.player, game.enemy]) {
    w.intent.clear();
    w.intent.facing = 0;
    for (const k of Object.keys(w.intent.presses) as (keyof typeof w.intent.presses)[]) w.intent.presses[k] = 0;
    w.aimPoint.set(0, 0, 0);
    w.dodgeDir.set(0, 0, 1);
    w.jumps = w.landings = 0;
  }
  // Projectiles and tickets are numbered for the whole session, and the numbers are sent along.
  (game.spells.pool as unknown as { nextNetId: number }).nextNetId = 1;
  (game.tickets as unknown as { nextId: number }).nextId = 1;
  // Still on, the ticket clock would run one tick longer.
  game.tickets.enabled = game.lifePacks.enabled = false;
}

/** Same two runs: the first tick at which they differ, or '' when none does. */
function difference(a: readonly string[], b: readonly string[]): string {
  if (a.length !== b.length) return `${a.length} entries against ${b.length}`;
  const at = a.findIndex((x, i) => x !== b[i]);
  if (at < 0) return '';
  let k = 0;
  while (a[at][k] === b[at][k]) k++;
  const near = (x: string) => x.slice(Math.max(0, k - 60), k + 60);
  return `entry ${at}, character ${k}: ${near(a[at])} | ${near(b[at])}`;
}

export function registerItemScenarios(qa: QAHarness, game: Game, app: App): void {
  /** One fight on the sim from a fixed seed: a hash every tenth of a second, and the whole log. */
  const fight = (start: () => void, seconds: number, look: WornLook) => wearing(game, app, look, () => {
    const trace: string[] = [];
    const seen = new Seen(game);
    withStashedSave(app, () => live(game, app, () => {
      clean(game);
      game.simSeed = 4242;
      try {
        start();
      } finally {
        game.simSeed = null;
      }
      const d = game.sim;
      if (!d) return;
      // The staff itself with all its numbers, and what the sim was given.
      trace.push(JSON.stringify([d.world.setup, game.player.staff]));
      const each = everything(game);
      // Local Versus: player 2 stands and fires.
      if (d.world.inputSeats().length > 1) {
        const e = game.enemy;
        game.controllers[1] = {
          kind: 'replay',
          tick() {
            e.intent.facing = Math.PI;
            e.intent.holdBolt = d.world.tick % 50 < 30;
            game.player.chest(e.aimPoint);
          },
        };
      }
      script(game, each);
      ticks(game, seconds * 60, () => {
        if (d.world.tick % 6 === 0) trace.push(`${d.world.tick} ${d.world.hash()}`);
        seen.note();
        return d.over;
      });
      trace.push(d.world.hash(), JSON.stringify(d.log()));
    }));
    return { trace, seen };
  });

  const same = async (c: Ctx, start: () => void, seconds: number) => {
    const plain = await fight(start, seconds, NONE);
    c.expect(plain.trace.length > 60, `the fight did not run: ${plain.trace.length} entries`);
    // Without a look twice over: otherwise a difference below would say nothing about looks.
    const again = await fight(start, seconds, NONE);
    c.expect(difference(plain.trace, again.trace) === '', `the fight is not the same twice, at ${difference(plain.trace, again.trace)}`);
    for (const [name, look] of LOOKS) {
      const worn = await fight(start, seconds, look);
      c.expect(difference(plain.trace, worn.trace) === '', `${name} changed the fight at ${difference(plain.trace, worn.trace)}`);
      c.expect(/look_/.test(worn.seen.staff) && !/look_/.test(plain.seen.staff), `${name}: in the hand ${worn.seen.staff}, without it ${plain.seen.staff}`);
      const recoloured = [...worn.seen.bolts].join() !== [...plain.seen.bolts].join();
      c.expect(plain.seen.bolts.size > 0 && recoloured === (look.bolt !== null), `${name}: bolts ${[...worn.seen.bolts]}, without it ${[...plain.seen.bolts]}`);
    }
    c.note(`${plain.trace.length} entries equal, end hash ${plain.trace[plain.trace.length - 2]}`);
  };

  qa.add('items.same_quick_duel', (c) => same(c, () => app.startMatch(), 400));
  qa.add('items.same_practice', (c) => same(c, () => app.startPractice(), 40));
  qa.add('items.same_versus', (c) => same(c, () => app.startVersus([{ keyboardMouse: true, pad: null }, { keyboardMouse: false, pad: 0 }]), 60));
  qa.add('items.same_boss_fight', (c) => same(c, () => {
    app.campaign.reset();
    app.startBossFight();
  }, 90));

  /**
   * One online duel over a link without jitter, this page as host or guest and wearing `look`:
   * everything it sends. As guest it is sent `stream`, the snapshots of a host.
   */
  const online = (role: 'host' | 'guest', look: WornLook, stream: readonly string[]) => wearing(game, app, look, async () => {
    const clock = new ManualScheduler();
    const server = new FakeArenaServer(clock, { latencyMs: 40 });
    server.nextHostSeat = 0;
    const sent: string[] = [];
    let hostLink: NetTransport | null = null;
    /** The page's own lobby, with a copy of everything that goes out. */
    const tapped = (id: string, mine: boolean): OnlineLobby => {
      const lobby = server.lobby({ userId: id, username: id });
      const quickMatch = lobby.quickMatch.bind(lobby);
      lobby.quickMatch = async () => {
        const link = await quickMatch();
        if (id === 'host') hostLink = link;
        const send = link.send.bind(link);
        if (mine) link.send = (op, data) => { sent.push(`${op} ${data}`); send(op, data); };
        return link;
      };
      return lobby;
    };
    const session = (id: 'host' | 'guest') => new OnlineSession(tapped(id, id === role), {
      scheduler: clock, staff: 'duel_staff_sproto', inputDelayTicks: N.inputDelayTicks, maxInputLagTicks: N.maxInputLagTicks,
      interpDelayMs: N.interpDelayMs, extrapolateMaxMs: N.extrapolateMaxMs, tickMs: DT * 1000, inputEveryTicks: N.snapEveryTicks,
    });
    const host = session('host'), guest = session('guest');
    void host.quickMatch();
    void guest.quickMatch();
    for (let i = 0; i < 60 && (host.state !== 'playing' || guest.state !== 'playing'); i++) {
      await new Promise((r) => setTimeout(r, 0));
      if (host.state === 'accepting') host.accept();
      if (guest.state === 'accepting') guest.accept();
      clock.advance(50);
    }
    const mine = role === 'host' ? host : guest;
    const ctl = new OnlineController(game, app.match, mine, clock);
    const seen = new Seen(game);
    const was = { state: app.state, mode: app.mode, seat: game.controllers[0], tick: game.simTick };
    try {
      app.mode = 'online';
      app.state = 'playing'; // keeps the menu's attract AI off the player
      game.qaMode = false;
      game.simTick = 0;
      // The browser engine runs an online fight: its chance (tickets, scatter) is seeded here.
      withSeededRandom(4242, () => {
        clean(game);
        ctl.begin(mine.start!);
        app.looks.refresh(true);
        if (role === 'host') app.match.startMatch(null, ONLINE);
        else app.match.prepareReplica(ONLINE);
        script(game, everything(game));
        for (let t = 1; t <= 60 * 14; t++) {
          if (role === 'host') guest.queueInput({ tick: t, mx: t % 240 < 120 ? 90 : -90, mz: 40, facing: 0, aim: [0, 120, 0], held: 0, press: t % 30 === 0 ? 1 : 0 } satisfies IntentFrame);
          else if (t % N.snapEveryTicks === 0) {
            const data = stream[t / N.snapEveryTicks - 1];
            if (data) hostLink!.send(OP.SNAPSHOT, data);
          }
          game.input.endFrame();
          game.tick(DT);
          clock.advance(DT * 1000);
          host.update();
          guest.update();
          ctl.frame();
          seen.note();
        }
      });
      // No sim here, so no hash: everything a snapshot of the last tick holds.
      return { sent, seen, end: JSON.stringify(captureSnapshot(game, app.match, 0)) };
    } finally {
      ctl.stop();
      host.leave();
      guest.leave();
      game.controllers[0] = was.seat;
      game.simTick = was.tick;
      game.qaMode = true;
      app.state = was.state;
      app.mode = was.mode;
      app.match.rules = QUICK;
      app.match.phase = 'menu';
      qa.reset();
    }
  });

  qa.add('items.same_online_messages', async (c) => {
    const plain = await online('host', NONE, []);
    const stream = plain.sent.filter((m) => m.startsWith(`${OP.SNAPSHOT} `)).map((m) => m.slice(String(OP.SNAPSHOT).length + 1));
    c.expect(stream.length > 300 && plain.seen.bolts.size > 0, `the host sent ${stream.length} snapshots, bolts ${[...plain.seen.bolts]}`);
    const hostTwice = difference(plain.sent, (await online('host', NONE, [])).sent);
    c.expect(hostTwice === '', `the host does not send the same twice without a look, ${hostTwice}`);
    const asGuest = await online('guest', NONE, stream);
    const guestTwice = difference(asGuest.sent, (await online('guest', NONE, stream)).sent);
    c.expect(guestTwice === '', `the guest does not send the same twice without a look, ${guestTwice}`);
    c.expect(asGuest.sent.length > 300 && asGuest.seen.bolts.size > 0, `the guest sent ${asGuest.sent.length} messages, bolts ${[...asGuest.seen.bolts]}`);
    for (const [name, look] of LOOKS) {
      for (const [role, without] of [['host', plain], ['guest', asGuest]] as const) {
        const worn = await online(role, look, stream);
        c.expect(difference(without.sent, worn.sent) === '', `${role} with ${name} sends something else, ${difference(without.sent, worn.sent)}`);
        c.expect(worn.end === without.end, `${role} with ${name}: another end, ${difference([without.end], [worn.end])}`);
        c.expect(/look_/.test(worn.seen.staff), `${role} with ${name} holds ${worn.seen.staff}`);
        const recoloured = [...worn.seen.bolts].join() !== [...without.seen.bolts].join();
        c.expect(recoloured === (look.bolt !== null), `${role} with ${name}: bolts ${[...worn.seen.bolts]}, without ${[...without.seen.bolts]}`);
      }
    }
    c.note(`host ${plain.sent.length} and guest ${asGuest.sent.length} messages equal`);
  });

  qa.add('items.a_model_that_fails_leaves_the_staff', async (c) => {
    const real = game.assets.instantiateProp.bind(game.assets);
    game.assets.instantiateProp = (path) => (path.includes('look_') ? null : real(path));
    try {
      await wearing(game, app, LOOKS[0][1], () => {
        const seen = new Seen(game);
        seen.note();
        c.expect(app.looks.staffPath === null && seen.staff !== '' && !/look_/.test(seen.staff), `in the hand: "${seen.staff}"`);
        c.expect(game.player.boltLook === 'static', 'the bolts lost their look with it');
      });
    } finally {
      game.assets.instantiateProp = real;
    }
  });
}
