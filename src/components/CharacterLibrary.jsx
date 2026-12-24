import React, { useEffect, useState, useRef } from 'react';
import { lookLabel, blank, profile, makeId, kind, restoreRecords, editScene, newScene } from '../library.js';

const DB = 'winwin-catalog-v1';
function transact(db, batch, insert = false) {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('assets', batch ? 'readwrite' : 'readonly');
    const store = transaction.objectStore('assets');
    if (batch) for (const row of batch) insert ? store.add(row) : store.put(row);
    const result = store.getAll();
    transaction.oncomplete = () => resolve(result.result);
    transaction.onabort = () =>
      reject(
        Error(
          transaction.error?.name === 'ConstraintError'
            ? 'This ID already exists. Reload and choose another.'
            : 'Storage failed. Check browser space and permissions.',
        ),
      );
  });
}
export function useLibrary() {
  const [rows, setRows] = useState([]),
    [status, setStatus] = useState('Loading');
  const db = useRef(null);
  useEffect(() => {
    let closed = false;
    const fail = () => {
      if (!closed) setStatus('Unavailable');
    };
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore('assets', { keyPath: 'id' });
      req.onblocked = req.onerror = fail;
      req.onsuccess = async () => {
        if (closed) {
          req.result.close();
          return;
        }
        db.current = req.result;
        db.current.onversionchange = () => {
          db.current.close();
          fail();
        };
        try {
          const records = await transact(req.result);
          if (!closed) {
            setRows(records.map(profile));
            setStatus('Ready');
          }
        } catch {
          fail();
        }
      };
    } catch {
      fail();
    }
    return () => {
      closed = true;
      db.current?.close();
    };
  }, []);
  async function commit(batch, insert = false) {
    if (status !== 'Ready') throw Error('Device storage unavailable. Reopen with site storage enabled.');
    const records = await transact(db.current, batch.map(profile), insert);
    setRows(records.map(profile));
  }
  return { rows, commit, status };
}
const palette = [
  ['#534234', '#ffce9a'],
  ['#303c52', '#b7d8ff'],
  ['#254c40', '#9ee9c3'],
  ['#493852', '#eabdfa'],
  ['#4c343e', '#ffc1c7'],
];
function Portrait({ item, small = false }) {
  const [bg, color] = palette[Array.from(item.id).reduce((n, c) => n + c.charCodeAt(0), 0) % palette.length];
  return (
    <div
      className={'ww-art ' + (small ? 'mini' : '')}
      style={{ background: 'linear-gradient(135deg,' + bg + ',#111719)', color }}
    >
      {item.image ? (
        <img loading={small ? 'lazy' : 'eager'} src={item.image} alt={item.name + ' reference'} />
      ) : (
        <>
          <strong>
            {item.name
              .split(/\s+/)
              .slice(0, 2)
              .map((w) => Array.from(w)[0])
              .join('')
              .toUpperCase() || '+'}
          </strong>
          {!small && <small>No reference yet</small>}
        </>
      )}
    </div>
  );
}
async function imageCheck(data) {
  if (!data) return;
  const img = new Image();
  img.src = data;
  try {
    await img.decode();
  } catch {
    throw Error('This image could not be decoded.');
  }
  if (img.naturalWidth * img.naturalHeight > 16000000) throw Error('Use an image up to 16 megapixels.');
}
async function readImage(file) {
  if (!file || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 4 * 1024 * 1024)
    throw Error('Choose a PNG, JPG or WebP up to 4 MB.');
  const url = await new Promise((ok, fail) => {
    const r = new FileReader();
    r.onload = () => ok(r.result);
    r.onerror = () => fail(Error('Cannot read file.'));
    r.readAsDataURL(file);
  });
  await imageCheck(url);
  return url;
}
function saveImage(item) {
  const a = document.createElement('a');
  a.href = item.image;
  a.download = item.id + '.' + item.image.split(/[;/]/)[1].replace('jpeg', 'jpg');
  a.click();
}
const styles = `
.ww-library{display:grid;grid-template-columns: minmax(0,1.5fr) minmax(310px,1fr);gap:18px;align-items:start}
.ww-art{display:flex;align-items:center;justify-content:center;position:relative;border-radius:13px;height:190px;overflow:hidden}
.ww-art img{width:100%;height:100%;object-fit:contain}
.ww-art.mini{height:50px;width:50px;flex:none;border-radius:11px}
.ww-art strong{font-size:46px;letter-spacing:-2px}
.ww-art.mini strong{font-size:18px;letter-spacing:-.4px}
.ww-art small{position:absolute;bottom:16px;font-size:12px}
.ww-grid{display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(min(245px,100%),1fr));margin-top:14px}
button.ww-tile{display:flex;align-items:center;gap:12px;text-align:left;padding:12px;min-width:0;background:#111719;border:1px solid #303a3d;border-radius:13px}
.ww-tile[aria-pressed=true]{background:#1e2c22;border-color:#b9ea6c}
.ww-tile code{display:block;overflow-wrap:anywhere;color:#9ba8ae;font-weight:400;font-size:11px;margin-top:3px}
.ww-library .ww-edit{position:sticky;top:12px}
.ww-edit input,.ww-edit select,.ww-edit textarea{margin-top:4px}
.ww-form{display:grid;gap:13px}
.ww-form label{display:block}
.ww-form input:disabled{opacity:.7}
.ww-form input[type=file]{font-size:12px}
.ww-search{display:grid;grid-template-columns:1fr 145px;gap:10px;margin:12px 0}
@media(max-width:960px){.ww-library{grid-template-columns:minmax(0,1fr)}.ww-library .ww-edit{position:static}.ww-grid{max-height:297px;overflow:auto}.ww-search{grid-template-columns:1fr}}
`;
export default function CharacterLibrary({
  group,
  registry,
  library,
  download,
  text,
  replace,
  requested,
  goManifest,
  guard,
}) {
  const { rows, status, commit } = library,
    people = group === 'characters',
    noun = people ? 'character' : 'background';
  const ids = registry[group],
    byId = new Map(rows.map((r) => [r.id, r]));
  const all = ids.map((id) => byId.get(id) || blank(id));
  const [selected, select] = useState(ids[0]),
    [form, setForm] = useState(() => byId.get(ids[0]) || blank(ids[0]));
  const [search, query] = useState(''),
    [filter, setFilter] = useState('Active'),
    [index, setIndex] = useState(0);
  const [message, notify] = useState(''),
    [error, warn] = useState(''),
    [busy, working] = useState(false);
  const manual = useRef(false),
    editor = useRef(null),
    upload = useRef(null);
  const old = byId.get(selected) || blank(selected);
  const dirty =
    Object.keys(old).some((k) => k !== 'looks' && form[k] !== old[k]) ||
    form.looks.length !== old.looks.length ||
    form.looks.some((l, i) => Object.keys(l).some((k) => l[k] !== old.looks[i][k]));
  const ready = status === 'Ready' && !busy;
  guard.current = () => !busy && (!dirty || confirm('Discard unsaved profile edits?'));
  useEffect(() => {
    const before = (e) => {
      if (dirty || busy) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    addEventListener('beforeunload', before);
    return () => removeEventListener('beforeunload', before);
  }, [dirty, busy]);
  let doc;
  try {
    doc = JSON.parse(text);
  } catch {}
  const scenes = Array.isArray(doc?.scenes) ? doc.scenes : [];
  const used = (s, id) =>
    people ? Array.isArray(s?.characters) && s.characters.includes(id) : s?.background === id;
  const matches = all.filter(
    (a) =>
      (filter === 'All' ||
        (filter === 'Archived' ? a.archived : !a.archived && (filter !== 'Missing image' || !a.image))) &&
      [a.id, a.name, a.alias, a.voice, a.setting, a.light, ...a.looks.map(lookLabel)]
        .join(' ')
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  function open(item) {
    if (!guard.current()) return;
    manual.current = false;
    select(item.id);
    setForm(item);
    warn('');
    notify('');
    if (innerWidth <= 960) editor.current?.scrollIntoView({ block: 'start' });
  }
  function field(key, value) {
    setForm((f) => ({
      ...f,
      [key]: value,
      ...(key === 'name' && !selected && !manual.current ? { id: makeId(value, group) } : {}),
    }));
    warn('');
    notify('');
  }
  function changeLooks(fn) {
    setForm((f) => ({ ...f, looks: fn(f.looks) }));
    notify('');
    warn('');
  }
  async function addLooks(files) {
    const added = [];
    for (const file of files) {
      const image = await readImage(file);
      const key = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) =>
        b.toString(16).padStart(2, '0'),
      ).join('');
      added.push({ key, expression: '', pose: '', outfit: '', image });
    }
    changeLooks((list) => [...list, ...added]);
  }
  async function run(job) {
    working(true);
    warn('');
    notify('');
    try {
      await job();
    } catch (e) {
      warn(e.message);
    } finally {
      working(false);
    }
  }
  async function save(e) {
    e.preventDefault();
    if (!ready) return;
    await run(async () => {
      const item = profile(form);
      if (kind(item.id) !== group) throw Error('Use the ' + (people ? 'char_' : 'bg_') + ' prefix.');
      if (!selected && ids.includes(item.id))
        throw Error('ID already exists. Edit that profile or choose another ID.');
      if (!selected && requested.includes(item.id))
        throw Error('This ID is staged in the manifest. Resolve the request before registering it.');
      await commit([item], !selected);
      select(item.id);
      setForm(item);
      setFilter(item.archived ? 'Archived' : 'Active');
      query('');
      notify(item.name + ' saved on this device.');
    });
  }
  async function restore(file) {
    if (!file || !guard.current()) return;
    await run(async () => {
      if (file.size > 64 * 1024 * 1024) throw Error('Backup exceeds 64 MB.');
      const batch = restoreRecords(JSON.parse(await file.text()));
      if (!batch.length) throw Error('This backup has no profiles.');
      if (batch.some((r) => requested.includes(r.id) && !registry[kind(r.id)].includes(r.id)))
        throw Error('Resolve matching staged asset requests before importing.');
      const overlap = batch.filter((r) => byId.has(r.id)).length;
      if (
        !confirm(
          'Import ' +
            batch.length +
            ' profiles? This replaces ' +
            overlap +
            ' matching saved profiles. Other profiles stay unchanged.',
        )
      )
        return;
      for (const r of batch) {
        await imageCheck(r.image);
        for (const l of r.looks) await imageCheck(l.image);
      }
      await commit(batch);
      const first = batch.find((r) => kind(r.id) === group) || old;
      select(first.id);
      setForm(first);
      query('');
      setFilter('All');
      notify('Imported ' + batch.length + ' profiles.');
    });
  }
  function backup() {
    const doc = { format: 'winwin-library-1', records: rows };
    if (new Blob([JSON.stringify(doc, null, 2)]).size > 64 * 1024 * 1024) {
      warn('Backup exceeds 64 MB. Export individual profiles instead.');
      return;
    }
    download('winwin-library.json', doc);
  }
  function useScene() {
    try {
      if (
        !people &&
        scenes[index]?.background &&
        !confirm('Replace the background in scene ' + (index + 1) + '?')
      )
        return;
      const changed = editScene(text, index, selected, people && used(scenes[index], selected));
      replace(changed);
      notify('Updated scene ' + (index + 1) + '. Review the manifest before export.');
      warn('');
    } catch (e) {
      warn(e.message);
    }
  }
  const fieldLabel = (label, key, placeholder = '') => (
    <label>
      {label}
      <input
        value={form[key]}
        maxLength={100}
        placeholder={placeholder}
        onChange={(e) => field(key, e.target.value)}
      />
    </label>
  );
  return (
    <div>
      <style>{styles}</style>
      <div className="ww-library">
        <div className="space-y-4">
          <section className="panel">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="eyebrow">Reusable assets</p>
                <h2>{people ? 'Character library' : 'Background library'}</h2>
              </div>
              <button className="primary" disabled={!ready} onClick={() => open(blank())}>
                + New {noun}
              </button>
            </div>
            <div className="ww-search">
              <input
                type="search"
                aria-label="Search library"
                placeholder={people ? 'Search names, IDs or voices' : 'Search names, IDs or settings'}
                value={search}
                onChange={(e) => query(e.target.value)}
              />
              <select aria-label="Filter library" value={filter} onChange={(e) => setFilter(e.target.value)}>
                {['Active', 'Missing image', 'Archived', 'All'].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </div>
            <p className="hint">
              {matches.length} of {all.length} shown · {all.filter((a) => a.image).length} with images ·{' '}
              {all.filter((a) => a.archived).length} archived
            </p>
            <div className="ww-grid">
              {matches.map((a) => (
                <button
                  className="ww-tile"
                  key={a.id}
                  aria-pressed={selected === a.id}
                  onClick={() => open(a)}
                >
                  <Portrait item={a} small />
                  <span className="min-w-0 break-words">
                    {a.name}
                    <code>{a.id}</code>
                    {a.looks.length > 0 && (
                      <span className="mr-1 text-xs text-lime-200">
                        {a.looks.length} {a.looks.length === 1 ? 'look' : 'looks'} ·{' '}
                      </span>
                    )}
                    <span className="text-xs font-normal text-zinc-400">
                      {a.archived
                        ? 'Archived'
                        : scenes.some((s) => used(s, a.id))
                          ? 'In current draft'
                          : people
                            ? a.voice || 'No voice assigned'
                            : a.setting || 'No setting'}
                    </span>
                  </span>
                </button>
              ))}
            </div>
            {!matches.length && <p className="hint">No matches. Try another filter or create a {noun}.</p>}
          </section>
          <section className="panel">
            <h2>Library files</h2>
            <p className="hint">
              Back up saved characters, backgrounds and private images together. Restore merges by ID. Keep
              your backup private.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button disabled={!rows.length || busy} onClick={backup}>
                Back up library
              </button>
              <button disabled={!ready} onClick={() => upload.current.click()}>
                Restore backup
              </button>
              <input
                type="file"
                style={{ display: 'none' }}
                ref={upload}
                accept=".json"
                aria-label="Restore library"
                onChange={(e) => {
                  restore(e.target.files[0]);
                  e.target.value = '';
                }}
              />
            </div>
            <hr className="my-4 border-zinc-700" />
            <h3>Local episode worker</h3>
            <p className="hint">
              Place the exported ID list beside manifest.json. Save each reference in assets/ with its
              downloaded name. The worker checks for missing files.
            </p>
            <button className="my-3" onClick={() => download('registry.local.json', registry)}>
              Export registry IDs
            </button>
            <code className="block break-words text-xs text-lime-200">
              npm run episode -- --registry=registry.local.json
            </code>
          </section>
        </div>
        <section className="panel ww-edit" ref={editor}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2>
              {selected ? 'Edit' : 'New'} {noun}
            </h2>
            <span className="badge">
              {dirty ? 'Unsaved edits' : form.archived ? 'Archived' : selected ? 'ID locked' : 'New ID'}
            </span>
          </div>
          {status !== 'Ready' && (
            <p role="alert" className="mb-3 text-amber-200">
              Library storage unavailable. Enable site storage and reload.
            </p>
          )}
          <form className="ww-form" onSubmit={save}>
            <Portrait item={form} />
            <label>
              Reference image · PNG, JPG or WebP · 4 MB max
              <input
                type="file"
                aria-label="Reference image"
                disabled={!ready}
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  const file = e.target.files[0];
                  e.target.value = '';
                  if (file) run(async () => field('image', await readImage(file)));
                }}
              />
            </label>
            {form.image && (
              <div className="flex justify-between gap-3">
                <button type="button" className="plain" onClick={() => field('image', '')}>
                  Remove image
                </button>
                <button
                  type="button"
                  className="plain"
                  disabled={dirty || !selected}
                  onClick={() => saveImage(form)}
                >
                  Download reference
                </button>
              </div>
            )}
            {fieldLabel('Display name', 'name', people ? 'Atharv' : 'Classroom')}
            <label>
              Stable ID
              <input
                className="font-mono text-xs"
                value={form.id}
                disabled={!!selected}
                maxLength={80}
                onChange={(e) => {
                  manual.current = true;
                  field('id', e.target.value);
                }}
              />
            </label>
            {people ? (
              <div className="grid grid-cols-2 gap-3">
                {fieldLabel('Alias', 'alias')}
                {fieldLabel('Voice ID', 'voice', 'atharv_hi')}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                {[
                  ['setting', 'Environment', ['Indoor', 'Outdoor', 'Mixed']],
                  ['light', 'Time of day', ['Day', 'Night', 'Dawn', 'Dusk']],
                ].map(([key, label, options]) => (
                  <label key={key}>
                    {label}
                    <select value={form[key]} onChange={(e) => field(key, e.target.value)}>
                      <option value="">Unspecified</option>
                      {options.map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            )}
            {people && (
              <section className="rounded-xl border border-zinc-700 p-3">
                <div className="flex items-center justify-between">
                  <h3>Character looks</h3>
                  <span className="badge">{form.looks.length}</span>
                </div>
                <p className="hint">
                  Upload one complete image per look. Add at least one label, then save the character. Choose
                  a look for each scene in Video studio.
                </p>
                <label className="mt-3">
                  Add looks · 4 MB each
                  <input
                    aria-label="Add looks"
                    type="file"
                    multiple
                    disabled={!ready}
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => {
                      const files = Array.from(e.target.files);
                      e.target.value = '';
                      if (files.length) run(() => addLooks(files));
                    }}
                  />
                </label>
                {form.looks.map((look, index) => {
                  const edit = (values) =>
                    changeLooks((list) => list.map((l) => (l.key === look.key ? { ...l, ...values } : l)));
                  return (
                    <div key={look.key} className="mt-4 border-t border-zinc-700 pt-3">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span className="text-sm">Look {index + 1}</span>
                        <button
                          type="button"
                          className="plain"
                          disabled={!ready}
                          onClick={() => {
                            if (
                              confirm(
                                'Remove this look? Scenes using it will need a new selection after you save.',
                              )
                            )
                              changeLooks((list) => list.filter((l) => l.key !== look.key));
                          }}
                        >
                          Remove look
                        </button>
                      </div>
                      <div className="grid grid-cols-[32%_1fr] items-center gap-3">
                        <img
                          className="w-full rounded-lg bg-zinc-900 object-contain"
                          style={{ maxHeight: 185 }}
                          src={look.image}
                          alt={lookLabel(look) || 'New look'}
                        />
                        <div>
                          {[
                            ['expression', 'Expression', 'Happy'],
                            ['pose', 'Pose', 'Standing'],
                            ['outfit', 'Outfit', 'School uniform'],
                          ].map(([k, title, example]) => (
                            <label key={k}>
                              {title}
                              <input
                                aria-label={title + ' ' + (index + 1)}
                                maxLength={48}
                                value={look[k]}
                                placeholder={example}
                                onChange={(e) => edit({ [k]: e.target.value })}
                              />
                            </label>
                          ))}
                        </div>
                      </div>
                      <label className="mt-2">
                        Replace image
                        <input
                          type="file"
                          disabled={!ready}
                          aria-label={'Replace look ' + (index + 1)}
                          accept="image/png,image/jpeg,image/webp"
                          onChange={(e) => {
                            const file = e.target.files[0];
                            e.target.value = '';
                            if (file) run(async () => edit({ image: await readImage(file) }));
                          }}
                        />
                      </label>
                    </div>
                  );
                })}
              </section>
            )}
            <label>
              {people ? 'Personality & appearance' : 'Lighting & camera notes'}
              <textarea
                rows="2"
                maxLength={1500}
                value={form.notes}
                onChange={(e) => field('notes', e.target.value)}
              />
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <button className="primary" disabled={!ready || !dirty}>
                Save {noun}
              </button>
              {dirty ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    const r = selected ? old : all[0];
                    select(r.id);
                    setForm(r);
                    warn('');
                    manual.current = false;
                  }}
                >
                  Cancel
                </button>
              ) : (
                selected && (
                  <>
                    <button
                      className="plain"
                      type="button"
                      disabled={!ready}
                      onClick={() =>
                        run(async () => {
                          const item = { ...form, archived: !form.archived };
                          await commit([item]);
                          setForm(item);
                          setFilter(item.archived ? 'Archived' : 'Active');
                          notify('Older scenes still recognize this ID.');
                        })
                      }
                    >
                      {form.archived ? 'Reactivate' : 'Archive'}
                    </button>
                    <button
                      type="button"
                      className="plain"
                      onClick={() =>
                        download(selected + '.json', { format: 'winwin-library-1', records: [form] })
                      }
                    >
                      Export profile
                    </button>
                  </>
                )
              )}
            </div>
          </form>
          {error && (
            <p className="mt-3 text-sm text-rose-300" role="alert">
              {error}
            </p>
          )}
          {message && (
            <p className="mt-3 text-sm text-lime-200" role="status">
              {message}
            </p>
          )}
          {selected && !dirty && !form.archived && (
            <div className="mt-4 border-t border-zinc-700 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3>Current draft</h3>
                <button className="plain" onClick={goManifest}>
                  View manifest →
                </button>
              </div>
              <p className="hint">
                Used in {scenes.filter((s) => used(s, selected)).length} of {scenes.length} scenes
              </p>
              {scenes.length > 0 ? (
                <div className="mt-3 flex flex-wrap items-end gap-2">
                  <label className="flex-1">
                    Scene
                    <select value={index} onChange={(e) => setIndex(+e.target.value)}>
                      {scenes.map((s, i) => (
                        <option key={i} value={i}>
                          Scene {i + 1}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button disabled={busy || (!people && used(scenes[index], selected))} onClick={useScene}>
                    {used(scenes[index], selected)
                      ? people
                        ? 'Remove from scene'
                        : 'In scene'
                      : people
                        ? 'Add to scene'
                        : 'Set background'}
                  </button>
                </div>
              ) : (
                <p className="hint">Enter a script in Manifest to assign this {noun}.</p>
              )}
              {!people && Array.isArray(doc?.scenes) && (
                <button
                  className="plain mt-3"
                  disabled={busy}
                  onClick={() => {
                    const next = newScene(selected, scenes.length);
                    let n = scenes.length;
                    const paths = new Set(scenes.map((s) => s?.vo_file));
                    while (paths.has(next.vo_file)) next.vo_file = newScene(selected, ++n).vo_file;
                    replace(JSON.stringify({ ...doc, scenes: [...scenes, next] }, null, 2));
                    setIndex(scenes.length);
                    notify('Added scene ' + (scenes.length + 1) + '.');
                    warn('');
                  }}
                >
                  + Add scene with this background
                </button>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
