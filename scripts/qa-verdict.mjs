/**
 * What a harness run means, given scripts/qa-known-failures.json, so a red nightly run always says
 * something changed (used by scripts/qa-headless.mjs):
 * - `always`: fails every time. It does not turn the run red, but passing does: take it off the list.
 * - `sometimes`: flaky. Neither result turns the run red.
 * - anything else that fails is new, and a listed name the harness no longer has is an error.
 *
 * @param {{ results: { name: string, pass: boolean }[], known: { always: Record<string, string>, sometimes: Record<string, string> }, all: string[] }} run
 *   `all`: every scenario the harness has, not only the ones this run (or shard) played.
 */
export function verdict({ results, known, all }) {
  const failed = results.filter((r) => !r.pass).map((r) => r.name);
  const listed = (name) => name in known.always || name in known.sometimes;
  const fresh = failed.filter((n) => !listed(n));
  const fixed = results.filter((r) => r.pass && r.name in known.always).map((r) => r.name);
  const gone = [...Object.keys(known.always), ...Object.keys(known.sometimes)].filter((n) => !all.includes(n));
  return { ok: results.length > 0 && !fresh.length && !fixed.length && !gone.length, fresh, expected: failed.filter(listed), fixed, gone };
}
