import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { solveLimb, skeleton, suggestGesture } from '../src/rig.js';
import { actions, actorSpec, reuseLayout } from '../src/jugnu.js';
import { newScene } from '../src/library.js';
import { restoreBoard } from '../src/production.js';

const scene = {
  ...newScene('bg_night_camp', 1),
  characters: ['char_lomdi'],
  explain_line: 'नमस्ते!',
  start: 0,
  i: 0,
  durationFrames: 90,
};
const item = { id: 'char_lomdi', x: 150, y: 450, size: 220, action: 'Clap', expression: 'Happy' };
const spec = (values = {}, frame = 26) => actorSpec({ ...item, ...values }, scene, frame, 1, 1);
function check([a, b, c], length) {
  for (const p of [a, c]) assert.ok(Math.abs(Math.hypot(p.x - b.x, p.y - b.y) - length) < 1e-8);
}
test('Hinges keep both links at fixed length even at singular or unreachable targets', () => {
  for (const x of [0, 1, 40, 1e6]) check(solveLimb({ x: 0, y: 0 }, { x, y: 0 }, 20, -1), 20);
  for (const action of actions)
    for (let frame = 0; frame < 90; frame++) {
      for (const { arm, leg } of skeleton(spec({ action }, frame).rig)) {
        check(arm, 56);
        check(leg, 41);
      }
    }
});
test('Shared joints survive face and character changes while raster identities stay separate', () => {
  const a = spec(),
    b = spec({ expression: 'Worried' }),
    c = spec({ id: 'char_bhalu_bhai' });
  for (const other of [b, c]) {
    assert.equal(skeleton(a.rig), skeleton(other.rig));
    assert.notEqual(a.key, other.key);
  }
  assert.equal(a.key, spec({ x: 200 }).key);
  assert.notEqual(a.key, spec({ action: 'Cheer' }).key);
  const [left, right] = skeleton(a.rig);
  assert.ok(right.arm[2].x - left.arm[2].x <= 50);
  assert.deepEqual(skeleton(spec({}, 89).rig), skeleton(spec({ action: 'Idle' }, 89).rig));
});
test('Local suggestions recognize complete words and leave unmatched lines alone', () => {
  for (const line of ['नमस्ते!', 'Namaste, dost', 'Hello there'])
    assert.deepEqual(suggestGesture(line), { action: 'Wave', expression: 'Happy' });
  assert.equal(suggestGesture('ताली बजाओ').action, 'Clap');
  assert.equal(suggestGesture('Kahan ho?').expression, 'Worried');
  assert.equal(suggestGesture('This hill'), null);
});
test('Expressions transfer with layouts and restore only supported values', () => {
  const layout = reuseLayout({ '0_char_lomdi': { ...item } }, scene, { ...scene, i: 1 });
  assert.equal(layout['1_char_lomdi'].expression, 'Happy');
  const registry = JSON.parse(readFileSync(new URL('../public/registry.json', import.meta.url)));
  const saved = { '0_char_lomdi': layout['1_char_lomdi'] };
  const { start, i, ...source } = scene;
  const restore = () =>
    restoreBoard(
      {
        format: 'winwin-production-1',
        episodes: [
          {
            manifest: { title: 'Camp', scenes: [source], asset_requests: [] },
            complete: false,
            layout: saved,
          },
        ],
        templates: [],
      },
      { episodes: [], templates: [] },
      registry,
    );
  assert.equal(restore().next.episodes[0].layout['0_char_lomdi'].expression, 'Happy');
  saved['0_char_lomdi'].expression = 'Unknown';
  assert.throws(restore, /expression/);
});
