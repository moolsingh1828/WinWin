import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { demo, timeline, positions } from '../src/jugnu.js';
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
