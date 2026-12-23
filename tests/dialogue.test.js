import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planDialogue, renderBundle } from '../src/dialogue.js';
import { blank } from '../src/library.js';
const registry = JSON.parse(readFileSync(new URL('../public/registry.json', import.meta.url)));
const plan = (text, choices = {}, rows = []) =>
  planDialogue({ title: 'Test', text, background: 'bg_night_camp', choices }, registry, rows);
test('Mixed scripts keep speaker identity, embedded colons, poses and numbered timing', () => {
  const result = plan('Atharv: Namaste!\r\n\nआर्या：कहाँ हो?\nATHARV: At 5:30');
  assert.deepEqual(result.errors, []);
  const [a, b, c] = result.manifest.scenes;
  assert.equal(a.speaker, c.speaker);
  assert.deepEqual(a.characters, b.characters);
  assert.equal(c.explain_line, 'At 5:30');
  assert.equal(c.vo_file, 'audio/vo_03.wav');
  assert.equal(result.layout['0_' + a.speaker].action, 'Wave');
  assert.equal(result.layout['1_' + b.speaker].expression, 'Worried');
  assert.equal(result.frames, a.durationFrames + b.durationFrames + c.durationFrames);
  assert.deepEqual(result.missing, []);
  assert.equal(plan('आर्या: Hi\nAtharv: Hey').manifest.scenes[1].speaker, a.speaker);
});
test('Malformed lines, ambiguous aliases, duplicate roles and unmapped speakers block compilation', () => {
  assert.match(plan('A: Hey\nbad').errors[0], /Line 2/);
  assert.ok(plan('A: Hey\nB: Hi\nC: Hey').errors.length);
  assert.ok(plan('A: Hey\nB: Hi', { a: 'char_lomdi', b: 'char_lomdi' }).errors.length);
  assert.ok(
    plan(
      'A: Hey',
      {},
      registry.characters.slice(0, 2).map((id) => ({ ...blank(id), alias: 'A' })),
    ).errors.length,
  );
});
test('Catalog aliases take priority and only required stills enter the bundle', () => {
  const rows = registry.characters
    .slice(0, 2)
    .map((id, i) => ({ ...blank(id), alias: 'Role' + i, image: 'data:image/png;base64,AAAA' }));
  const r = plan('Role0: Hello!', {}, rows);
  assert.equal(r.manifest.scenes[0].speaker, rows[0].id);
  assert.equal(r.layout['0_' + rows[0].id], undefined);
  assert.deepEqual(
    renderBundle(r, rows).records.map((r) => r.id),
    [rows[0].id],
  );
  assert.deepEqual(plan('Sheru Bhai: Hi').missing, ['char_sheru_bhai']);
});
