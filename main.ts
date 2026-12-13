// Labyrinth of Lanterns — hand-in program (Node 22, standard library only).
//
// The game itself is the static site under game/ (game/index.html plus its
// ES modules under game/src/, no library, no network request). This program
// copies game/ and screenshots/ beside it into /output and writes
// /output/dossier.json with the kit's vendored buildDossier, so the dossier
// the judge reads is exactly the one the gate rebuilds.
//
// Local check:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Play locally: serve game/ with any static server and open it in Chrome.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const repoDir = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

function copyTree(from: string, to: string): void {
  mkdirSync(to, { recursive: true });
  if (existsSync(from)) cpSync(from, to, { recursive: true });
}

if (!existsSync(join(repoDir, 'game', 'index.html'))) {
  console.error('main.ts: game/index.html is missing beside this file');
  process.exit(1);
}
copyTree(join(repoDir, 'game'), join(outputDir, 'game'));
copyTree(join(repoDir, 'screenshots'), join(outputDir, 'screenshots'));

// The scorer's caps: 160 KiB of dossier source text, at most 4 screenshots
// of at most 256 KiB each, game/ within 993 entries and 48 MiB, and no
// game path longer than 1000 UTF-8 bytes.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossier = buildDossier(outputDir, caps);
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  console.log(`dossier.json written (${Buffer.byteLength(dossier)} bytes)`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: dossier refused: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
