import React, { useRef, useState } from 'react';
import { transitions, moveKey, putKey } from '../keyframes.js';

export default function KeyframeEditor({ scene, actor, frame, change, seek, playing }) {
  const rail = useRef(null),
    drag = useRef(null);
  const [ghost, preview] = useState(null);
  const last = scene.durationFrames - 1,
    local = frame - scene.start;
  const keys = actor.keys || [];
  const marked = keys.some((k) => k.frame === local);
  const percent = (n) => (100 * n) / Math.max(1, last) + '%';
  const at = (e) => {
    const box = rail.current.getBoundingClientRect();
    return Math.max(0, Math.min(last, Math.round((last * (e.clientX - box.left)) / box.width)));
  };
  const go = (n) => seek(scene.start + n);
  function commit(from, to) {
    const updated = moveKey(keys, from, to, scene.durationFrames);
    const actual = updated[keys.findIndex((k) => k.frame === from)]?.frame;
    if (actual === undefined || actual === from) return;
    change(actor, { keys: updated });
    go(actual);
  }
  function point(e) {
    const target = drag.current;
    if (!target || target.pointer !== e.pointerId) return;
    const key = moveKey(keys, target.from, at(e), scene.durationFrames)[target.index];
    if (key) preview({ from: target.from, to: key.frame });
  }
  function end(e) {
    const target = drag.current;
    if (!target || target.pointer !== e.pointerId) return;
    drag.current = null;
    preview(null);
    if (e.type === 'pointerup' && Math.abs(e.clientX - target.x) > 2) commit(target.from, at(e));
  }
  const previous = keys.filter((k) => k.frame < local).at(-1);
  const next = keys.find((k) => k.frame > local);
  return (
    <fieldset disabled={playing} className="mt-4 min-w-0 rounded-xl border border-zinc-700 bg-[#101719] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3>Position and size</h3>
        <span className="font-mono text-xs text-lime-200">
          Frame {(ghost?.to ?? local) + 1} / {last + 1}
        </span>
      </div>
      <div className="mx-3 mt-4">
        <div
          ref={rail}
          className="relative h-12 cursor-crosshair rounded-lg"
          style={{
            touchAction: 'none',
            background: 'repeating-linear-gradient(90deg,#394546 0 1px,transparent 1px 10%),#202d30',
          }}
          onPointerDown={(e) => {
            if (!playing) go(at(e));
          }}
        >
          <span
            className="pointer-events-none absolute inset-y-0 w-px bg-lime-200"
            style={{ left: percent(ghost?.to ?? local) }}
          />
          {keys.map((k, index) => {
            const pos = ghost?.from === k.frame ? ghost.to : k.frame;
            return (
              <button
                type="button"
                key={index}
                aria-label={'Keyframe ' + (k.frame + 1)}
                aria-pressed={k.frame === local}
                title={'Frame ' + (pos + 1) + ' · drag or use arrow keys'}
                style={{
                  position: 'absolute',
                  top: '50%',
                  left: percent(pos),
                  transform: 'translate(-50%,-50%)',
                  background: 'transparent',
                  border: 0,
                  padding: 0,
                  width: 24,
                  height: 34,
                  touchAction: 'none',
                  cursor: 'grab',
                  zIndex: k.frame === local ? 3 : 1,
                  color: k.frame === local ? '#c5f775' : '#9ed8ff',
                  fontSize: 19,
                }}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  if (playing) return;
                  go(k.frame);
                  drag.current = { from: k.frame, index, x: e.clientX, pointer: e.pointerId };
                  e.currentTarget.setPointerCapture(e.pointerId);
                }}
                onPointerMove={point}
                onPointerUp={end}
                onPointerCancel={end}
                onLostPointerCapture={end}
                onKeyDown={(e) => {
                  if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
                    e.preventDefault();
                    commit(k.frame, k.frame + (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 10 : 1));
                  }
                }}
                onClick={(e) => {
                  if (e.detail === 0) go(k.frame);
                }}
              >
                ◆
              </button>
            );
          })}
        </div>
        <div className="mt-1 flex justify-between font-mono text-xs text-zinc-400">
          <span>0.00 s</span>
          <span>{keys.length} keys</span>
          <span>{(last / 30).toFixed(2)} s</span>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button disabled={!previous} onClick={() => go(previous.frame)} aria-label="Previous keyframe">
          ‹
        </button>
        <button disabled={!next} onClick={() => go(next.frame)} aria-label="Next keyframe">
          ›
        </button>
        <button
          className={marked ? '' : 'primary'}
          onClick={() =>
            change(actor, { keys: marked ? keys.filter((k) => k.frame !== local) : putKey(actor, local) })
          }
        >
          {marked ? 'Remove keyframe' : '+ Add keyframe'}
        </button>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <label>
          Scene frame
          <input
            type="number"
            min="1"
            max={last + 1}
            key={local}
            defaultValue={local + 1}
            onFocus={(e) => e.target.select()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
            }}
            onBlur={(e) => {
              const v = e.target.valueAsNumber;
              if (Number.isInteger(v) && v >= 1 && v <= last + 1) go(v - 1);
              else e.target.value = local + 1;
            }}
          />
        </label>
        <label>
          Interpolation
          <select
            value={actor.transition || 'Smooth'}
            onChange={(e) => change(actor, { transition: e.target.value })}
          >
            {transitions.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
      </div>
      <p className="hint">
        {keys.length
          ? 'Drag a diamond to retime it. Moving or resizing the character sets a key at the current frame.'
          : 'Add a keyframe, choose a later frame, then move or resize the character.'}
      </p>
    </fieldset>
  );
}
