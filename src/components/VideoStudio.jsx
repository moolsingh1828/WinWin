import { imagePool, assetCache, previewModes, previewFrame } from '../reuse.js';
import KeyframeEditor from './KeyframeEditor.jsx';
import { putKey } from '../keyframes.js';
import { sceneReferences, lookLabel, referenceKeys, referenceImages, renderRecords } from '../library.js';
import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  cameras,
  actions,
  framing,
  stagePoint,
  poseAt,
  reuseLayout,
  taali,
  taaliScore,
  taaliPainter,
  builtIn,
  demo,
  painter,
  timeline,
  draftPainter,
  positions,
} from '../jugnu.js';
import { expressions, suggestGesture } from '../rig.js';

export default function VideoStudio({ report, library, download }) {
  const cache = useMemo(() => assetCache({ limit: 24 * 1024 * 1024 }), []);
  const [quality, qualityTo] = useState(() => {
    try {
      return previewModes.find((m) => m.name === localStorage.getItem('ww-preview-mode')) || previewModes[0];
    } catch {
      return previewModes[0];
    }
  });
  const [mode, choose] = useState(report.valid ? 2 : 0),
    sample = mode !== 2,
    duo = mode === 0,
    [sound, setSound] = useState(true),
    audio = useRef(null),
    [frame, seek] = useState(0),
    [playing, play] = useState(false);
  const [images, loaded] = useState(new Map()),
    [selected, select] = useState(0);
  const storageKey = 'ww-layout-v2/' + (report.manifest?.title || '');
  const [past, history] = useState([]);
  const [layout, place] = useState(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      const legacy = localStorage.getItem('ww-layout');
      if (!saved && legacy && report.manifest) {
        try {
          localStorage.setItem(storageKey, legacy);
          localStorage.removeItem('ww-layout');
        } catch {}
      }
      const data = JSON.parse(saved || legacy || '{}');
      return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
    } catch {
      return {};
    }
  });
  const [error, warn] = useState('');
  const canvas = useRef(),
    draw = useRef(),
    drag = useRef();
  const story = duo ? taali : sample ? demo : report.manifest;
  const shots = useMemo(() => timeline(story), [story]);
  const total = shots.at(-1).end,
    scene = shots.find((s) => frame < s.end) || shots.at(-1);
  const cast = positions(scene, layout, frame),
    actor = cast[selected] || cast[0];
  const profiles = useMemo(() => new Map(library.rows.map((r) => [r.id, r])), [library.rows]);
  const looks = profiles.get(actor?.id)?.looks || [];
  const rigged = (id) =>
    builtIn.includes(id) && !profiles.get(id)?.image && !layout[scene.i + '_' + id]?.look;
  const suggestion = suggestGesture(scene.explain_line);
  const cameraKey = scene.i + '_camera';
  const sources = useMemo(() => referenceImages(library.rows), [library.rows]);
  const decoded = useMemo(
    () =>
      imagePool(async (key) => {
        const img = new Image();
        img.src = sources.get(key);
        await img.decode();
        return img;
      }),
    [sources],
  );
  const [broken, markBroken] = useState(() => new Set());
  const required = useMemo(() => referenceKeys(shots, layout), [shots, layout]);
  const missing = useMemo(
    () =>
      sample
        ? []
        : required.filter((key) => broken.has(key) || (!sources.has(key) && !builtIn.includes(key))),
    [sample, required, sources, broken],
  );
  const activeKeys = sceneReferences(scene, scene.i, layout).filter((k) => sources.has(k));
  const following = shots[scene.i + 1];
  const preload = following
    ? sceneReferences(following, following.i, layout).filter((k) => sources.has(k))
    : [];
  const windowKey = JSON.stringify([[...new Set(activeKeys)], [...new Set(preload)]]);
  useEffect(() => {
    if (sample) return;
    let alive = true;
    const [active, next] = JSON.parse(windowKey);
    const map = new Map();
    async function load() {
      for (const key of active) {
        if (!alive) return;
        try {
          map.set(key, await decoded.get(key));
        } catch {
          if (alive) markBroken((old) => new Set([...old, key]));
        }
      }
      if (!alive) return;
      loaded(map);
      for (const key of next) {
        if (!alive) return;
        if (!map.has(key))
          try {
            await decoded.get(key);
          } catch {
            /* Retry when the scene opens. */
          }
      }
    }
    load();
    return () => {
      alive = false;
    };
  }, [sample, decoded, windowKey]);
  const waiting = !sample && activeKeys.some((key) => !images.has(key) && !broken.has(key));
  useEffect(() => {
    draw.current = duo
      ? taaliPainter(canvas.current)
      : sample
        ? painter(canvas.current)
        : draftPainter(canvas.current, images, layout, undefined, cache);
  }, [duo, sample, images, layout, quality, cache]);
  useEffect(() => {
    if (sample) draw.current(frame / 30);
    else if (!waiting) draw.current(scene, frame);
  }, [frame, scene, images, layout, sample, quality, waiting]);
  useEffect(
    () => () => {
      audio.current?.close();
    },
    [],
  );
  function toggle() {
    if (!playing && duo && sound) {
      try {
        audio.current ??= new AudioContext();
        audio.current.resume().catch(() => warn('Sound unavailable.'));
      } catch {
        warn('Sound unavailable.');
      }
    }
    play(!playing);
  }
  useEffect(() => {
    if (!playing) return;
    let handle, source;
    const ctx = audio.current;
    if (duo && ctx && sound) {
      const pcm = taaliScore(),
        buffer = ctx.createBuffer(1, pcm.length, 48000);
      buffer.copyToChannel(pcm, 0);
      source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
    }
    const start = performance.now(),
      offset = frame >= total - 1 ? 0 : frame;
    source?.start(0, offset / 30);
    function tick(t) {
      const current = previewFrame(offset, t - start, quality);
      seek(Math.min(total - 1, current));
      if (current >= total - 1) play(false);
      else handle = requestAnimationFrame(tick);
    }
    handle = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(handle);
      source?.stop();
    };
  }, [playing, total, quality]);
  function jump(n) {
    play(false);
    seek(n);
    select(0);
  }
  function save(next, remember = true) {
    play(false);
    if (remember) history((stack) => [...stack.slice(-29), layout]);
    place(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      warn('');
    } catch {
      warn('Layout is available for this session only.');
    }
  }
  function change(item, values, remember = true) {
    const key = scene.i + '_' + item.id;
    const record = {
      x: item.x,
      y: item.y,
      size: item.size,
      action: item.action,
      expression: item.expression,
      look: item.look,
      transition: item.transition,
      keys: item.keys,
      keyDuration: scene.durationFrames,
      ...values,
    };
    if (item.keys?.length && ['x', 'y', 'size'].some((k) => k in values)) {
      record.keys = putKey(item, frame - scene.start, values);
    }
    save({ ...layout, [key]: record }, remember);
  }
  function undo() {
    if (!past.length) return;
    save(past.at(-1), false);
    history(past.slice(0, -1));
  }
  function clearScene() {
    save(Object.fromEntries(Object.entries(layout).filter(([key]) => !key.startsWith(scene.i + '_'))));
  }
  function point(e) {
    const rect = canvas.current.getBoundingClientRect();
    return stagePoint(
      {
        x: ((e.clientX - rect.left) * 540) / rect.width,
        y: ((e.clientY - rect.top) * 960) / rect.height,
      },
      framing(scene, frame, layout),
    );
  }
  function grab(e) {
    if (sample || playing || !cast.length) return;
    const p = point(e);
    const distance = (a) =>
      Math.hypot(a.x + (rigged(a.id) ? poseAt(a, scene, frame).offset : 0) - p.x, a.y - p.y);
    const item = cast.reduce((a, b) => (distance(a) < distance(b) ? a : b));
    select(cast.indexOf(item));
    drag.current = { item, dx: item.x - p.x, dy: item.y - p.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e) {
    if (!drag.current || sample || playing) return;
    const { item, dx, dy } = drag.current,
      p = point(e);
    change(
      item,
      {
        x: Math.round(Math.min(540, Math.max(0, p.x + dx))),
        y: Math.round(Math.min(960, Math.max(0, p.y + dy))),
      },
      !drag.current.moved,
    );
    drag.current.moved = true;
  }
  return (
    <div className="grid items-start gap-5 md:grid-cols-[minmax(275px,390px)_1fr]">
      <div className="panel md:sticky md:top-3">
        <canvas
          className="mx-auto block w-full rounded-xl"
          style={{ maxWidth: 330, touchAction: sample ? 'auto' : 'none' }}
          aria-label="Portrait preview"
          ref={canvas}
          width={quality.width}
          height={quality.height}
          onPointerDown={grab}
          onPointerMove={move}
          onLostPointerCapture={() => (drag.current = null)}
        />
        {waiting && (
          <p className="hint" role="status">
            Loading references…
          </p>
        )}
        <input
          type="range"
          aria-label="Timeline"
          style={{ accentColor: '#c5f775' }}
          min="0"
          max={total - 1}
          value={frame}
          onChange={(e) => {
            play(false);
            seek(+e.target.value);
          }}
        />
        <div className="mt-2 flex items-center gap-2">
          <button className="primary" onClick={toggle}>
            {playing ? 'Pause' : frame === total - 1 ? 'Replay' : 'Play'}
          </button>
          <button onClick={() => jump(0)}>Reset</button>
          <code className="ml-auto text-xs">
            {(frame / 30).toFixed(1)} / {(total / 30).toFixed(1)} s
          </code>
        </div>
        <label className="mt-4 block">
          Preview quality
          <select
            aria-label="Preview quality"
            value={quality.name}
            onChange={(e) => {
              play(false);
              qualityTo(previewModes.find((m) => m.name === e.target.value));
              try {
                localStorage.setItem('ww-preview-mode', e.target.value);
              } catch {
                warn('Preview quality is session only.');
              }
            }}
          >
            {previewModes.map((m) => (
              <option key={m.name} value={m.name}>
                {m.name} · {m.width} × {m.height} · {m.fps} fps
              </option>
            ))}
          </select>
        </label>
        <p className="hint">Timeline and final output stay at 30 fps. Export uses 1080 × 1920.</p>
      </div>
      <div className="space-y-4">
        <section className="panel">
          <div className="mb-4 flex flex-wrap gap-2">
            {['Taali', 'Jugnu demo', 'My draft'].map((name, i) => (
              <button
                key={name}
                disabled={i === 2 && !report.valid}
                className={mode === i ? 'selected' : ''}
                onClick={() => {
                  jump(0);
                  choose(i);
                }}
              >
                {name}
              </button>
            ))}
          </div>
          <h2>{story.title}</h2>
          <p className="hint">
            {shots.length} scenes · {total} frames · {duo ? 'Original score and effects' : 'Silent preview'}
          </p>
          {duo && (
            <button
              className="plain"
              onClick={() => {
                play(false);
                setSound(!sound);
              }}
            >
              {sound ? 'Mute music and effects' : 'Enable music and effects'}
            </button>
          )}
          {!sample && (
            <p className="hint">The fox, bear and night camp are built in. Uploaded images override them.</p>
          )}
          {!report.valid && (
            <p className="hint">Review pending requests or fix errors in Manifest to unlock My draft.</p>
          )}
          {!sample && (
            <div className="mt-3 flex gap-1 overflow-x-auto py-1" role="group" aria-label="Scene durations">
              {shots.map((s) => (
                <button
                  key={s.i}
                  aria-label={'Go to scene ' + (s.i + 1)}
                  aria-current={scene.i === s.i ? 'step' : undefined}
                  style={{ flex: s.durationFrames + ' 0 0%', minWidth: 55, padding: '6px 3px', fontSize: 12 }}
                  className={scene.i === s.i ? 'selected' : ''}
                  onClick={() => jump(s.start)}
                >
                  {String(s.i + 1).padStart(2, '0')} · {+(s.durationFrames / 30).toFixed(1)}s
                </button>
              ))}
            </div>
          )}
          <div style={{ maxHeight: sample ? undefined : 156, overflowY: 'auto' }}>
            {shots.map((s) => (
              <button
                key={s.i}
                className={
                  'mt-3 flex w-full items-center gap-3 text-left ' + (scene.i === s.i ? 'selected' : '')
                }
                onClick={() => jump(s.start)}
              >
                <span className="font-mono text-xs">{String(s.i + 1).padStart(2, '0')}</span>
                <span className="flex-1">{s.explain_line || s.background}</span>
                <small>{(s.durationFrames / 30).toFixed(1)} s</small>
              </button>
            ))}
          </div>
          {!sample && (
            <div className="mt-5 border-t border-zinc-700 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3>Scene {scene.i + 1} · Camera and movement</h3>
                <button className="plain" disabled={!past.length} onClick={undo}>
                  Undo edit
                </button>
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label>
                  Camera
                  <select
                    value={layout[cameraKey] || cameras[0]}
                    onChange={(e) => save({ ...layout, [cameraKey]: e.target.value })}
                  >
                    {cameras.map((mode) => (
                      <option key={mode}>{mode}</option>
                    ))}
                  </select>
                </label>
                {actor && (
                  <label>
                    Character motion
                    <select
                      disabled={!rigged(actor.id)}
                      value={rigged(actor.id) ? actor.action || actions[0] : actions[0]}
                      onChange={(e) => change(actor, { action: e.target.value })}
                    >
                      {actions.map((action) => (
                        <option key={action}>{action}</option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
              {actor && rigged(actor.id) && (
                <div className="grid gap-2">
                  <label>
                    Facial expression
                    <select
                      value={actor.expression || expressions[0]}
                      onChange={(e) => change(actor, { expression: e.target.value })}
                    >
                      {expressions.map((value) => (
                        <option key={value}>{value}</option>
                      ))}
                    </select>
                  </label>
                  {suggestion && (
                    <button type="button" onClick={() => change(actor, suggestion)}>
                      Apply line suggestion · {suggestion.action} + {suggestion.expression}
                    </button>
                  )}
                </div>
              )}
              {actor && !rigged(actor.id) && (
                <p className="hint">
                  Uploaded references support position, size and camera presets. Body actions require the
                  built-in fox or bear.
                </p>
              )}
              {actor && rigged(actor.id) && actor.action?.startsWith('Walk') && (
                <p className="hint">Drag to set the destination. The character walks there over the scene.</p>
              )}
              <div className="mt-3 flex flex-wrap gap-3">
                <button
                  disabled={!scene.i}
                  onClick={() => save(reuseLayout(layout, shots[scene.i - 1], scene))}
                >
                  Copy previous layout
                </button>
                <button className="plain" onClick={clearScene}>
                  Reset scene layout
                </button>
              </div>
            </div>
          )}
          {!sample && actor && (
            <div className="mt-4">
              <label>
                Drag a character to position it
                <select value={actor.id} onChange={(e) => select(e.target.selectedIndex)}>
                  {cast.map((a, i) => (
                    <option key={i}>{a.id}</option>
                  ))}
                </select>
              </label>
              <KeyframeEditor key={scene.i + actor.id} {...{ scene, actor, frame, change, seek, playing }} />
              <label className="mt-3">
                Scene look
                <select
                  aria-label="Scene look"
                  value={actor.look || ''}
                  onChange={(e) => change(actor, { look: e.target.value })}
                >
                  <option value="">
                    Default ·{' '}
                    {rigged(actor.id) || (!profiles.get(actor.id)?.image && builtIn.includes(actor.id))
                      ? 'Built-in character'
                      : 'Master image'}
                  </option>
                  {actor.look && !looks.some((l) => l.key === actor.look) && (
                    <option disabled value={actor.look}>
                      Missing look · choose another
                    </option>
                  )}
                  {looks.map((l, i) => (
                    <option value={l.key} key={l.key}>
                      {i + 1} · {lookLabel(l)}
                    </option>
                  ))}
                </select>
              </label>
              {!looks.length && <p className="hint">Add expression, pose and outfit images in Characters.</p>}
              <label>
                Size
                <input
                  type="range"
                  min="20"
                  max="700"
                  value={actor.size}
                  onChange={(e) => change(actor, { size: +e.target.value })}
                />
              </label>
              <p className="hint">
                Saved locally by script title, scene number and character ID. Copying uses the previous camera
                and matching characters.
              </p>
            </div>
          )}
          {!!missing.length && (
            <p className="mt-3 text-amber-200">
              {shots.map((s) => {
                const absent = sceneReferences(s, s.i, layout).filter((key) => missing.includes(key));
                return absent.length ? (
                  <span className="block" key={s.i}>
                    Scene {s.i + 1} ·{' '}
                    {absent
                      .map((key) =>
                        key.includes(':') ? 'Choose another look for ' + key.split(':')[0] : 'Upload ' + key,
                      )
                      .join(', ')}
                  </span>
                ) : null;
              })}
            </p>
          )}
          {error && <p role="alert">{error}</p>}
        </section>
        <section className="panel">
          <h2>Render MP4 on your PC</h2>
          <p className="hint">
            Install FFmpeg and run the following from the project folder. The first command installs the
            optional local canvas renderer once.
          </p>
          <code className="my-3 block text-xs text-lime-200">
            npm install --no-save --no-package-lock @napi-rs/canvas@1.2.1
          </code>
          {!sample && (
            <>
              <p className="hint">
                Save the render file beside package.json. It includes your private reference images. Drafts
                animate built-in characters and use still images for uploads. Props, video clips and audio are
                excluded.
              </p>
              <button
                className="my-3"
                disabled={waiting || !!missing.length}
                onClick={() =>
                  download('render.json', {
                    manifest: story,
                    layout,
                    records: renderRecords(library.rows, required),
                  })
                }
              >
                Save render.json
              </button>
            </>
          )}
          {!sample && (
            <div className="my-3 rounded-lg border border-zinc-700 p-3">
              <h3>Reuse unchanged scenes and poses</h3>
              <p className="hint">Measure fresh and cached poses on this PC without making a video.</p>
              <code className="block text-sm text-lime-200">npm run benchmark</code>
              <p className="hint">Check for cached shots and missing audio without creating a video.</p>
              <code className="block text-sm text-lime-200">npm run plan</code>
              <p className="hint">
                Optional · prepare missing fox and bear poses once, without encoding video. The worker also
                saves poses as needed during renders. The 512 MiB limit applies to out/character-cache only.
              </p>
              <code className="block text-sm text-lime-200">npm run prepare-assets</code>
              <p className="hint">
                Build only changed shots and assemble a new silent MP4. Private scene files stay in
                out/scene-cache. Use npm run delta -- --refresh after changing system fonts.
              </p>
              <code className="block text-sm text-lime-200">npm run delta</code>
              <p className="hint">For a full render without caching, use the command below.</p>
            </div>
          )}
          <code className="block text-sm text-lime-200">
            npm run render{duo ? ' -- --taali' : sample ? '' : ' -- render.json'}
          </code>
          <p className="hint">
            Output · out/{duo ? 'Taali' : sample ? 'Jugnu' : 'draft'}.mp4 · 1080 × 1920 · 30 fps
          </p>
        </section>
      </div>
    </div>
  );
}
