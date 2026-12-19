// Monsoon Kite — Spice Route Flight: the hand-in program (Node 22, standard
// library only). The game is the game/ folder beside this file: plain static
// files a desktop browser plays offline, no build step and no network. This
// program copies game/ and screenshots/ into /output and writes
// /output/dossier.json with the vendored make.fun library, so the dossier
// the judge reads is exactly the one the gate rebuilds.
//
// Run it the way the grader does, with MAKEFUN_OUTPUT_DIR standing in for
// /output outside the container:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Play it locally with `node serve.ts`, then open the printed address.
// Output is deterministic: copying files and building the dossier involve
// no clock and no randomness, so two runs write byte-identical trees.

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps: dossier text budget, at most 4 screenshots of at most
// 256 KiB each, and room for game/ inside /output's own entry limit.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  const shots = readdirSync(join(out, 'screenshots')).filter((n) => !n.startsWith('.')).sort();
  console.log(`Monsoon Kite handed in: game/ + ${shots.length} screenshots (${shots.join(', ')})`);
  console.log(`dossier.json: ${Buffer.byteLength(dossier)} bytes`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // Name the likely culprits before giving up: oversized screenshots are
  // the usual refusal, and the message from buildDossier says the rest.
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  const shotsDir = join(out, 'screenshots');
  if (existsSync(shotsDir)) {
    for (const name of readdirSync(shotsDir).sort()) {
      const bytes = statSync(join(shotsDir, name)).size;
      if (bytes > 262144) console.error(`  screenshots/${name} is ${bytes} bytes (max 262144)`);
    }
  }
  process.exitCode = 1;
}
