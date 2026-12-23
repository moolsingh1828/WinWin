import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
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

export default function VideoStudio({ report, library, download }) {
  const [mode, choose] = useState(0),
    sample = mode !== 2,
    duo = mode === 0,
    [sound, setSound] = useState(true),
    audio = useRef(null),
    [frame, seek] = useState(0),
    [playing, play] = useState(false);
  const [images, loaded] = useState(new Map()),
    [selected, select] = useState(0);
  const [layout, place] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('ww-layout') || '{}') || {};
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
  const cast = positions(scene, layout),
    actor = cast[selected] || cast[0];
  const required = [...new Set(shots.flatMap((s) => [s.background, ...s.characters]))];
  const missing = sample ? [] : required.filter((id) => !images.has(id) && !builtIn.includes(id));
  useEffect(() => {
    if (sample) return;
    let alive = true;
    const map = new Map();
    Promise.all(
      library.rows
        .filter((r) => r.image && required.includes(r.id))
        .map(async (r) => {
          const img = new Image();
          img.src = r.image;
          try {
            await img.decode();
            map.set(r.id, img);
          } catch {}
        }),
    ).then(() => {
      if (alive) loaded(map);
    });
    return () => {
      alive = false;
    };
  }, [sample, library.rows, story]);
  useEffect(() => {
    draw.current = duo
      ? taaliPainter(canvas.current)
      : sample
        ? painter(canvas.current)
        : draftPainter(canvas.current, images, layout);
  }, [duo, sample, images, layout]);
  useEffect(() => {
    if (sample) draw.current(frame / 30);
    else draw.current(scene, frame);
  }, [frame, scene, images, layout, sample]);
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
      const current = offset + Math.floor(Math.max(0, t - start) * 0.03);
      seek(Math.min(total - 1, current));
      if (current >= total - 1) play(false);
      else handle = requestAnimationFrame(tick);
    }
    handle = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(handle);
      source?.stop();
    };
  }, [playing, total]);
  function jump(n) {
    play(false);
    seek(n);
    select(0);
  }
  function change(item, values) {
    const next = {
      ...layout,
      [scene.i + '_' + item.id]: { x: item.x, y: item.y, size: item.size, ...values },
    };
    place(next);
    try {
      localStorage.setItem('ww-layout', JSON.stringify(next));
    } catch {
      warn('Layout is available for this session only.');
    }
  }
  function point(e) {
    const rect = canvas.current.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) * 540) / rect.width,
      y: ((e.clientY - rect.top) * 960) / rect.height,
    };
  }
  function grab(e) {
    if (sample || playing || !cast.length) return;
    const p = point(e);
    const item = cast.reduce((a, b) =>
      Math.hypot(a.x - p.x, a.y - p.y) < Math.hypot(b.x - p.x, b.y - p.y) ? a : b,
    );
    select(cast.indexOf(item));
    drag.current = { item, dx: item.x - p.x, dy: item.y - p.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e) {
    if (!drag.current || sample || playing) return;
    const { item, dx, dy } = drag.current,
      p = point(e);
    change(item, {
      x: Math.round(Math.min(540, Math.max(0, p.x + dx))),
      y: Math.round(Math.min(960, Math.max(0, p.y + dy))),
    });
  }
  return (
    <div className="grid items-start gap-5 md:grid-cols-[minmax(275px,390px)_1fr]">
      <div className="panel">
        <canvas
          className="mx-auto block w-full rounded-xl"
          style={{ maxWidth: 330, touchAction: sample ? 'auto' : 'none' }}
          aria-label="Portrait preview"
          ref={canvas}
          width="540"
          height="960"
          onPointerDown={grab}
          onPointerMove={move}
          onLostPointerCapture={() => (drag.current = null)}
        />
        <input
          type="range"
          aria-label="Timeline"
          style={{ accentColor: '#c5f775' }}
          min="0"
          max={total - 1}
          value={frame}
          onChange={(e) => jump(+e.target.value)}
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
              <p className="hint">Positions are reused by scene number and character ID on this device.</p>
            </div>
          )}
          {!!missing.length && (
            <p className="mt-3 text-amber-200">Upload references for {missing.join(', ')}</p>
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
                disabled={!!missing.length}
                onClick={() =>
                  download('render.json', {
                    manifest: story,
                    layout,
                    records: library.rows
                      .filter((r) => required.includes(r.id))
                      .map(({ id, image }) => ({ id, image })),
                  })
                }
              >
                Save render.json
              </button>
            </>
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
