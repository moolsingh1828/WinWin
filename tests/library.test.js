import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { editScene, extendCatalog, makeId, profile, restoreRecords, newScene } from '../src/library.js';
import { resolveManifest, catalogPrompt } from '../src/resolver.js';
const seed = JSON.parse(readFileSync(new URL('../public/registry.json', import.meta.url)));
const actor = profile({ id: 'char_atharv', name: 'Atharv', voice: 'private_voice', alias: 'अथर्व' });
const place = profile({ id: 'bg_classroom', setting: 'Indoor', light: 'Day' });
const catalog = extendCatalog(seed, [actor, place]);
const story = { title: 'School', asset_requests: [], scenes: [newScene(place.id, 0)] };
test('Stable IDs support Hindi names and avoid duplicated seeds', () => {
  assert.equal(makeId('Aarya K', 'characters'), 'char_aarya_k');
  assert.ok(profile({ id: makeId('आर्या', 'characters') }));
  assert.deepEqual(extendCatalog(seed, [{ id: seed.characters[0] }]), seed);
  assert.equal(seed.characters.length, 10);
  assert.equal(seed.backgrounds.length, 6);
});
test('Backup validates every profile and rejects duplicates or unsafe data', () => {
  const restore = (...records) => restoreRecords({ format: 'winwin-library-1', records });
  assert.deepEqual(restore(actor, place), [actor, place]);
  assert.throws(() => restore(actor, actor));
  assert.throws(() => restore(place, { id: '../file' }));
  assert.throws(() => restore({ ...actor, image: 'https://example.org' }));
  assert.throws(() => restore({ ...actor, archived: 'yes' }));
});
test('Rename and archive preserve scene references without exposing metadata', () => {
  const changed = extendCatalog(seed, [{ ...actor, name: 'New Name', archived: true }, place]);
  const text = editScene(JSON.stringify(story), 0, actor.id);
  assert.equal(resolveManifest(text, changed).valid, true);
  assert.equal(resolveManifest(text, seed).valid, false);
  assert.doesNotMatch(catalogPrompt(changed), /New Name|private_voice|अथर्व/);
});
test('Cast changes are idempotent and background changes are scoped', () => {
  let text = JSON.stringify({ ...story, scenes: [...story.scenes, newScene(place.id, 1)] });
  text = editScene(editScene(text, 0, actor.id), 0, actor.id);
  text = editScene(text, 0, seed.backgrounds[0]);
  assert.deepEqual(JSON.parse(text).scenes[0].characters, [actor.id]);
  assert.equal(JSON.parse(text).scenes[1].background, place.id);
  assert.deepEqual(JSON.parse(editScene(text, 0, actor.id, true)).scenes[0].characters, []);
  assert.throws(() => editScene(text, 3, actor.id));
  assert.throws(() => editScene('bad', 0, actor.id));
});
test('Custom catalog retains two-request cap', () => {
  const props = ['prop_a', 'prop_b', 'prop_c'];
  const input = {
    ...story,
    scenes: [{ ...story.scenes[0], props }],
    asset_requests: props.map((id) => ({ id, description: 'test' })),
  };
  assert.ok(resolveManifest(input, catalog).errors.some((e) => e.code === 'cap'));
});

import { referenceImages, referenceKeys, renderRecords } from '../src/library.js';
const happy = { key: 'happy1', expression: 'Happy', image: 'data:image/png;base64,AAAA' };
const wave = { key: 'wave1', pose: 'Waving', outfit: 'नीला', image: 'data:image/png;base64,BBBB' };
test('Old profiles and labelled looks survive backup validation', () => {
  const saved = profile({ ...actor, looks: [happy, wave] });
  const restored = restoreRecords({ format: 'winwin-library-1', records: [saved, { id: 'char_aarya' }] });
  assert.deepEqual(restored[0], saved);
  assert.deepEqual(restored[1].looks, []);
  assert.equal(restored[0].looks[1].outfit, 'नीला');
  assert.deepEqual(extendCatalog(seed, [saved]), extendCatalog(seed, [actor]));
});
test('Invalid looks cannot be imported as local images', () => {
  for (const looks of [
    [happy, happy],
    [{ ...happy, image: 'https://example.org' }],
    [{ ...happy, key: '../../x' }],
    [{ ...happy, expression: '  ' }],
    null,
  ]) {
    assert.throws(() => profile({ ...actor, looks }));
  }
  assert.throws(() => profile({ ...place, looks: [wave] }));
});
test('Render data includes exactly the requested looks, without unused master or voice', () => {
  const scenes = Array.from({ length: 2 }, () => ({ background: place.id, characters: [actor.id] }));
  const row = profile({ ...actor, image: 'data:image/png;base64,CCCC', looks: [happy, wave] });
  const layout = { '0_char_atharv': { look: happy.key }, '1_char_atharv': { look: happy.key } };
  const keys = referenceKeys(scenes, layout);
  assert.deepEqual(keys, [place.id, 'char_atharv:happy1']);
  const records = renderRecords([row], keys);
  assert.equal(records[0].looks.length, 1);
  assert.equal(records[0].image, '');
  assert.equal(records[0].voice, undefined);
  assert.equal(referenceImages(records.map(profile)).get('char_atharv:happy1'), happy.image);
  delete layout['1_char_atharv'];
  assert.equal(renderRecords([row], referenceKeys(scenes, layout))[0].image, row.image);
});
