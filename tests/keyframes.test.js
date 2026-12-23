import test from 'node:test';
import assert from 'node:assert/strict';
import { moveKey, putKey, sampleTrack, retime } from '../src/keyframes.js';
import { positions, reuseLayout, draftPainter } from '../src/jugnu.js';
const keys = [
  { frame: 0, x: 100, y: 250, size: 80 },
  { frame: 40, x: 300, y: 450, size: 160 },
];
const item = { keys, transition: 'Linear', keyDuration: 41, look: 'coat' };
const layout = { '0_char_a': item };
const shot = { i: 0, start: 50, durationFrames: 41, characters: ['char_a'], explain_line: '' };
test('Interpolation uses scene-local time and holds endpoints', () => {
  const [p] = positions(shot, layout, 60);
  assert.deepEqual([p.x, p.y, p.size], [150, 300, 100]);
  assert.equal(sampleTrack({ ...item, transition: 'Smooth' }, 10).x, 131.25);
  assert.equal(sampleTrack({ ...item, transition: 'Hold' }, 39).x, 100);
  assert.equal(sampleTrack({ ...item, transition: 'Hold' }, 40).x, 300);
  assert.equal(sampleTrack(item, -1).x, 100);
  assert.equal(sampleTrack(item, 100).x, 300);
});
test('Editing or retiming a marker leaves its neighbors intact', () => {
  const updated = putKey({ ...item, ...keys[0] }, 20, { x: 128 });
  assert.equal(moveKey(updated, 20, 99, 41)[1].frame, 39);
  assert.equal(moveKey(updated, 20, -1, 41)[1].frame, 1);
  assert.equal(putKey({ ...item, keys: updated }, 20, keys[0]).length, 3);
  assert.equal(updated[1].frame, 20);
  assert.equal(item.keys.length, 2);
});
test('Copies resize the track, preserve nearby keys and keep the scene look', () => {
  const next = { ...shot, i: 1, start: 91, durationFrames: 11 };
  const copy = reuseLayout(layout, shot, next);
  assert.equal(copy['1_char_a'].look, 'coat');
  assert.equal(positions(next, copy, 96)[0].x, 200);
  const close = [keys[0], { ...keys[0], frame: 1 }, keys[1]];
  assert.deepEqual(
    retime(close, 41, 6).map((k) => k.frame),
    [0, 1, 5],
  );
  assert.deepEqual(
    retime(close, 41, 2).map((k) => k.x),
    [100, 300],
  );
  assert.deepEqual(
    retime(close, 41, 1).map((k) => k.x),
    [100],
  );
});
test('The still-frame painter uses the interpolated position and size', async (t) => {
  let createCanvas;
  try {
    ({ createCanvas } = await import('@napi-rs/canvas'));
  } catch {
    return t.skip('Canvas unavailable');
  }
  const canvas = createCanvas(540, 960),
    swatch = createCanvas(1, 1);
  const g = swatch.getContext('2d');
  g.fillStyle = 'red';
  g.fillRect(0, 0, 1, 1);
  draftPainter(canvas, new Map([['char_a:coat', swatch]]), layout)(shot, 70);
  const red = (x) => canvas.getContext('2d').getImageData(x, 350, 1, 1).data[0] === 255;
  assert.equal(red(200), true);
  assert.equal(red(255), true);
  assert.equal(red(266), false);
  assert.equal(red(100), false);
});
