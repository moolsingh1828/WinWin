import Dialogue from './components/Dialogue.jsx';
import Production from './components/Production.jsx';
import React, { useEffect, useState, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import 'tailwindcss/tailwind.css';
import ManifestImporter from './components/ManifestImporter.jsx';
import AudioPlanner from './components/AudioPlanner.jsx';
import { resolveManifest } from './resolver.js';

import VideoStudio from './components/VideoStudio.jsx';
import CharacterLibrary, { useLibrary } from './components/CharacterLibrary.jsx';
import { extendCatalog, newScene } from './library.js';

const sample = JSON.stringify(
  {
    title: 'The missing crown',
    asset_requests: [{ id: 'prop_lantern', description: 'A brass lantern with warm amber glass.' }],
    scenes: [
      {
        background: 'bg_jungle_clearing',
        characters: ['char_sheru_bhai', 'char_lomdi'],
        props: ['prop_crown'],
        explain_line: 'Sheru Bhai ne apna taaj ek pal ke liye utaara.',
        vo_file: 'audio/vo_01.wav',
        sfx_cues: [{ id: 'sfx_whoosh', atFrame: 12 }],
        bgm: 'bgm_tension_loop',
        bgm_duck_db: -12,
        durationFrames: 135,
      },
      {
        background: 'bg_night_camp',
        characters: ['char_sheru_bhai'],
        props: ['prop_lantern'],
        explain_line: 'Raat hui toh taaj ki jagah sirf ek suraag mila.',
        vo_file: 'audio/vo_02.wav',
        sfx_cues: [],
        bgm: 'bgm_tension_loop',
        bgm_duck_db: -16,
        durationFrames: 150,
      },
    ],
  },
  null,
  2,
);

const storageKey = 'delta-compiler/v1';
function initial() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (typeof saved?.text === 'string' && saved.decisions && typeof saved.decisions === 'object')
      return saved;
  } catch {}
  return { text: sample, decisions: {} };
}
function download(name, body) {
  const json = name.endsWith('.json');
  const blob = new Blob([json ? JSON.stringify(body, null, 2) : body], {
    type: json ? 'application/json' : 'text/plain;charset=utf-8',
  });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function App() {
  const [seed, setRegistry] = useState(null);
  const [failure, setFailure] = useState(false);
  const [draft, update] = useState(initial);
  const [saved, setSaved] = useState(true);
  const [source, setSource] = useState({ title: 'My episode', text: '', choices: {} });
  const [tab, setTab] = useState(2);
  const library = useLibrary(),
    guard = useRef(null);
  useEffect(() => {
    fetch('./registry.json', { cache: 'no-store' })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((r) => {
        if (resolveManifest(sample, r).errors.some((e) => e.code === 'registry')) throw Error();
        setRegistry(r);
      })
      .catch(() => setFailure(true));
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(draft));
      setSaved(true);
    } catch {
      setSaved(false);
    }
  }, [draft]);
  if (!seed || library.status === 'Loading')
    return (
      <main className="p-12">
        {failure ? 'Cannot read registry.json. Check the static build and reload.' : 'Opening catalog…'}
      </main>
    );
  const registry = extendCatalog(seed, library.rows);
  const archived = new Set(library.rows.filter((r) => r.archived).map((r) => r.id));
  const active = {
    ...registry,
    characters: registry.characters.filter((id) => !archived.has(id)),
    backgrounds: registry.backgrounds.filter((id) => !archived.has(id)),
  };
  const report = resolveManifest(draft.text, registry, draft.decisions);
  const replace = (text) => update({ text, decisions: {} });
  const revise = (manifest) => update({ ...draft, text: JSON.stringify(manifest, null, 2) });
  const decide = (id, status) => update({ ...draft, decisions: { ...draft.decisions, [id]: status } });
  const count = registry.characters.length + registry.backgrounds.length + registry.essentials.length;
  return (
    <div className="min-h-screen">
      <header className="border-b border-[#343b3d] bg-[#111719]">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-5 py-4 sm:px-9">
          <div className="flex items-center gap-3">
            <svg width="35" height="35" viewBox="0 0 36 36" aria-hidden="true">
              <rect width="36" height="36" rx="10" fill="#c5f775" />
              <path d="M6 27 18 6l12 21H6zm8-5h8l-4-7z" fillRule="evenodd" fill="#17221a" />
            </svg>
            <div>
              <div className="font-bold tracking-tight">
                Delta <span className="font-normal text-zinc-400">/ ReelDesk</span>
              </div>
              <p className="eyebrow">Production studio</p>
            </div>
          </div>
          <div className="flex items-center gap-4 text-xs text-zinc-400">
            <span className="hidden sm:block">{count} catalog IDs</span>
            <span className={saved ? 'text-lime-200' : 'text-amber-300'}>
              ● {saved ? 'Draft saved' : 'Session only'}
            </span>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-5 py-7 sm:px-9">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          {tab === 6
            ? 'Script to scenes'
            : tab === 5
              ? 'Production overview'
              : tab === 4
                ? 'Video studio'
                : tab >= 2
                  ? 'Production library'
                  : 'Registry-First Delta Video Compiler'}
        </h1>
        <p className="mt-2 text-sm text-zinc-400">
          Reuse your catalog, review new assets and plan narration before rendering locally.
        </p>
        <nav className="my-6 flex flex-wrap items-center gap-2 border-b border-[#30383b] pb-4">
          {[
            'Characters',
            'Backgrounds',
            'Script to scenes',
            'Manifest',
            'Audio plan',
            'Video studio',
            'Production',
          ].map((label, pos) => {
            const i = [2, 3, 6, 0, 1, 4, 5][pos];
            return (
              <button
                key={label}
                aria-pressed={tab === i}
                className={tab === i ? 'primary' : ''}
                disabled={i === 1 && !report.valid && tab !== 1}
                onClick={() => {
                  if (tab === i || ((tab === 2 || tab === 3) && !guard.current())) return;
                  if (i === 1 && report.valid) revise(report.manifest);
                  setTab(i);
                }}
              >
                0{pos + 1} &nbsp;{label}
              </button>
            );
          })}
          <button
            disabled={!active.backgrounds.length}
            onClick={() => {
              if ((tab === 2 || tab === 3) && !guard.current()) return;
              const title = prompt(
                'Name your new script. This replaces your current draft. Export it first if you want to keep it.',
              );
              if (!title?.trim() || !confirm('Replace the current draft with “' + title.trim() + '”?'))
                return;
              replace(
                JSON.stringify(
                  { title: title.trim(), asset_requests: [], scenes: [newScene(active.backgrounds[0], 0)] },
                  null,
                  2,
                ),
              );
              setTab(0);
            }}
          >
            + New script
          </button>
          <span className="ml-auto font-mono text-xs text-zinc-400">9:16 · 1080 × 1920 · 30 FPS</span>
        </nav>
        {tab === 6 ? (
          <Dialogue
            registry={active}
            rows={library.rows}
            {...{ source, setSource, storageKey, update, setTab, download }}
          />
        ) : tab === 5 ? (
          <Production {...{ registry, library, report, update, storageKey, setTab, download }} />
        ) : tab === 4 ? (
          <VideoStudio {...{ report, library, download }} />
        ) : tab === 0 ? (
          <ManifestImporter
            registry={active}
            {...{ report, decide, download }}
            text={draft.text}
            replace={replace}
            sample={sample}
            next={() => {
              revise(report.manifest);
              setTab(1);
            }}
          />
        ) : tab === 1 ? (
          <AudioPlanner
            rows={library.rows}
            {...{ registry, report, download, revise }}
            decisions={draft.decisions}
            text={draft.text}
          />
        ) : (
          <CharacterLibrary
            key={tab}
            group={tab === 2 ? 'characters' : 'backgrounds'}
            {...{ library, registry, guard, download }}
            text={draft.text}
            replace={(text) => update((prev) => ({ ...prev, text }))}
            requested={report.requests.map((r) => r.id)}
            goManifest={() => setTab(0)}
          />
        )}
        <footer className="mt-7 flex flex-wrap justify-between gap-3 border-t border-[#30383b] py-4 text-xs text-zinc-400">
          <span>Local worker · place manifest.json beside package.json</span>
          <code>
            npm run episode
            {count > seed.characters.length + seed.backgrounds.length + seed.essentials.length
              ? ' -- --registry=registry.local.json'
              : ''}
          </code>
        </footer>
      </main>
    </div>
  );
}
createRoot(document.getElementById('root')).render(<App />);
