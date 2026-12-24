import { blank, newScene, referenceKeys, renderRecords } from './library.js';
import { estimateFrames, resolveManifest } from './resolver.js';
import { suggestGesture } from './rig.js';
import { builtIn } from './jugnu.js';
import { inspectStory } from './production.js';

const normalize = (value) => value.trim().normalize().toLowerCase().replace(/\s+/gu, ' ');
const defaults = new Map([
  ['atharv', 'char_bhalu_bhai'],
  ['अथर्व', 'char_bhalu_bhai'],
  ['aarya', 'char_lomdi'],
  ['आर्या', 'char_lomdi'],
]);

export function planDialogue({ title, text, background, choices = {} }, registry, rows = []) {
  const profiles = new Map(rows.map((row) => [row.id, row]));
  const errors = [],
    lines = [],
    speakers = new Map();
  const ids = registry.characters.filter((id) => !profiles.get(id)?.archived);
  const names = ids.map((id) => profiles.get(id) || blank(id));
  if (!title.trim()) errors.push('Enter an episode title.');
  if (!registry.backgrounds.includes(background) || profiles.get(background)?.archived)
    errors.push('Choose an active background.');
  for (const [index, raw] of text.split(/\r?\n/u).entries()) {
    const line = raw.trim();
    if (!line) continue;
    const match = /^([^:：]+)[:：](.+)$/u.exec(line);
    if (!match || !match[2].trim() || !match[1].trim()) {
      errors.push('Line ' + (index + 1) + ' needs a speaker and dialogue, e.g. Aarya: Hello!');
      continue;
    }
    const name = match[1].trim(),
      key = normalize(name);
    if (!speakers.has(key)) {
      const matches = names.filter((p) => [p.name, p.alias, p.id].some((n) => n && normalize(n) === key));
      const selected = Object.hasOwn(choices, key) ? choices[key] : undefined;
      const id = selected !== undefined ? selected : matches.length === 1 ? matches[0].id : '';
      speakers.set(key, {
        key,
        name,
        id,
        ambiguous: matches.length > 1,
        temporary: false,
        auto: !matches.length && selected === undefined,
      });
    }
    lines.push({ speaker: speakers.get(key), line: match[2].trim() });
  }
  if (!lines.length && !errors.length) errors.push('Add a line of dialogue.');
  const cast = [...speakers.values()];
  const taken = new Set(cast.map((c) => c.id).filter(Boolean));
  const order = [...cast].sort(
    (a, b) => Number(defaults.has(b.key)) - Number(defaults.has(a.key)) || a.key.localeCompare(b.key, 'en'),
  );
  for (const c of order) {
    if (c.auto) {
      const preferred = defaults.get(c.key);
      const candidates = preferred ? [preferred] : ['char_lomdi', 'char_bhalu_bhai'];
      c.id = candidates.find((id) => ids.includes(id) && !taken.has(id) && !profiles.get(id)?.image) || '';
      c.temporary = !!c.id;
      if (c.id) taken.add(c.id);
    }
    if (!ids.includes(c.id)) errors.push('Choose a character for ' + c.name + '.');
  }
  if (cast.filter((c) => c.id).length !== taken.size)
    errors.push('Assign a different character to each speaker.');
  const result = { errors, cast, names };
  if (errors.length) return result;
  // Keep pronunciation tied to the script role, even after a manual cast change.
  // Repeated identical lines are distinguished by occurrence within that role.
  const occurrences = new Map();
  const lineKeys = lines.map(({ speaker, line }) => {
    const key = JSON.stringify([speaker.key, line.normalize()]);
    const index = occurrences.get(key) || 0;
    occurrences.set(key, index + 1);
    return JSON.stringify([key, index]);
  });
  const layout = {};
  const scenes = lines.map(({ speaker, line }, i) => {
    const id = speaker.id;
    // Keep conversation partners on consistent sides across alternating shots.
    const partner = lines[i + 1]?.speaker.id !== id ? lines[i + 1]?.speaker.id : null;
    const other = partner || (lines[i - 1]?.speaker.id !== id ? lines[i - 1]?.speaker.id : null);
    const characters = cast.map((c) => c.id).filter((k) => k === id || k === other || cast.length === 2);
    layout[i + '_camera'] = i === 0 ? 'Gentle drift' : line.endsWith('?') ? 'Push in' : 'Locked';
    if (builtIn.includes(id) && !profiles.get(id)?.image) {
      const pose = suggestGesture(line) || { action: 'Nod', expression: 'Neutral' };
      layout[i + '_' + id] = {
        x: (540 * (characters.indexOf(id) + 1)) / (characters.length + 1),
        y: 504,
        size: Math.min(390, 495 / characters.length),
        ...pose,
      };
    }
    return {
      ...newScene(background, i),
      characters,
      speaker: id,
      explain_line: line,
      durationFrames: estimateFrames(line),
    };
  });
  const check = resolveManifest({ title: title.trim(), scenes, asset_requests: [] }, registry);
  if (!check.valid) return { ...result, errors: check.errors.map((e) => e.message) };
  const manifest = check.manifest;
  const { frames, stats } = inspectStory(manifest, layout, rows);
  return {
    ...result,
    manifest,
    layout,
    lineKeys,
    frames,
    missing: [...new Set(stats.flatMap((s) => s.missing))],
  };
}
export function renderBundle({ manifest, layout, lineKeys }, rows, readings = {}) {
  const bundle = { manifest, layout, records: renderRecords(rows, referenceKeys(manifest.scenes, layout)) };
  const spoken = lineKeys?.map((key) => readings[key]?.trim() || null);
  if (spoken?.some(Boolean)) bundle.spoken = spoken;
  return bundle;
}
