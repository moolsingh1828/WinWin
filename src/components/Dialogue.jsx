import React, { useState } from 'react';
import { piperModel } from '../voices.js';
import { blank } from '../library.js';
import { planDialogue, renderBundle } from '../dialogue.js';
import { layoutKey, commitBoard, readBoard } from '../production.js';

const example = `Atharv: Namaste Aarya! Meri chocolate kahan hai?
Aarya: अरे, मुझे क्या पता?
Atharv: Toh tumhare muh par chocolate kaise lagi?
Aarya: Woh... scientific experiment tha!`;
const exampleReadings = [
  'नमस्ते आर्या! मेरी चॉकलेट कहाँ है?',
  'अरे, मुझे क्या पता?',
  'तो तुम्हारे मुँह पर चॉकलेट कैसे लगी?',
  'वो... साइंटिफिक एक्सपेरिमेंट था!',
];
export default function Dialogue({
  registry,
  rows,
  source,
  setSource,
  storageKey,
  update,
  setTab,
  download,
}) {
  const [failure, fail] = useState('');
  const background =
    source.background ??
    (registry.backgrounds.includes('bg_night_camp') ? 'bg_night_camp' : registry.backgrounds[0] || '');
  const plan = planDialogue({ ...source, background }, registry, rows);
  const patch = (values) => {
    fail('');
    setSource({ ...source, ...values });
  };
  const readings = source.readings || {};
  const lineKey = (s, i) => JSON.stringify([i, s.speaker, s.explain_line]);
  function exportSpeech() {
    const bundle = renderBundle(plan, rows);
    const spoken = plan.manifest.scenes.map((s, i) => readings[lineKey(s, i)]?.trim() || null);
    if (spoken.some(Boolean)) bundle.spoken = spoken;
    download('render.json', bundle);
  }
  function open() {
    try {
      const { manifest, layout } = plan;
      const board = readBoard(localStorage);
      const key = layoutKey(manifest.title);
      const draft = { text: JSON.stringify(manifest, null, 2), decisions: {} };
      const exists = localStorage.getItem(key) !== null;
      if (
        !confirm(
          'Replace the current working draft' +
            (exists ? ' and the saved layout for “' + manifest.title + '”' : '') +
            '? Saved production snapshots stay unchanged.',
        )
      )
        return;
      commitBoard(localStorage, board, board, { [key]: layout, [storageKey]: draft });
      update(draft);
      setTab(4);
    } catch (e) {
      fail(e.message);
    }
  }
  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <article className="panel space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2>Paste dialogue</h2>
          <button
            onClick={() => {
              if (!source.text || confirm('Replace the dialogue and cast choices with the example?')) {
                const draft = { ...source, background, text: example, choices: {} };
                const scenes = planDialogue(draft, registry, rows).manifest?.scenes || [];
                const readings = Object.fromEntries(
                  scenes.map((s, i) => [lineKey(s, i), exampleReadings[i]]),
                );
                patch({ ...draft, readings });
              }
            }}
          >
            Try example
          </button>
        </div>
        <label>
          Episode title
          <input value={source.title} onChange={(e) => patch({ title: e.target.value })} />
        </label>
        <label>
          Background
          <select value={background} onChange={(e) => patch({ background: e.target.value })}>
            {registry.backgrounds.map((id) => (
              <option key={id} value={id}>
                {rows.find((p) => p.id === id)?.name || blank(id).name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Dialogue
          <textarea
            className="min-h-60"
            placeholder={example}
            value={source.text}
            onChange={(e) => patch({ text: e.target.value })}
          />
        </label>
        <p className="hint">
          Use one Name: dialogue per line. Hindi, Hinglish and English work locally. The text stays in this
          tab until you open the plan or download it.
        </p>
        {plan.cast.map((c) => (
          <label key={c.key}>
            {c.name}
            {c.temporary ? ' · temporary stand-in' : c.ambiguous ? ' · multiple matches' : ''}
            <select
              value={c.id}
              onChange={(e) => patch({ choices: { ...source.choices, [c.key]: e.target.value } })}
            >
              <option value="">Choose character</option>
              {plan.names.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {p.id}
                </option>
              ))}
            </select>
          </label>
        ))}
      </article>
      <article className="panel space-y-4">
        <h2>Shot plan</h2>
        {plan.errors.length > 0 && (
          <ul role="alert" className="text-amber-200">
            {plan.errors.map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
        )}
        {plan.manifest && (
          <>
            <p>
              {plan.manifest.scenes.length} shots · ~{(plan.frames / 30).toFixed(1)} seconds · 30 fps
            </p>
            <div className="max-h-96 space-y-3 overflow-auto">
              {plan.manifest.scenes.map((s, i) => {
                const pose = plan.layout[i + '_' + s.speaker];
                return (
                  <section key={i} className="border-b border-zinc-700 pb-3">
                    <strong>
                      {i + 1} · {plan.cast.find((c) => c.id === s.speaker).name}
                    </strong>
                    <p>{s.explain_line}</p>
                    <details>
                      <summary>Adjust pronunciation</summary>
                      <label>
                        Spoken text for shot {i + 1}
                        <input
                          placeholder="Optional Hindi spelling · captions stay unchanged"
                          value={readings[lineKey(s, i)] || ''}
                          onChange={(e) =>
                            patch({ readings: { ...readings, [lineKey(s, i)]: e.target.value } })
                          }
                        />
                      </label>
                    </details>
                    <p className="hint">
                      {pose ? pose.action + ' · ' + pose.expression : 'Still image'} ·{' '}
                      {plan.layout[i + '_camera']} · {(s.durationFrames / 30).toFixed(1)}s · {s.vo_file}
                    </p>
                  </section>
                );
              })}
            </div>
            {!!plan.missing.length && (
              <p role="alert" className="text-amber-200">
                Add artwork or switch assets before export. Missing {plan.missing.join(', ')}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <button className="primary" onClick={open}>
                Open in Video studio
              </button>
              <button disabled={!!plan.missing.length} onClick={exportSpeech}>
                Save render.json
              </button>
            </div>
            <details>
              <summary>Create a reel on your PC</summary>
              <p className="hint">
                Install Node.js 22.12+, Python, FFmpeg and ffprobe. Run these commands once in the project
                folder to install the local renderer and download both Hindi voices.
              </p>
              <pre className="whitespace-pre-wrap break-all text-xs">{'npm install\nnpm run setup:hi'}</pre>
              <p className="hint">
                Each voice needs an .onnx model and matching .onnx.json configuration. Custom characters need
                their own files. Use Hindi spelling for more predictable pronunciation.
              </p>
              {plan.cast.map((c) => (
                <p key={c.id} className="hint break-all">
                  {c.name} · voices/{piperModel(c.id)}.onnx
                </p>
              ))}
              <p className="hint">
                Save render.json here to include pronunciation edits. Video studio uses the original dialogue.
                Move the file to the project folder. Check audio and timing without making a video first.
              </p>
              <code>npm run reel -- render.json --review</code>
              <p className="hint">
                Listen to the WAV in out/. When ready, run the following command to reuse the voices and
                export an MP4.
              </p>
              <code>npm run reel -- render.json</code>
              <p className="hint">
                For a quick test with the default cast and night camp, replace render.json with a UTF-8
                script.txt containing one Name: dialogue per line.
              </p>
            </details>
          </>
        )}
        {failure && <p role="alert">{failure}</p>}
      </article>
    </div>
  );
}
