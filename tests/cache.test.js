import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildScenes, planScenes, signatures } from '../scripts/cache.js';
import { newScene } from '../src/library.js';
const a = { ...newScene('bg_night_camp', 0), characters: ['char_lomdi'] };
const b = { ...newScene('bg_night_camp', 1), characters: ['char_bhalu_bhai'] };
const story = { title: 'Test', asset_requests: [], scenes: [a, b, { ...a, vo_file: 'audio/vo_03.wav' }] };
const sources = new Map();
function folder(t) {
  const dir = mkdtempSync(join(tmpdir(), 'winwin-cache-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
test('Changing one reference or camera invalidates only affected shots', () => {
  const original = signatures(story, {}, sources, 'v1');
  assert.equal(original[0], original[2]);
  const changed = signatures(story, {}, new Map([['char_bhalu_bhai', 'different']]), 'v1');
  assert.equal(changed[0], original[0]);
  assert.notEqual(changed[1], original[1]);
  const moved = signatures(story, { '0_camera': 'Push in' }, sources, 'v1');
  assert.notEqual(moved[0], original[0]);
  assert.equal(moved[2], original[2]);
  assert.notEqual(signatures(story, {}, sources, 'v2')[0], original[0]);
  assert.throws(() => signatures(story, { '0_char_lomdi': { look: 'missing' } }, sources, 'v1'), /Missing/);
});
test('Dry planning never encodes, creates directories or duplicates identical work', (t) => {
  const cwd = folder(t);
  writeFileSync(join(cwd, 'render.json'), JSON.stringify({ manifest: story, records: [] }));
  const result = spawnSync(
    process.execPath,
    [fileURLToPath(new URL('../scripts/render.js', import.meta.url)), '--plan'],
    { cwd, encoding: 'utf8' },
  );
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /repeat scene 1/);
  assert.match(result.stdout, /rendering 180/);
  assert.deepEqual(readdirSync(cwd), ['render.json']);
});
test('Cache integrity and recovery with in-memory stand-ins for encoded scene bytes', async (t) => {
  const dir = folder(t);
  const plan = () => planScenes(story, {}, sources, 'v1', { dir });
  const first = await plan();
  const calls = [];
  // Use plain text test fixtures only. No video encoder is started.
  await buildScenes(first, async (i, path) => {
    calls.push(i);
    writeFileSync(path, 'fixture ' + i);
  });
  assert.deepEqual(calls, [0, 1]);
  assert.deepEqual(
    (await plan()).map((p) => p.action),
    ['reuse', 'reuse', 'repeat'],
  );
  writeFileSync(first[1].file, 'damaged');
  assert.deepEqual(
    (await plan()).map((p) => p.action),
    ['reuse', 'build', 'repeat'],
  );
  await assert.rejects(
    buildScenes(await plan(), async (i, path) => {
      writeFileSync(path, 'partial');
      throw Error('interrupted');
    }),
  );
  assert.ok(existsSync(first[0].file));
  assert.equal(
    readdirSync(dir).some((name) => name.includes('.tmp.')),
    false,
  );
  assert.equal((await plan())[1].action, 'build');
});
