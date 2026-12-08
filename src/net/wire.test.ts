/**
 * DUEL-ON-002: the host's OP.LOG upload must fit the smallest socket limit (4,096 bytes on the hub's
 * dev/QA stack, 8,192 in production) once hub-sdk has base64-encoded it into a match_data_send frame.
 * A bigger frame gets the host's socket closed (1009) at match end.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import type { Game } from '../core/Game';
import type { Match } from '../core/Match';
import { joinChunks } from '../sim-core';
import { OnlineController } from './OnlineController';
import type { OnlineSession } from './OnlineSession';
import { OP } from './protocol';
import type { Scheduler } from './transport';
import { SOCKET_LIMIT_BYTES, chunkForWire, wireFrameBytes } from './wire';

const golden = (name: string) => JSON.parse(readFileSync(new URL(`../../tests/golden/${name}.json`, import.meta.url), 'utf8')).log as object;
/** A real Nakama match id: `<uuid>.<node>`. */
const MATCH_ID = '6a1f3c2e-9b7d-4e21-a0c4-2f9e8d7b6a51.nakama1';

/** What hub-sdk actually writes on the socket for one send (vendor/hub-sdk/dist/realtime/client.js). */
function frame(op: number, payload: string): string {
  const b64 = Buffer.from(payload, 'utf8').toString('base64');
  return JSON.stringify({ match_data_send: { match_id: MATCH_ID, op_code: String(op), data: b64, reliable: true } });
}

describe('wireFrameBytes', () => {
  it('matches the bytes of the frame the SDK sends', () => {
    for (const payload of ['{}', '{"c":"m1:0:1:abc"}', JSON.stringify({ c: 'x'.repeat(2999) })]) {
      expect(wireFrameBytes(OP.LOG, payload, MATCH_ID)).toBe(Buffer.byteLength(frame(OP.LOG, payload)));
    }
  });
});

describe('OnlineController.sendLog', () => {
  function host(log: object) {
    const sim = { over: true, forfeit: vi.fn(), log: () => log };
    const game = { sim, simSeed: 4242 } as unknown as Game;
    const sent: string[][] = [];
    const session = { isHost: true, seat: 0, sendLog: (chunks: string[]) => sent.push(chunks) } as unknown as OnlineSession;
    const ctl = new OnlineController(game, {} as Match, session, {} as Scheduler);
    ctl.active = true;
    return { ctl, sent };
  }

  for (const name of ['online-busy-vs-calm', 'gauntlet-obama-checkpoints']) {
    it(`every LOG frame of ${name} fits ${SOCKET_LIMIT_BYTES} bytes on the wire and the chunks reassemble`, () => {
      const log = golden(name);
      const { ctl, sent } = host(log);
      ctl.sendLog();
      expect(sent).toHaveLength(1);
      const chunks = sent[0];
      expect(chunks.length).toBeGreaterThan(1);
      for (const c of chunks) expect(Buffer.byteLength(frame(OP.LOG, JSON.stringify({ c })))).toBeLessThanOrEqual(SOCKET_LIMIT_BYTES);
      const back = JSON.parse(joinChunks(chunks)!);
      expect(back.net.guestSeat).toBe(1);
      delete back.net;
      expect(back).toEqual(log);
    });
  }
});

describe('chunkForWire', () => {
  it('sizes after JSON escaping: a quote-heavy log still fits', () => {
    const json = JSON.stringify({ q: '"'.repeat(20_000) });
    const chunks = chunkForWire(json, 'm9', OP.LOG);
    for (const c of chunks) expect(Buffer.byteLength(frame(OP.LOG, JSON.stringify({ c })))).toBeLessThanOrEqual(SOCKET_LIMIT_BYTES);
    expect(joinChunks(chunks)).toBe(json);
  });

  it('keeps a short log in one chunk and handles an empty one', () => {
    expect(chunkForWire('{"a":1}', 'm1', OP.LOG)).toEqual(['m1:0:1:{"a":1}']);
    expect(joinChunks(chunkForWire('', 'm1', OP.LOG))).toBe('');
  });
});
