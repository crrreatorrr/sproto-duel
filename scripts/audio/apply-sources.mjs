#!/usr/bin/env node
// Fill each generated sound's `source` block (and music bar counts) in src/audio/sound_manifest.json
// from the generation records: docs/audio/generations.jsonl (every paid take), docs/audio/music_picks.json
// (the chosen music take and its loop length) and docs/audio/sfx_picks.json (chosen SFX takes, when present).
// Sounds whose files exist on disk keep status "new"; the rest are reported as missing.
//
//   node scripts/audio/apply-sources.mjs [--check]
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');
const read = (p) => (fs.existsSync(path.join(root, p)) ? fs.readFileSync(path.join(root, p), 'utf8') : null);
const manifestPath = 'src/audio/sound_manifest.json';
const manifest = JSON.parse(read(manifestPath));
const gens = (read('docs/audio/generations.jsonl') ?? '').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const musicPicks = JSON.parse(read('docs/audio/music_picks.json') ?? '{"picks":{}}').picks ?? {};
const sfxPicks = JSON.parse(read('docs/audio/sfx_picks.json') ?? '{"picks":{}}').picks ?? {};
const prompts = JSON.parse(read('docs/audio/prompts.json') ?? '{"groups":[]}');
const musicPrompts = JSON.parse(read('docs/audio/prompts_music.json') ?? '{"entries":[]}').entries;
const promptOf = new Map();
for (const g of prompts.groups) for (const e of g.entries) promptOf.set(`${e.id}#${e.variant ?? 1}`, e);
for (const e of musicPrompts) promptOf.set(`${e.id}#1`, { ...e, model_id: 'eleven_music_v2_5' });

const flow = gens[0]?.flow ?? null;
let filled = 0;
const missing = [];
for (const s of manifest.sounds) {
  const onDisk = s.files.filter((f) => fs.existsSync(path.join(root, 'public/assets', f)));
  if (onDisk.length < s.files.length) missing.push(`${s.id} (${onDisk.length}/${s.files.length} files)`);
  const variants = [];
  for (let v = 1; v <= (s.variants ?? 1); v++) {
    const pick = s.id.startsWith('mus_') ? musicPicks[s.id] : sfxPicks[`${s.id}#${v}`] ?? sfxPicks[s.id];
    const gen = pick ? gens.find((g) => g.generation === pick.generation) : gens.find((g) => g.id === s.id && (g.variant ?? (typeof g.take === "number" ? g.take : 1)) === v);
    if (!gen) continue;
    const p = promptOf.get(`${s.id}#${v}`) ?? promptOf.get(`${s.id}#1`);
    variants.push({
      variant: v,
      generation_id: gen.generation,
      node_id: gen.node ?? null,
      credits: gens.filter((g) => g.id === s.id && (g.variant ?? (typeof g.take === "number" ? g.take : 1)) === v).reduce((a, g) => a + g.credits, 0),
      prompt: p?.prompt ?? null,
      settings: p?.model_parameters ?? null,
    });
    if (s.id.startsWith('mus_') && pick?.loop_bars) s.music = { ...(s.music ?? {}), bars: pick.loop_bars };
  }
  if (!variants.length) continue;
  const first = variants[0];
  s.source = {
    generator: 'elevenlabs',
    model: gen0Model(s.id),
    prompt: first.prompt,
    settings: first.settings,
    flow_id: flow,
    generation_id: first.generation_id,
    credits: Math.round(variants.reduce((a, v) => a + v.credits, 0) * 100) / 100,
    ...(variants.length > 1 ? { variants } : {}),
  };
  filled++;
}
function gen0Model(id) {
  const g = gens.find((x) => x.id === id);
  return g?.model ?? (id.startsWith('mus_') ? 'eleven_music_v2_5' : 'eleven_text_to_sound_v3');
}

if (!process.argv.includes('--check')) fs.writeFileSync(path.join(root, manifestPath), JSON.stringify(manifest, null, 2) + '\n');
console.log(JSON.stringify({ sounds: manifest.sounds.length, withSource: filled, missingFiles: missing.length, missing: missing.slice(0, 400) }, null, 1));
