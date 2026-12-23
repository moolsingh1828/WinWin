import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { newScene } from '../src/library.js';
import { resolveManifest } from '../src/resolver.js';
import {
  readBoard,
  commitBoard,
  captureTemplate,
  appendTemplate,
  inspectStory,
  utilization,
} from '../src/production.js';
const registry = JSON.parse(readFileSync(new URL('../public/registry.json', import.meta.url)));
const scene = { ...newScene('bg_night_camp', 1), characters: ['char_lomdi'], explain_line: 'Kya hua?' };
const episode = { title: 'Camp', scenes: [scene], asset_requests: [] };
const layout = {
  '0_camera': 'Pan left',
  '0_char_lomdi': { look: 'hat', keys: [{ frame: 12, x: 232, y: 389, size: 250 }] },
  '1_char_tiger_bhai': { x: 5 },
};
test('A template copies its own scene settings with fresh narration and no other shot data', () => {
  const t = captureTemplate('Forest', episode, 0, layout);
  const next = appendTemplate(episode, layout, t, registry, false);
  const saved = JSON.parse(next.draft.text);
  assert.equal(saved.scenes[1].vo_file, 'audio/vo_03.wav');
  assert.equal(saved.scenes[1].explain_line, '');
  assert.equal(next.layout['1_camera'], 'Pan left');
  assert.deepEqual(next.layout['1_char_lomdi'], layout['0_char_lomdi']);
  assert.equal(next.layout['1_char_tiger_bhai'], undefined);
  assert.equal(episode.scenes.length, 1);
});
test('Approval is episode-specific, and adding a third new asset is blocked', () => {
  const req = (id) => ({ id, description: 'test', status: 'approved' });
  const story = (ids) => ({ ...episode, asset_requests: ids.map(req), scenes: [{ ...scene, props: ids }] });
  const template = captureTemplate('Test', story(['prop_new']), 0, {});
  const added = appendTemplate(story(['prop_new2']), {}, template, registry, true);
  const result = resolveManifest(added.draft.text, registry, added.draft.decisions);
  assert.deepEqual(
    result.errors.map((e) => e.code),
    ['pending'],
  );
  assert.equal(result.approved, 1);
  assert.throws(
    () => appendTemplate(story(['prop_new2', 'prop_new3']), {}, template, registry, true),
    /two new assets/,
  );
});
test('Counts deduplicate a working title and flag missing looks even for built-in characters', () => {
  const usage = utilization(registry, [], [{ manifest: episode }], { ...episode, scenes: [scene, scene] });
  const fox = usage.find((r) => r.id === 'char_lomdi');
  assert.equal(fox.scenes, 2);
  assert.equal(fox.episodes, 1);
  assert.equal(inspectStory(episode, {}, []).ready, 1);
  assert.equal(inspectStory(episode, layout, []).ready, 0);
});
test('Interrupted saves restore the working draft and stale board edits fail', () => {
  const m = new Map([['draft', 'original']]);
  const storage = {
    getItem: (k) => m.get(k),
    setItem: (k, v) => {
      if (k === 'broken') throw Error();
      m.set(k, v);
    },
    removeItem: (k) => m.delete(k),
  };
  const empty = readBoard(storage);
  assert.throws(() => commitBoard(storage, empty, empty, { draft: {}, broken: 1 }));
  assert.equal(m.get('draft'), 'original');
  commitBoard(storage, empty, { ...empty, episodes: [episode] });
  assert.throws(() => commitBoard(storage, empty, empty), /another tab/);
});

import { arrange } from '../src/production.js';
test('Reordering and duplicating scenes keeps the right layout, speaker and voice file', () => {
  const second = { ...scene, explain_line: 'Second', speaker: 'char_lomdi', vo_file: 'audio/vo_03.wav' };
  const start = { ...episode, scenes: [scene, second] };
  const moved = arrange(start, layout, 0, 'later', registry);
  const story = JSON.parse(moved.draft.text);
  assert.equal(story.scenes[0].speaker, 'char_lomdi');
  assert.equal(story.scenes[0].vo_file, 'audio/vo_03.wav');
  assert.deepEqual(moved.layout['1_char_lomdi'], layout['0_char_lomdi']);
  const duplicated = arrange(story, moved.layout, 1, 'duplicate', registry);
  assert.equal(JSON.parse(duplicated.draft.text).scenes[2].vo_file, 'audio/vo_04.wav');
  assert.equal(duplicated.layout['2_camera'], 'Pan left');
  assert.deepEqual(duplicated.layout['2_char_lomdi'].keys, layout['0_char_lomdi'].keys);
  assert.throws(() => arrange(episode, layout, 0, 'delete', registry));
});
test('Removing the only use of an approved request leaves no orphan request', () => {
  const story = {
    ...episode,
    asset_requests: [{ id: 'prop_new', description: 'Box', status: 'approved' }],
    scenes: [scene, { ...scene, props: ['prop_new'] }],
  };
  const next = arrange(story, {}, 1, 'delete', registry);
  assert.deepEqual(JSON.parse(next.draft.text).asset_requests, []);
  assert.deepEqual(next.draft.decisions, {});
});
import { restoreBoard } from '../src/production.js';
test('Production backups merge without replacing matching records or importing invalid positions', () => {
  const empty = { episodes: [], templates: [] };
  const settings = {
    '0_char_lomdi': { x: 150, y: 450, size: 220, look: 'coat', keys: [{ frame: 0, x: 1, y: 2, size: 20 }] },
  };
  const doc = {
    format: 'winwin-production-1',
    episodes: [{ manifest: episode, complete: true, layout: settings }],
    templates: [captureTemplate('Night', episode, 0, settings)],
  };
  const first = restoreBoard(doc, empty, registry);
  assert.equal(first.added, 2);
  assert.equal(first.next.episodes[0].layout['0_char_lomdi'].look, 'coat');
  assert.equal(first.next.templates[0].layout['0_char_lomdi'].keys.length, 1);
  assert.equal(restoreBoard(doc, first.next, registry).skipped, 2);
  settings['0_char_lomdi'].size = 1e9;
  assert.throws(() => restoreBoard(doc, empty, registry), /size/);
  assert.deepEqual(empty, { episodes: [], templates: [] });
});
