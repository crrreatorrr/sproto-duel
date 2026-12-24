#!/usr/bin/env node
/**
 * The production build (`npm run build`, after the typecheck): the client bundle, the check that it
 * ships no debug code, the server sim, and the hub's check file (docs/DUEL-CHECK.md), all in a
 * staging folder that replaces dist/ only once every step has passed. dist/duel-sim.server.js is
 * tracked in git and `vite build` empties its output folder, so building straight into dist/ left
 * that file deleted when a later step failed.
 * A build given VITE_NAKAMA_SERVER_KEY is a release, so it also fails if it holds a dev credential.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { build, loadEnv } from 'vite';
import { buildBundle } from './build-server-sim.mjs';
import { writeCheck } from './build-check.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
// Ignored by git, vitest and the dev server's watcher (vite.config.ts).
const STAGE = path.join(ROOT, '.qa-build', `dist-${process.pid}`);
const OLD = `${STAGE}-old`;

// What the hub's deploy/scripts/check-dist-secrets.sh refuses in a release (its DEV_VALUES).
const DEV_VALUES = ['defaultkey', 'localdb', 'localhttpkey', 'defaulthttpkey', 'defaultencryptionkey',
  'defaultrefreshencryptionkey', 'dev-ticket-hmac-key', 'dev-recovery-pepper', 'dev-audit-key'];

function assertNoDevValues(dir) {
  const hits = [];
  for (const entry of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = path.join(entry.parentPath, entry.name);
    const data = fs.readFileSync(file);
    const found = DEV_VALUES.filter((value) => data.includes(value));
    if (found.length) hits.push(`${path.relative(dir, file)} contains ${found.join(', ')}`);
  }
  if (hits.length) {
    throw new Error('This build was given a server key but holds dev credentials, which the hub refuses. ' +
      `For local play, build without VITE_NAKAMA_SERVER_KEY.\n${hits.join('\n')}`);
  }
}

process.chdir(ROOT);
try {
  // First, so the client names this build in its fight logs (vite.config.ts duelSimVersion).
  const { version, text } = await buildBundle();
  process.env.DUEL_SIM_VERSION = version;
  await build({ build: { outDir: STAGE, emptyOutDir: true } });
  await writeCheck(STAGE, version);
  execFileSync(process.execPath, [path.join(ROOT, 'scripts/check-prod-debug.mjs'), STAGE], { stdio: 'inherit' });
  fs.writeFileSync(path.join(STAGE, 'duel-sim.server.js'), text);
  // Read as Vite reads it: the environment, then .env files.
  if (loadEnv('production', ROOT, 'VITE_').VITE_NAKAMA_SERVER_KEY) assertNoDevValues(STAGE);

  const had = fs.existsSync(DIST);
  if (had) fs.renameSync(DIST, OLD);
  try {
    fs.renameSync(STAGE, DIST);
  } catch (err) {
    if (had) fs.renameSync(OLD, DIST);
    throw err;
  }
  console.log(`dist/ built (server sim ${version})`);
} catch (err) {
  // A failed check has already said why.
  if (typeof err?.status !== 'number') console.error(err);
  console.error('Build failed: dist/ is unchanged.');
  process.exitCode = 1;
} finally {
  for (const dir of [STAGE, OLD]) fs.rmSync(dir, { recursive: true, force: true });
}
