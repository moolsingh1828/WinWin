import React, { useState } from 'react';
import {
  readBoard,
  commitBoard,
  getLayout,
  layoutKey,
  captureTemplate,
  appendTemplate,
  snapshotLayout,
  inspectStory,
  utilization,
} from '../production.js';

export default function Production({ registry, library, report, update, storageKey, setTab, download }) {
  const [board, setBoard] = useState(() => {
    try {
      return readBoard(localStorage);
    } catch {
      return null;
    }
  });
  const [index, select] = useState(0),
    [name, rename] = useState(''),
    [keep, include] = useState(false);
  const [message, notify] = useState(''),
    [failure, warn] = useState(''),
    [filter, show] = useState('All');
  if (!board)
    return (
      <section className="panel" role="alert">
        Could not read this browser’s production records. Check site storage before reloading.
      </section>
    );
  const current = report.manifest;
  let layout = {};
  try {
    if (current) layout = getLayout(localStorage, current.title);
  } catch {
    return <p role="alert">This draft’s layout could not be loaded. Check site storage.</p>;
  }
  const summary = current && inspectStory(current, layout, library.rows);
  const usage = utilization(registry, library.rows, board.episodes, current);
  const selected = usage.filter(
    (r) =>
      filter === 'All' ||
      (filter === 'Unused' && !r.scenes) ||
      (filter === 'Characters' && r.id.startsWith('char_')) ||
      (filter === 'Backgrounds' && r.id.startsWith('bg_')),
  );
  const completed = board.episodes.filter((e) => e.complete).length;
  function attempt(job) {
    warn('');
    notify('');
    try {
      job();
    } catch (e) {
      warn(e.message);
    }
  }
  function commit(patch, changes) {
    const next = { ...board, ...patch };
    commitBoard(localStorage, board, next, changes);
    setBoard(next);
  }
  function saveEpisode() {
    const prior = board.episodes.find((e) => e.manifest.title === current.title);
    if (
      prior &&
      !confirm('Update the saved copy of “' + current.title + '”? This resets its completion status.')
    )
      return;
    const episode = { manifest: current, layout: snapshotLayout(current, layout), complete: false };
    commit({ episodes: [episode, ...board.episodes.filter((e) => e !== prior)] });
    notify('Saved ' + current.title + ' with its scene layouts.');
  }
  function openEpisode(e) {
    if (
      !confirm(
        'Open “' +
          e.manifest.title +
          '”? This replaces your working draft and its matching layout. Save any edits first.',
      )
    )
      return;
    const next = { text: JSON.stringify(e.manifest, null, 2), decisions: {} };
    commit({}, { [storageKey]: next, [layoutKey(e.manifest.title)]: e.layout });
    update(next);
    select(0);
    notify('Opened ' + e.manifest.title + '. Review any new asset requests again.');
  }
  function saveTemplate() {
    const template = captureTemplate(name, current, index, layout);
    if (board.templates.some((t) => t.name.toLowerCase() === template.name.toLowerCase()))
      throw Error('Choose a unique template name.');
    commit({ templates: [template, ...board.templates] });
    rename('');
    notify('Template saved.');
  }
  function append(t) {
    const result = appendTemplate(current, layout, t, registry, keep);
    commit(
      { templates: board.templates.map((item) => (item === t ? { ...t, uses: t.uses + 1 } : item)) },
      {
        [storageKey]: result.draft,
        [layoutKey(current.title)]: result.layout,
      },
    );
    update(result.draft);
    select(current.scenes.length);
    notify(
      'Added scene ' +
        (current.scenes.length + 1) +
        (result.pending ? '. Review the new requests in Manifest.' : '.'),
    );
  }
  function remove(type, item) {
    if (!confirm('Delete this saved copy from this browser? The working draft will stay unchanged.')) return;
    commit({ [type]: board[type].filter((v) => v !== item) });
  }
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          [board.episodes.length, 'Saved episodes'],
          [completed, 'Marked complete'],
          [board.templates.length, 'Scene templates'],
          [usage.filter((u) => u.scenes === 0).length, 'Unused assets'],
        ].map(([n, label]) => (
          <div className="panel" key={label}>
            <p className="eyebrow">{label}</p>
            <p className="mt-2 text-3xl font-semibold text-lime-200">{n}</p>
          </div>
        ))}
      </div>
      {(message || failure) && (
        <p className={failure ? 'text-amber-200' : 'text-lime-200'} role={failure ? 'alert' : 'status'}>
          {failure || message}
        </p>
      )}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <section className="panel">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2>{current?.title || 'Working draft'}</h2>
            <button className="primary" disabled={!current} onClick={() => attempt(saveEpisode)}>
              Save episode
            </button>
          </div>
          {current ? (
            <>
              <p className="hint">
                {summary.ready} of {summary.stats.length} scenes have visual references ·{' '}
                {(summary.frames / 30).toFixed(1)} seconds
              </p>
              <div className="my-3 h-2 overflow-hidden rounded-full bg-zinc-700">
                <div
                  className="h-full bg-lime-300"
                  style={{ width: (100 * summary.ready) / summary.stats.length + '%' }}
                />
              </div>
              <div className="max-h-64 overflow-auto">
                {summary.stats.map((s, i) => (
                  <div key={i} className="border-b border-zinc-700 py-3 text-sm">
                    <div className="flex items-start justify-between gap-3">
                      <b>
                        Scene {i + 1} · {s.frames} frames
                      </b>
                      <span className={s.missing.length ? 'text-amber-200' : 'text-lime-200'}>
                        {s.missing.length ? 'Missing references' : 'Visuals ready'}
                      </span>
                    </div>
                    {s.missing.length > 0 && (
                      <p className="hint">
                        {s.missing
                          .map((k) => k.split(':')[0] + (k.includes(':') ? ' (look)' : ''))
                          .join(', ')}
                      </p>
                    )}
                    {s.vo && <p className="hint">Narration planned · {s.vo}</p>}
                    {s.excluded.length > 0 && (
                      <p className="hint">Excluded from silent export · {s.excluded.join(', ')}</p>
                    )}
                  </div>
                ))}
              </div>
              <button className="plain mt-4" onClick={() => setTab(4)}>
                Open video studio →
              </button>
            </>
          ) : (
            <>
              <p className="hint">{report.errors[0]?.message || 'Review the working draft.'}</p>
              <button className="mt-3" onClick={() => setTab(0)}>
                Review manifest
              </button>
            </>
          )}
        </section>
        <section className="panel">
          <h2>Scene templates</h2>
          <p className="hint">
            Reuse the cast, looks, timing, camera and keyframes. Each copy gets a new voice file path.
          </p>
          {current && (
            <div className="my-4 space-y-3">
              <label>
                Source scene
                <select aria-label="Source scene" value={index} onChange={(e) => select(+e.target.value)}>
                  {current.scenes.map((s, i) => (
                    <option value={i} key={i}>
                      Scene {i + 1} · {s.background}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Template name
                <input
                  placeholder="Classroom conversation"
                  value={name}
                  maxLength={80}
                  onChange={(e) => rename(e.target.value)}
                />
              </label>
              <button disabled={!name.trim()} onClick={() => attempt(saveTemplate)}>
                Save template
              </button>
            </div>
          )}
          {!!board.templates.length && (
            <label className="my-4 flex items-center gap-2">
              <input
                style={{ width: 'auto', margin: 0 }}
                type="checkbox"
                checked={keep}
                onChange={(e) => include(e.target.checked)}
              />
              Keep original narration when adding a scene
            </label>
          )}
          {board.templates.map((t) => (
            <div className="border-t border-zinc-700 py-3" key={t.name}>
              <b>{t.name}</b>
              <p className="hint">
                {t.scene.background} · {t.scene.characters.length} characters · Used {t.uses} times
              </p>
              <div className="mt-2 flex flex-wrap gap-3">
                <button disabled={!current} onClick={() => attempt(() => append(t))}>
                  Add to draft
                </button>
                <button className="plain" onClick={() => attempt(() => remove('templates', t))}>
                  Delete template
                </button>
              </div>
            </div>
          ))}
        </section>
      </div>
      <section className="panel">
        <h2>Saved episodes</h2>
        <p className="hint">
          Saved by title in this browser. Each copy references your local character library. Mark an episode
          complete after your own review.
        </p>
        {board.episodes.map((e) => (
          <div
            key={e.manifest.title}
            className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-700 pt-3"
          >
            <div>
              <b>{e.manifest.title}</b>
              <p className="hint">
                {e.manifest.scenes.length} scenes · {e.complete ? 'Complete' : 'In progress'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button onClick={() => attempt(() => openEpisode(e))}>Open episode</button>
              <button
                onClick={() =>
                  attempt(() =>
                    commit({
                      episodes: board.episodes.map((item) =>
                        item === e ? { ...e, complete: !e.complete } : item,
                      ),
                    }),
                  )
                }
              >
                {e.complete ? 'Reopen' : 'Mark complete'}
              </button>
              <button className="plain" onClick={() => attempt(() => remove('episodes', e))}>
                Delete copy
              </button>
            </div>
          </div>
        ))}
      </section>
      <section className="panel">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2>Asset usage</h2>
          <div className="flex flex-wrap gap-2">
            {['All', 'Characters', 'Backgrounds', 'Unused'].map((f) => (
              <button key={f} className={f === filter ? 'selected' : ''} onClick={() => show(f)}>
                {f}
              </button>
            ))}
          </div>
        </div>
        <p className="hint">
          Counts include saved episodes and the valid working draft. The draft takes precedence for a matching
          title.
        </p>
        <div className="mt-3 max-h-80 overflow-auto">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 bg-[#151c1f] text-zinc-400">
              <tr>
                {['Asset', 'Episodes', 'Scenes', 'Voice ID'].map((t) => (
                  <th className="px-2 py-3" key={t}>
                    {t}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {selected.map((u) => (
                <tr key={u.id} className="border-t border-zinc-700">
                  <td className="p-2">
                    {u.profile?.name || u.id}
                    {u.profile?.archived ? ' · Archived' : ''}
                  </td>
                  <td className="p-2">{u.episodes}</td>
                  <td className="p-2">{u.scenes}</td>
                  <td className="p-2">{u.profile?.voice || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button
          className="mt-4"
          onClick={() =>
            download(
              'usage.json',
              usage.map(({ id, episodes, scenes, profile }) => ({
                id,
                episodes,
                scenes,
                voice: profile?.voice || null,
                archived: !!profile?.archived,
              })),
            )
          }
        >
          Export usage
        </button>
      </section>
    </div>
  );
}
