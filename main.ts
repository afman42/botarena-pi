import { cpSync, existsSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

const root = dirname(fileURLToPath(import.meta.url));
const output = resolve(process.env.MAKEFUN_OUTPUT_DIR || '/output');
try {
  mkdirSync(output, { recursive: true });
  const actual = realpathSync(output);
  for (const name of ['game', 'screenshots']) {
    const source = resolve(root, name);
    if (actual === source || actual.startsWith(source + sep) || source.startsWith(actual + sep)) {
      throw new Error('Output directory must not overlap game/ or screenshots/.');
    }
  }
  for (const name of ['game', 'screenshots']) {
    if (existsSync(resolve(root, name))) cpSync(resolve(root, name), resolve(output, name), { recursive: true });
  }
  const dossier = buildDossier(output, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  });
  writeFileSync(resolve(output, 'dossier.json'), dossier);
  console.log(`Packaged BotArena: ${output}`);
} catch (error) {
  if (error instanceof DossierError) console.error(error.message);
  else console.error(`Packaging failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
