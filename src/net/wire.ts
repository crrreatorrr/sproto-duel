/**
 * Socket message size (DUEL-ON-002). Nakama closes a socket with code 1009 when one message is
 * larger than `socket.max_message_size_bytes`: 4,096 bytes in the hub's dev/QA compose and 8,192 in
 * production. That limit counts the whole frame the hub-sdk writes, which wraps the payload in
 * base64 inside a `match_data_send` envelope, so a 4,096-character log chunk went out as about
 * 5.5 KB and dropped the host at the end of every match. Everything here sizes by encoded bytes.
 */

/** The smallest configured socket limit (dev/QA); production's 8,192 also fits. */
export const SOCKET_LIMIT_BYTES = 4096;

/**
 * Room left for a Nakama match id (`<uuid>.<node>`, 37 + node name) when the real one is not known.
 * Generous on purpose: an id this long still fits.
 */
const MATCH_ID_ALLOWANCE = 128;

const utf8 = new TextEncoder();

/** UTF-8 bytes of `s`. */
export function utf8Bytes(s: string): number {
  return utf8.encode(s).length;
}

/**
 * Bytes of the frame hub-sdk's realtime client sends for `payload` on `opCode`
 * (vendor/hub-sdk/dist/realtime/client.js send: `{"match_data_send":{match_id, op_code, data: base64, reliable: true}}`).
 */
export function wireFrameBytes(opCode: number, payload: string, matchId = 'x'.repeat(MATCH_ID_ALLOWANCE)): number {
  const b64 = 4 * Math.ceil(utf8Bytes(payload) / 3);
  const envelope = JSON.stringify({ match_data_send: { match_id: matchId, op_code: String(opCode), data: '', reliable: true } });
  return utf8Bytes(envelope) + b64;
}

/** Largest payload (UTF-8 bytes) whose frame fits `limit`. */
export function maxPayloadBytes(opCode: number, limit = SOCKET_LIMIT_BYTES): number {
  const overhead = wireFrameBytes(opCode, '');
  return Math.floor((limit - overhead) / 4) * 3;
}

/**
 * Split a log's JSON into OP.LOG payloads `{"c":"<id>:<i>:<n>:<part>"}` (the sim-core chunk format,
 * so DuelSim.joinChunks reassembles them) whose frames each fit `limit`. Sized after JSON escaping:
 * the log JSON's quotes are escaped again inside `c`. Returns the chunk strings (the `c` values).
 */
export function chunkForWire(json: string, id: string, opCode: number, limit = SOCKET_LIMIT_BYTES): string[] {
  const max = maxPayloadBytes(opCode, limit);
  const fits = (c: string) => utf8Bytes(JSON.stringify({ c })) <= max;
  // The header grows with the chunk count's digits: split again until the count is stable.
  let n = 1;
  for (let attempt = 0; attempt < 8; attempt++) {
    const parts = split(json, id, n, fits);
    if (parts.length === n) return parts;
    n = parts.length;
  }
  throw new Error('chunkForWire: chunk count did not settle');
}

function split(json: string, id: string, n: number, fits: (c: string) => boolean): string[] {
  // Every header is sized for the widest index, so a part sized here stays valid for any i < n.
  const widest = id + ':' + (n - 1) + ':' + n + ':';
  if (!fits(widest + json.charAt(0))) throw new Error('chunkForWire: limit too small');
  const bodies: string[] = [];
  let at = 0;
  while (at < json.length || bodies.length === 0) {
    // Longest part from `at` that fits, by binary search on its length.
    let lo = 1, hi = json.length - at;
    if (hi <= 0) {
      bodies.push('');
      break;
    }
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (fits(widest + json.substr(at, mid))) lo = mid;
      else hi = mid - 1;
    }
    bodies.push(json.substr(at, lo));
    at += lo;
  }
  return bodies.map((b, i) => id + ':' + i + ':' + bodies.length + ':' + b);
}
