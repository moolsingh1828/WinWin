import { resolveManifest } from './resolver.js';
import { sceneReferences, referenceImages } from './library.js';
import { transitions, retime } from './keyframes.js';
import { expressions } from './rig.js';
import { builtIn, actions, cameras } from './jugnu.js';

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
  const ids = sceneAssets(scene);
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
  const path = nextRecording(manifest.scenes);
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
  const distinct = new Set();
  let references = 0,
    uploadedBytes = 0;
  const stats = manifest.scenes.map((s, i) => {
    const refs = sceneReferences(s, i, layout);
    for (const key of refs) {
      if (!images.has(key) && !builtIn.includes(key)) continue;
      references++;
      if (!distinct.has(key) && images.has(key)) uploadedBytes += images.get(key).length;
      distinct.add(key);
    }
    const missing = refs.filter((key) => !images.has(key) && !builtIn.includes(key));
    const excluded = [...s.props, s.video_file, s.bgm, ...s.sfx_cues.map((c) => c.id)].filter(Boolean);
    return { missing, excluded, frames: s.durationFrames, vo: s.explain_line.trim() ? s.vo_file : null };
  });
  return {
    stats,
    reuse: { unique: distinct.size, repeated: references - distinct.size, uploadedBytes },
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

// Preserve each scene's own recording and layout as its position changes.
export function arrange(manifest, layout, index, operation, registry) {
  const order = manifest.scenes.map((scene, source) => ({ scene, source }));
  if (!order[index]) throw Error('Choose a scene.');
  let focus = index;
  if (operation === 'delete') {
    if (order.length === 1) throw Error('Keep at least one scene.');
    order.splice(index, 1);
    focus = Math.min(index, order.length - 1);
  } else if (operation === 'duplicate') {
    const item = order[index];
    const file = nextRecording(manifest.scenes);
    order.splice(index + 1, 0, { source: item.source, scene: { ...item.scene, vo_file: file } });
    focus = index + 1;
  } else {
    const to = operation === 'earlier' ? index - 1 : operation === 'later' ? index + 1 : -1;
    if (!order[to]) throw Error('Cannot move past the end of the sequence.');
    [order[index], order[to]] = [order[to], order[index]];
    focus = to;
  }
  const nextLayout = {};
  const used = new Set();
  order.forEach(({ scene, source }, i) => {
    Object.assign(nextLayout, shotLayout(scene, layout, source, i));
    for (const id of sceneAssets(scene)) used.add(id);
  });
  const next = {
    ...manifest,
    scenes: order.map((o) => o.scene),
    asset_requests: manifest.asset_requests.filter((r) => used.has(r.id)),
  };
  const decisions = Object.fromEntries(next.asset_requests.map((r) => [r.id, 'approved']));
  const checked = resolveManifest(next, registry, decisions);
  if (!checked.valid) throw Error(checked.errors[0].message);
  return { draft: { text: JSON.stringify(checked.manifest, null, 2), decisions }, layout: nextLayout, focus };
}
function sceneAssets(scene) {
  return [
    scene.background,
    ...scene.characters,
    ...scene.props,
    ...scene.sfx_cues.map((c) => c.id),
    scene.bgm,
  ];
}
function nextRecording(scenes) {
  const paths = new Set(scenes.map((s) => s.vo_file.toLowerCase()));
  let i = scenes.length + 1,
    path;
  do {
    path = 'audio/vo_' + String(i++).padStart(2, '0') + '.wav';
  } while (paths.has(path));
  return path;
}

export function restoreBoard(doc, board, registry) {
  if (doc?.format !== 'winwin-production-1' || !Array.isArray(doc.templates) || !Array.isArray(doc.episodes))
    throw Error('Choose a WinWin production backup.');
  function validate(manifest, layout) {
    const result = resolveManifest(manifest, registry);
    const issue = result.errors.find((e) => e.code !== 'pending');
    if (issue) throw Error(issue.message + ' Restore the character library first if an ID is missing.');
    if (!layout || typeof layout !== 'object' || Array.isArray(layout)) throw Error('Invalid layout.');
    const scenes = manifest.scenes;
    if (
      !Array.isArray(manifest.asset_requests) ||
      scenes.some(
        (s) =>
          !Array.isArray(s.characters) ||
          !Array.isArray(s.props) ||
          !Array.isArray(s.sfx_cues) ||
          !Number.isInteger(s.durationFrames) ||
          typeof s.vo_file !== 'string' ||
          typeof s.explain_line !== 'string',
      )
    )
      throw Error('Backup is missing normalized scene fields.');
    const restored = {};
    scenes.forEach((s, i) => {
      const camera = layout[i + '_camera'];
      if (camera !== undefined) {
        if (!cameras.includes(camera)) throw Error('Invalid camera.');
        restored[i + '_camera'] = camera;
      }
      for (const id of s.characters) {
        const key = i + '_' + id;
        const item = layout[key];
        if (item === undefined) continue;
        if (!item || typeof item !== 'object' || Array.isArray(item))
          throw Error('Invalid character layout.');
        const { x, y, size, look, action, expression, keys, keyDuration, transition } = item;
        if (
          !Number.isFinite(x) ||
          x < 0 ||
          x > 540 ||
          !Number.isFinite(y) ||
          y < 0 ||
          y > 960 ||
          !Number.isFinite(size) ||
          size <= 0 ||
          size > 700
        )
          throw Error('Invalid position or size.');
        if (look !== undefined && (typeof look !== 'string' || !/^[a-z0-9_-]{0,64}$/.test(look)))
          throw Error('Invalid look ID.');
        if (expression !== undefined && !expressions.includes(expression))
          throw Error('Invalid facial expression.');
        if (action !== undefined && !actions.includes(action)) throw Error('Invalid character action.');
        if (transition !== undefined && !transitions.includes(transition))
          throw Error('Invalid interpolation.');
        if (
          keyDuration !== undefined &&
          (!Number.isInteger(keyDuration) || keyDuration < 1 || keyDuration > 1080000)
        )
          throw Error('Invalid motion duration.');
        const duration = keyDuration || s.durationFrames;
        const track = retime(keys, duration, duration);
        if (keys !== undefined && (!Array.isArray(keys) || track.length !== keys.length))
          throw Error('Invalid motion track.');
        restored[key] = {
          x,
          y,
          size,
          look,
          action,
          expression,
          keys: track,
          keyDuration: duration,
          transition,
        };
      }
    });
    return restored;
  }
  const next = { episodes: [...board.episodes], templates: [...board.templates] };
  let added = 0,
    skipped = 0;
  for (const e of doc.episodes) {
    const layout = validate(e?.manifest, e?.layout);
    if (next.episodes.some((old) => old.manifest.title === e.manifest.title)) {
      skipped++;
      continue;
    }
    next.episodes.push({ manifest: e.manifest, layout, complete: e.complete === true });
    added++;
  }
  for (const t of doc.templates) {
    if (typeof t?.name !== 'string' || !t.name.trim() || t.name.length > 80 || !Array.isArray(t.requests))
      throw Error('Invalid scene template.');
    const layout = validate({ title: t.name, scenes: [t.scene], asset_requests: t.requests }, t.layout);
    if (next.templates.some((old) => old.name.toLowerCase() === t.name.trim().toLowerCase())) {
      skipped++;
      continue;
    }
    next.templates.push({
      name: t.name.trim(),
      scene: t.scene,
      requests: t.requests,
      layout,
      uses: Number.isSafeInteger(t.uses) && t.uses >= 0 ? t.uses : 0,
    });
    added++;
  }
  return { next, added, skipped };
}
