// Builds the 3D model of every venue that has one: npm run venues:build (from frontend/) or
// npm run build (here). Needs Blender; the result is committed, so nothing else does.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { optimize } from './optimize.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const here = fileURLToPath(new URL('./', import.meta.url));

/** BLENDER, then the PATH, then the newest version in the default Windows folder. */
function findBlender() {
  const candidates = [process.env.BLENDER, 'blender'];
  const folder = join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Blender Foundation');
  if (existsSync(folder)) {
    const versions = readdirSync(folder).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
    candidates.push(...versions.map((name) => join(folder, name, 'blender.exe')));
  }
  for (const candidate of candidates.filter(Boolean)) {
    try {
      const version = execFileSync(candidate, ['--version'], { encoding: 'utf8' }).split('\n')[0].trim();
      return { path: candidate, version };
    } catch {
      // Not this one.
    }
  }
  throw new Error('Blender was not found. Install it or set the BLENDER variable to its path.');
}

/** The night palette, read from the design tokens so there is one source for every color. */
function nightColors() {
  const tokens = readFileSync(join(root, 'frontend/src/styles/_tokens.scss'), 'utf8');
  return Object.fromEntries(
    [...tokens.matchAll(/--color-night-([a-z-]+):\s*(#[0-9a-fA-F]{6})/g)].map(([, name, value]) => [name, value]),
  );
}

function runBlender(blender, script, args) {
  const output = execFileSync(
    blender.path,
    ['--background', '--factory-startup', '--python-exit-code', '1', '--python', join(here, 'bpy', script), '--', ...args],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );
  console.log(output.split('\n').filter((line) => /^(VENUE|CHAIR)/.test(line)).join('\n'));
}

const blender = findBlender();
console.log(blender.version);
const venues = JSON.parse(readFileSync(join(root, 'backend/src/main/resources/seed/venues.json'), 'utf8'));
const work = mkdtempSync(join(tmpdir(), 'venues-'));
try {
  const colors = join(work, 'colors.json');
  writeFileSync(colors, JSON.stringify(nightColors()));
  const chairRaw = join(work, 'chair.glb');
  runBlender(blender, 'build_chair.py', [chairRaw]);

  for (const { spec } of venues.filter((venue) => venue.spec.model)) {
    const specFile = join(work, `${spec.model}.json`);
    const raw = join(work, `${spec.model}.glb`);
    writeFileSync(specFile, JSON.stringify(spec));
    runBlender(blender, 'build_venue.py', [specFile, colors, raw]);

    const target = join(root, 'frontend/public/venues', spec.model);
    mkdirSync(target, { recursive: true });
    await optimize(raw, join(target, 'venue.glb'));
    await optimize(chairRaw, join(target, 'chair.glb'));
    const bytes = (name) => statSync(join(target, name)).size;
    const manifest = {
      revision: spec.revision,
      builtWith: blender.version,
      files: { 'venue.glb': bytes('venue.glb'), 'chair.glb': bytes('chair.glb') },
    };
    writeFileSync(join(target, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
    console.log(spec.model, manifest.files);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
