// The public catalog stays immutable. Local records only extend it with IDs and private profiles.
const groups = ['characters', 'backgrounds', 'essentials'];
const validID = /^(char|bg)_[a-z0-9]+(?:_[a-z0-9]+)*$/;
export const kind = (id) => (id.startsWith('char_') ? 'characters' : 'backgrounds');
export function makeId(name, group) {
  const slug = name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .slice(0, 68)
    .replace(/^_+|_+$/g, '');
  return (
    (group === 'characters' ? 'char_' : 'bg_') +
    (slug ||
      Array.from(name.trim().normalize('NFC'))
        .slice(0, 10)
        .map((c) => 'u' + c.codePointAt(0).toString(16))
        .join('_'))
  );
}
export function blank(id = '') {
  const name = id
    .split('_')
    .slice(1)
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join(' ');
  return {
    id,
    name,
    alias: '',
    notes: '',
    voice: '',
    setting: '',
    light: '',
    archived: false,
    image: '',
    looks: [],
  };
}
export function profile(input) {
  if (!input || typeof input.id !== 'string' || input.id.length > 80 || !validID.test(input.id))
    throw Error('Use char_ or bg_ followed by lowercase English letters, numbers and single underscores.');
  const out = blank(input.id);
  for (const k of Object.keys(out)) {
    if (k === 'looks') {
      out.looks = validateLooks(input.looks === undefined ? [] : input.looks, input.id);
      continue;
    }
    const v = input[k] ?? out[k];
    if (typeof v !== typeof out[k]) throw Error('Invalid field: ' + k);
    if (typeof v === 'string' && v.length > (k === 'notes' ? 1500 : k === 'image' ? 5600000 : 100))
      throw Error(k + ' is too long.');
    out[k] = typeof v === 'string' ? v.trim() : v;
  }
  if (!out.name) throw Error('Enter a display name.');
  if (out.image && !imagePattern.test(out.image))
    throw Error('Only PNG, JPG and WebP references are supported.');
  if (
    !['', 'Indoor', 'Outdoor', 'Mixed'].includes(out.setting) ||
    !['', 'Day', 'Night', 'Dawn', 'Dusk'].includes(out.light)
  )
    throw Error('Invalid environment or lighting.');
  return out;
}
export function restoreRecords(doc) {
  if (doc?.format !== 'winwin-library-1' || !Array.isArray(doc.records))
    throw Error('Choose a WinWin library backup.');
  const rows = doc.records.map(profile);
  if (new Set(rows.map((r) => r.id)).size !== rows.length) throw Error('Duplicate IDs in backup.');
  return rows;
}
export function extendCatalog(seed, records) {
  const out = Object.fromEntries(groups.map((g) => [g, [...seed[g]]]));
  for (const row of records) {
    const list = out[kind(row.id)];
    if (!list.includes(row.id)) list.push(row.id);
  }
  return out;
}
export function editScene(text, index, id, remove = false) {
  const doc = JSON.parse(text),
    scene = doc?.scenes?.[index];
  if (!validID.test(id) || !scene || typeof scene !== 'object' || Array.isArray(scene))
    throw Error('Choose a valid scene.');
  if (kind(id) === 'characters') {
    if (scene.characters === undefined) scene.characters = [];
    if (!Array.isArray(scene.characters)) throw Error('Fix this scene’s characters array in Manifest first.');
    if (remove) {
      scene.characters = scene.characters.filter((v) => v !== id);
      if (scene.speaker === id) scene.speaker = null;
    } else if (!scene.characters.includes(id)) scene.characters.push(id);
  } else scene.background = id;
  return JSON.stringify(doc, null, 2);
}

export function newScene(background, index) {
  return {
    background,
    characters: [],
    props: [],
    explain_line: '',
    vo_file: 'audio/vo_' + String(index + 1).padStart(2, '0') + '.wav',
    sfx_cues: [],
    bgm: null,
    bgm_duck_db: -12,
    durationFrames: 90,
  };
}

export const lookLabel = (look) => [look.expression, look.pose, look.outfit].filter(Boolean).join(' · ');
const imagePattern = /^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/]+={0,2}$/;
function validateLooks(list, id) {
  if (!Array.isArray(list) || (list.length && kind(id) !== 'characters'))
    throw Error('Only character profiles can have looks.');
  const ids = new Set();
  return list.map((item) => {
    if (typeof item?.key !== 'string' || !/^[a-z0-9_-]{1,64}$/.test(item.key) || ids.has(item.key))
      throw Error('Invalid or duplicate look ID.');
    ids.add(item.key);
    if (typeof item.image !== 'string' || item.image.length > 5600000 || !imagePattern.test(item.image))
      throw Error('Choose a PNG, JPG or WebP for each look.');
    const clean = { key: item.key, image: item.image };
    for (const k of ['expression', 'pose', 'outfit']) {
      const value = item[k] ?? '';
      if (typeof value !== 'string' || value.length > 48) throw Error('Invalid ' + k + ' label.');
      clean[k] = value.trim();
    }
    if (!lookLabel(clean)) throw Error('Give each look an expression, pose or outfit label.');
    return clean;
  });
}
export function referenceKey(id, look) {
  return look ? id + ':' + look : id;
}
export function sceneReferences(scene, index, layout) {
  return [
    scene.background,
    ...scene.characters.map((id) => referenceKey(id, layout[index + '_' + id]?.look)),
  ];
}
export function referenceKeys(scenes, layout = {}) {
  return [...new Set(scenes.flatMap((s, i) => sceneReferences(s, i, layout)))];
}
export function renderRecords(rows, keys) {
  const used = new Set(keys);
  return rows.flatMap(({ id, image, looks = [] }) => {
    const selected = looks.filter((l) => used.has(referenceKey(id, l.key)));
    return used.has(id) || selected.length ? [{ id, image: used.has(id) ? image : '', looks: selected }] : [];
  });
}
export function referenceImages(rows) {
  const images = new Map();
  for (const row of rows) {
    if (row.image) images.set(row.id, row.image);
    for (const l of row.looks || []) images.set(referenceKey(row.id, l.key), l.image);
  }
  return images;
}
