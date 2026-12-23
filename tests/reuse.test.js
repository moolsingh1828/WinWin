import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { artStore } from '../scripts/art-store.js';
import { assetCache, previewModes, previewFrame } from '../src/reuse.js';
import { actorSpecs, timeline, draftPainter } from '../src/jugnu.js';
import { newScene } from '../src/library.js';
function folder(t) {
  const dir = mkdtempSync(join(tmpdir(), 'ww-reuse-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
const scene = { ...newScene('bg_night_camp', 0), durationFrames: 2, characters: ['char_lomdi'] };
const story = {
  title: 'Lookup',
  asset_requests: [],
  scenes: [scene, { ...scene, explain_line: 'Another caption' }],
};
const shots = timeline(story);
const ctx = {
  createImageData: (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
};
function pixels() {
  const image = ctx.createImageData(4, 4);
  image.data.fill(149);
  return image;
}

test('Pose identity ignores captions and translation but tracks size, orientation, motion, resolution and rig', () => {
  const specs = (shot, actor = {}, scale = 2) => [
    ...actorSpecs(shot, { [shot.i + '_' + shot.characters[0]]: actor }, new Map(), scale),
  ];
  const a = specs(shots[0])[1].key;
  assert.equal(a, specs(shots[1], { x: 400, y: 220 })[1].key);
  assert.notEqual(a, specs(shots[0], { x: 40 })[1].key);
  assert.notEqual(a, specs(shots[0], { size: 200 })[1].key);
  assert.notEqual(a, specs(shots[0], {}, 1)[1].key);
  assert.notEqual(a, specs({ ...shots[0], characters: ['char_bhalu_bhai'] })[1].key);
  const long = { ...shots[0], durationFrames: 40, end: 40 };
  assert.notEqual(specs(long, { action: 'Wave' })[15].key, specs(long)[15].key);
  assert.equal(specs(long, { look: 'alternate' }).length, 0);
  assert.equal([...actorSpecs(long, {}, new Map([['char_lomdi', 'upload']]))].length, 0);
});
test('RAM eviction follows recent usage and respects the byte limit', () => {
  const c = assetCache({ limit: 128 });
  for (const k of ['a', 'b', 'a', 'c', 'b']) c.get(k, ctx, pixels);
  assert.deepEqual(c.stats, { memoryHits: 1, diskHits: 0, built: 4, bytes: 128 });
});
test('Lossless files survive restart, reject stale versions and repair corrupted data', (t) => {
  const dir = folder(t);
  const open = (version) => assetCache({ store: artStore({ dir, version }) });
  open('a').get('fox', ctx, pixels);
  const warm = open('a');
  assert.deepEqual(
    warm.get('fox', ctx, () => assert.fail()),
    pixels(),
  );
  assert.equal(warm.stats.diskHits, 1);
  assert.equal(artStore({ dir, version: 'b' }).has('fox'), false);
  writeFileSync(join(dir, readdirSync(dir)[0]), 'bad');
  const repaired = open('a');
  assert.deepEqual(repaired.get('fox', ctx, pixels), pixels());
  assert.equal(repaired.stats.built, 1);
  assert.deepEqual(
    open('a').get('fox', ctx, () => assert.fail()),
    pixels(),
  );
  const forced = artStore({ dir, version: 'a', refresh: true });
  assert.equal(forced.has('fox'), false);
  forced.write('fox', pixels());
  assert.equal(forced.has('fox'), true);
});
test('A full disk cache degrades to in-memory reuse without creating an entry', (t) => {
  const dir = folder(t),
    store = artStore({ dir, limit: 10 });
  const cache = assetCache({ store });
  cache.get('test', ctx, pixels);
  cache.get('test', ctx, () => assert.fail());
  assert.equal(store.stats.skipped, 1);
  assert.deepEqual(readdirSync(dir), []);
});
test('Proxy playback retains timeline time and steps over fewer drawn frames', () => {
  for (const m of previewModes) assert.equal(previewFrame(11, 2000, m), 71);
  assert.deepEqual(
    previewModes.map((m) => previewFrame(0, 175, m)),
    [3, 4, 5],
  );
});
test('Plan only inspects entries, and preparing twice avoids rerasterization without any videos', async (t) => {
  try {
    await import('@napi-rs/canvas');
  } catch {
    return t.skip('Install optional canvas');
  }
  const cwd = folder(t),
    script = fileURLToPath(new URL('../scripts/render.js', import.meta.url));
  writeFileSync(
    join(cwd, 'render.json'),
    JSON.stringify({
      manifest: story,
      layout: { '0_char_lomdi': { size: 100 }, '1_char_lomdi': { size: 100 } },
      records: [],
    }),
  );
  const run = (flag) => {
    const proc = spawnSync(process.execPath, [script, flag], { cwd, encoding: 'utf8' });
    assert.equal(proc.status, 0, proc.stderr);
    return proc.stdout;
  };
  assert.match(run('--plan'), /missing 2 · repeated 2/);
  assert.ok(!existsSync(join(cwd, 'out')));
  assert.match(run('--prepare-assets'), /built 2 · memory hits 2/);
  assert.match(run('--plan'), /on disk 2 · missing 0/);
  assert.match(run('--prepare-assets'), /built 0 · memory hits 2 · disk hits 2/);
  assert.deepEqual(readdirSync(join(cwd, 'out')), ['character-cache']);
});
test('A camera change that preserves scale can reuse art without changing still pixels', async (t) => {
  let createCanvas;
  try {
    ({ createCanvas } = await import('@napi-rs/canvas'));
  } catch {
    return t.skip('Install optional canvas');
  }
  const create = () => createCanvas(1, 1),
    cache = assetCache();
  function draw(camera, c) {
    const canvas = createCanvas(270, 480);
    draftPainter(canvas, new Map(), { '0_camera': camera }, create, c)(shots[0], 0);
    return canvas.getContext('2d').getImageData(0, 0, 270, 480).data;
  }
  draw('Pan left', cache);
  assert.deepEqual(draw('Pan right', cache), draw('Pan right', undefined));
  assert.equal(cache.stats.memoryHits, 1);
});

import { imagePool } from '../src/reuse.js';
test('Decoded reference pool coalesces concurrent requests, evicts by byte size and retries failures', async () => {
  const calls = [];
  const pool = imagePool(async (key) => {
    calls.push(key);
    if (key === 'bad') throw Error('decode failed');
    return { width: 4, height: 4, key };
  }, 128);
  const [a, b] = await Promise.all([pool.get('a'), pool.get('a')]);
  assert.equal(a, b);
  for (const key of ['b', 'a', 'c', 'b']) await pool.get(key);
  assert.deepEqual(calls, ['a', 'b', 'c', 'b']);
  assert.equal(pool.bytes, 128);
  await assert.rejects(pool.get('bad'));
  await assert.rejects(pool.get('bad'));
  assert.equal(calls.length, 6);
});

import { inspectStory } from '../src/production.js';
test('Production reports shared references separately from missing images and individual looks', () => {
  const image = 'data:image/png;base64,AAAA';
  const rows = [{ id: 'char_lomdi', image, looks: [{ key: 'surprise', image }] }];
  const normal = inspectStory(story, {}, rows);
  assert.deepEqual(normal.reuse, { unique: 2, repeated: 2, uploadedBytes: image.length });
  const changed = inspectStory(story, { '1_char_lomdi': { look: 'surprise' } }, rows);
  assert.equal(changed.reuse.unique, 3);
  assert.equal(changed.reuse.repeated, 1);
  const missing = inspectStory(story, { '1_char_lomdi': { look: 'unknown' } }, rows);
  assert.equal(missing.ready, 1);
  assert.equal(missing.reuse.repeated, 1);
});
