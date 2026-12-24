import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { taali, taaliScore, blocking, demo, timeline, positions } from '../src/jugnu.js';
import { resolveManifest } from '../src/resolver.js';

test('Jugnu resolves against the seed registry and has three contiguous shots', () => {
  const seed = JSON.parse(readFileSync(new URL('../public/registry.json', import.meta.url)));
  const report = resolveManifest(demo, seed);
  assert.ok(report.valid);
  assert.deepEqual(
    timeline(report.manifest).map((s) => [s.start, s.end]),
    [
      [0, 90],
      [90, 180],
      [180, 300],
    ],
  );
});
test('Dragging a character only changes its own scene', () => {
  const [first, second] = timeline(demo);
  const saved = { '0_char_lomdi': { x: 123, y: 444, size: 245 } };
  assert.equal(positions(first, saved)[0].x, 123);
  assert.equal(positions(second, saved)[0].x, 270);
});
test('Optional local worker encodes the requested frame count', async (t) => {
  try {
    await import('@napi-rs/canvas');
  } catch {
    return t.skip('Install the optional canvas renderer');
  }
  if (['ffmpeg', 'ffprobe'].some((cmd) => spawnSync(cmd, ['-version']).status !== 0))
    return t.skip('Install FFmpeg and ffprobe');
  const cwd = mkdtempSync(join(tmpdir(), 'winwin-'));
  try {
    const manifest = { ...demo, scenes: [{ ...demo.scenes[0], durationFrames: 5 }] };
    const image =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    writeFileSync(
      join(cwd, 'render.json'),
      JSON.stringify({ manifest, records: ['char_lomdi', 'bg_night_camp'].map((id) => ({ id, image })) }),
    );
    const script = fileURLToPath(new URL('../scripts/render.js', import.meta.url));
    const child = spawnSync(process.execPath, [script, 'render.json'], { cwd, encoding: 'utf8' });
    assert.equal(child.status, 0, child.stderr);
    const video = spawnSync('ffprobe', ['-v', 'error', '-of', 'json', '-show_streams', 'out/draft.mp4'], {
      cwd,
      encoding: 'utf8',
    });
    const [stream] = JSON.parse(video.stdout).streams;
    assert.deepEqual(
      [stream.width, stream.height, stream.r_frame_rate, stream.nb_frames],
      [1080, 1920, '30/1', '5'],
    );
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test('Taali uses only existing IDs and the clap hits on frame 192', () => {
  const seed = JSON.parse(readFileSync(new URL('../public/registry.json', import.meta.url)));
  const report = resolveManifest(taali, seed);
  assert.ok(report.valid);
  assert.deepEqual(report.missing_assets, []);
  const frames = timeline(report.manifest).at(-1).end;
  const samples = taaliScore();
  assert.equal(samples.length, frames * 1600);
  assert.equal(blocking(192 / 30).reach, 1);
  assert.equal(blocking(192 / 30).arrival, 1);
  const peak = (a, b) => samples.subarray(1600 * a, 1600 * b).reduce((m, n) => Math.max(m, Math.abs(n)), 0);
  assert.ok(peak(192, 194) > peak(189, 192));
  assert.ok(peak(0, frames) < 1);
});
test('Drafts render the built-in fox and bear without external files', async (t) => {
  let createCanvas;
  try {
    ({ createCanvas } = await import('@napi-rs/canvas'));
  } catch {
    return t.skip('Canvas not installed');
  }
  const { draftPainter } = await import('../src/jugnu.js');
  const scene = timeline(taali)[0];
  const canvas = createCanvas(270, 480);
  const draw = draftPainter(canvas, new Map(), {}, () => createCanvas(1, 1));
  draw({ ...scene, characters: [] }, 0);
  const get = (x) => canvas.getContext('2d').getImageData(x, 225, 30, 40).data;
  const left = get(75),
    right = get(165);
  draw(scene, 0);
  assert.notDeepEqual(get(75), left);
  assert.notDeepEqual(get(165), right);
});

import { cameras, framing, stagePoint, poseAt, reuseLayout } from '../src/jugnu.js';
test('Camera presets preserve full coverage and reversible drag coordinates', () => {
  const scene = timeline(taali)[1];
  for (const mode of cameras)
    for (const frame of [scene.start, scene.start + 31, scene.end - 1]) {
      const camera = framing(scene, frame, { '1_camera': mode });
      const { zoom, dx, dy } = camera;
      assert.ok(dx <= 0 && dx + 540 * zoom >= 540 && dy <= 0 && dy + 960 * zoom >= 960);
      const point = stagePoint({ x: 188 * zoom + dx, y: 624 * zoom + dy }, camera);
      assert.ok(Math.abs(point.x - 188) < 1e-6 && Math.abs(point.y - 624) < 1e-6);
    }
});
test('Walk presets end on the placed character anchor even in a one-frame shot', () => {
  const scene = timeline(taali)[2];
  for (const action of ['Walk left', 'Walk right']) {
    const item = { size: 270, action };
    assert.ok(poseAt(item, scene, scene.start).offset * (action === 'Walk left' ? 1 : -1) > 0);
    assert.ok(poseAt(item, scene, scene.end - 1).offset === 0);
    assert.ok(poseAt(item, { ...scene, durationFrames: 1 }, scene.start).offset === 0);
  }
  assert.ok(poseAt({ size: 220, action: 'Wave' }, scene, scene.start + 22).reach > 0.5);
});
test('Copy previous layout changes only shared actors and camera', () => {
  const [previous, scene] = timeline(taali);
  const layout = {
    '0_camera': 'Pan right',
    '0_char_lomdi': { action: 'Nod', x: 52 },
    '1_char_other': { x: 150 },
  };
  const copy = reuseLayout(layout, previous, { ...scene, characters: ['char_lomdi', 'char_other'] });
  assert.equal(copy['1_camera'], 'Pan right');
  assert.equal(copy['1_char_lomdi'].action, 'Nod');
  assert.equal(copy['1_char_lomdi'].x, 52);
  assert.equal(copy['1_char_other'].x, 150);
  assert.equal(copy['1_char_bhalu_bhai'], undefined);
  assert.equal(layout['1_camera'], undefined);
});

test('Two scenes can show different still references for the same actor', async (t) => {
  let createCanvas;
  try {
    ({ createCanvas } = await import('@napi-rs/canvas'));
  } catch {
    return t.skip('Canvas not installed');
  }
  const { draftPainter } = await import('../src/jugnu.js');
  const colors = new Map();
  for (const color of ['red', 'blue']) {
    const swatch = createCanvas(1, 1),
      g = swatch.getContext('2d');
    g.fillStyle = color;
    g.fillRect(0, 0, 1, 1);
    colors.set('char_lomdi:' + color, swatch);
  }
  const scenes = timeline(demo),
    canvas = createCanvas(270, 480);
  const draw = draftPainter(
    canvas,
    colors,
    { '0_char_lomdi': { look: 'red' }, '1_char_lomdi': { look: 'blue' } },
    () => createCanvas(1, 1),
  );
  const pixel = () => Array.from(canvas.getContext('2d').getImageData(135, 252, 1, 1).data);
  draw(scenes[0], 0);
  assert.deepEqual(pixel(), [255, 0, 0, 255]);
  draw(scenes[1], 90);
  assert.deepEqual(pixel(), [0, 0, 255, 255]);
});
