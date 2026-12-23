import { resolveManifest } from './resolver.js';
import { sceneReferences, referenceImages } from './library.js';
import { builtIn } from './jugnu.js';

export const productionKey = 'winwin-production/v1';
export const layoutKey = (title) => 'ww-layout-v2/' + title;

export function readBoard(storage) {
  const data = JSON.parse(storage.getItem(productionKey) || '{"templates":[],"episodes":[]}');
  if (!Array.isArray(data?.templates) || !Array.isArray(data?.episodes))
    throw Error('Production data could not be read.');
  return data;
}
export function getLayout(storage, title) {
  const value = JSON.parse(storage.getItem(layoutKey(title)) || storage.getItem('ww-layout') || '{}');
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid layout.');
  return value;
}
// Keep only settings belonging to this shot. Prefix the remapped keys with the target scene index.
export function shotLayout(scene, layout, from, to) {
  const out = {};
  for (const id of ['camera', ...scene.characters]) {
    const v = layout[from + '_' + id];
    if (v !== undefined) out[to + '_' + id] = v;
  }
  return out;
}
export function snapshotLayout(manifest, layout) {
  const out = {};
  manifest.scenes.forEach((s, i) => Object.assign(out, shotLayout(s, layout, i, i)));
  return out;
}
export function captureTemplate(name, manifest, index, layout) {
  const scene = manifest.scenes[index];
  if (!scene || !name.trim()) throw Error('Select a scene and name your template.');
  const ids = [
    scene.background,
    ...scene.characters,
    ...scene.props,
    ...scene.sfx_cues.map((c) => c.id),
    scene.bgm,
  ];
  return {
    name: name.trim(),
    scene,
    layout: shotLayout(scene, layout, index, 0),
    requests: manifest.asset_requests
      .filter((r) => ids.includes(r.id))
      .map(({ id, description }) => ({ id, description })),
    uses: 0,
  };
}
export function appendTemplate(manifest, layout, template, registry, keepLine) {
  const n = manifest.scenes.length;
  const paths = new Set(manifest.scenes.map((s) => s.vo_file.toLowerCase()));
  let i = n + 1,
    path;
  do {
    path = 'audio/vo_' + String(i++).padStart(2, '0') + '.wav';
  } while (paths.has(path));
  const scene = {
    ...template.scene,
    vo_file: path,
    explain_line: keepLine ? template.scene.explain_line : '',
  };
  const known = new Set([
    ...registry.characters,
    ...registry.backgrounds,
    ...registry.essentials,
    ...manifest.asset_requests.map((r) => r.id),
  ]);
  const extras = template.requests.filter((r) => !known.has(r.id));
  const next = {
    ...manifest,
    scenes: [...manifest.scenes, scene],
    asset_requests: [...manifest.asset_requests, ...extras],
  };
  const decisions = Object.fromEntries(manifest.asset_requests.map((r) => [r.id, 'approved']));
  const check = resolveManifest(next, registry, decisions);
  const errors = check.errors.filter((e) => e.code !== 'pending');
  if (errors.length) throw Error(errors[0].message);
  return {
    draft: { text: JSON.stringify(next, null, 2), decisions },
    layout: { ...snapshotLayout(manifest, layout), ...shotLayout(scene, template.layout, 0, n) },
    pending: extras.length,
  };
}
export function inspectStory(manifest, layout, rows) {
  const images = referenceImages(rows);
  const stats = manifest.scenes.map((s, i) => {
    const refs = sceneReferences(s, i, layout);
    const missing = refs.filter((key) => !images.has(key) && !builtIn.includes(key));
    const excluded = [...s.props, s.video_file, s.bgm, ...s.sfx_cues.map((c) => c.id)].filter(Boolean);
    return { missing, excluded, frames: s.durationFrames, vo: s.explain_line.trim() ? s.vo_file : null };
  });
  return {
    stats,
    frames: stats.reduce((n, s) => n + s.frames, 0),
    ready: stats.filter((s) => !s.missing.length).length,
  };
}
export function utilization(registry, rows, episodes, current) {
  const stories = episodes.filter((e) => e.manifest.title !== current?.title).map((e) => e.manifest);
  if (current) stories.push(current);
  const profiles = new Map(rows.map((r) => [r.id, r]));
  const counts = new Map(
    [...registry.characters, ...registry.backgrounds].map((id) => [
      id,
      { id, episodes: 0, scenes: 0, profile: profiles.get(id) },
    ]),
  );
  for (const story of stories) {
    const seen = new Set();
    for (const s of story.scenes)
      for (const id of new Set([s.background, ...s.characters])) {
        const row = counts.get(id);
        if (!row) continue;
        row.scenes++;
        if (!seen.has(id)) row.episodes++;
        seen.add(id);
      }
  }
  return [...counts.values()].sort((a, b) => b.scenes - a.scenes || a.id.localeCompare(b.id));
}

export function commitBoard(storage, previous, next, changes = {}) {
  if (JSON.stringify(readBoard(storage)) !== JSON.stringify(previous))
    throw Error('Production changed in another tab. Reopen Production to refresh.');
  const undo = [];
  try {
    for (const [key, value] of Object.entries({ ...changes, [productionKey]: next })) {
      const old = storage.getItem(key);
      storage.setItem(key, JSON.stringify(value));
      undo.push([key, old]);
    }
  } catch {
    for (const [key, old] of undo.reverse())
      old === null ? storage.removeItem(key) : storage.setItem(key, old);
    throw Error('Could not save production data. Check site storage and available space.');
  }
}
