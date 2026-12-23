import React, { useEffect, useRef, useState } from 'react';
import { defaultVoice, voiceKey, localVoices, getSettings, clipFrames, recordingName } from '../voices.js';

export default function VoicePanel({ scene, rows, patch, clip, onClip }) {
  const key = voiceKey(scene.speaker, rows);
  const [settings, change] = useState(() => {
    try {
      return getSettings(localStorage, key);
    } catch {
      return defaultVoice;
    }
  });
  const [voices, list] = useState([]),
    [message, status] = useState(''),
    [saved, persisted] = useState(true);
  const current = useRef(null),
    audio = useRef(null);
  const available = localVoices(voices, settings.language);
  const choice = available.find((v) => v.voiceURI === settings.uri);
  function cancel() {
    if (current.current) {
      current.current = null;
      window.speechSynthesis?.cancel();
    }
    if (audio.current) {
      audio.current.pause();
      audio.current.currentTime = 0;
    }
  }
  function stop() {
    cancel();
    status('');
  }
  useEffect(() => {
    const synth = window.speechSynthesis;
    const update = () => list(synth?.getVoices() || []);
    update();
    synth?.addEventListener?.('voiceschanged', update);
    return () => {
      synth?.removeEventListener?.('voiceschanged', update);
      cancel();
    };
  }, []);
  useEffect(() => {
    stop();
  }, [scene.explain_line]);
  function adjust(values) {
    stop();
    const next = { ...settings, ...values };
    change(next);
    try {
      localStorage.setItem('winwin-voice/v1/' + key, JSON.stringify(next));
      persisted(true);
    } catch {
      persisted(false);
    }
  }
  function preview() {
    stop();
    if (!choice || !window.SpeechSynthesisUtterance) return status('Choose an installed voice first.');
    const utterance = new window.SpeechSynthesisUtterance(scene.explain_line);
    Object.assign(utterance, {
      voice: choice,
      lang: settings.language,
      pitch: settings.pitch,
      rate: settings.rate,
    });
    current.current = utterance;
    const finish = (m) => {
      if (current.current === utterance) {
        current.current = null;
        status(m);
      }
    };
    utterance.onend = () => finish('Preview finished.');
    utterance.onerror = () => finish('This voice could not play. Check the installed language pack.');
    try {
      window.speechSynthesis.speak(utterance);
      status('Playing ' + choice.name);
    } catch {
      finish('Preview unavailable.');
    }
  }
  function load(file) {
    if (!file) return;
    stop();
    try {
      const path = recordingName(file.name);
      onClip({ url: URL.createObjectURL(file), path });
    } catch (e) {
      status(e.message);
    }
  }
  return (
    <div className="mt-4 rounded-xl border border-zinc-700 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3>Voice profile</h3>
        <code className="badge">{key}</code>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label>
          Speaker
          <select
            aria-label="Speaker"
            value={scene.speaker || ''}
            onChange={(e) => {
              stop();
              patch({ speaker: e.target.value || null });
            }}
          >
            <option value="">Narrator</option>
            {[...new Set(scene.characters)].map((id) => (
              <option key={id} value={id}>
                {rows.find((r) => r.id === id)?.name || id}
              </option>
            ))}
          </select>
        </label>
        <label>
          Language
          <select
            aria-label="Voice language"
            value={settings.language}
            onChange={(e) => adjust({ language: e.target.value, uri: '' })}
          >
            <option value="hi-IN">Hindi (India)</option>
            <option value="en-IN">English (India)</option>
            <option value="en-US">English (US)</option>
          </select>
        </label>
      </div>
      <label className="mt-3 block">
        Installed voice
        <select
          aria-label="Installed voice"
          value={settings.uri}
          onChange={(e) => adjust({ uri: e.target.value })}
        >
          <option value="">Choose a local voice</option>
          {!!settings.uri && !choice && (
            <option disabled value={settings.uri}>
              Saved voice unavailable
            </option>
          )}
          {available.map((v) => (
            <option key={v.voiceURI} value={v.voiceURI}>
              {v.name}
            </option>
          ))}
        </select>
      </label>
      <p className="hint">
        {available.length
          ? 'Try Hindi for Devanagari or English (India) for Roman-script Hinglish.'
          : 'No local voice found for this language. Install a device voice or use a recording below.'}
      </p>
      <div className="mt-3 grid grid-cols-2 gap-3">
        {['pitch', 'rate'].map((k) => (
          <label key={k}>
            {k === 'pitch' ? 'Pitch' : 'Speed'} · {settings[k].toFixed(2)}×
            <input
              aria-label={k === 'pitch' ? 'Pitch' : 'Speed'}
              type="range"
              min=".5"
              max="1.5"
              step=".05"
              value={settings[k]}
              onChange={(e) => adjust({ [k]: +e.target.value })}
            />
          </label>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button disabled={!choice || !scene.explain_line.trim()} onClick={preview}>
          Preview voice
        </button>
        <button onClick={stop}>Stop</button>
        <button className="plain" onClick={() => adjust(defaultVoice)}>
          Reset voice
        </button>
      </div>
      <p className="hint">
        Device speech is for preview only.{' '}
        {saved
          ? 'Settings follow this profile in this browser.'
          : 'Storage unavailable. Changes last for this session only.'}
      </p>
      <hr className="my-4 border-zinc-700" />
      <label>
        Local recording
        <input
          type="file"
          aria-label="Local recording"
          accept=".wav,.mp3,.m4a,.ogg"
          onChange={(e) => {
            load(e.target.files[0]);
            e.target.value = '';
          }}
        />
      </label>
      {clip && (
        <>
          <audio
            className="mt-2 w-full"
            ref={audio}
            key={clip.url}
            controls
            preload="metadata"
            src={clip.url}
            onPlay={() => {
              if (current.current) {
                current.current = null;
                window.speechSynthesis.cancel();
              }
            }}
            onError={() => status('Cannot play this recording. Choose a different audio file.')}
            onLoadedMetadata={(e) => {
              try {
                onClip({ ...clip, frames: clipFrames(e.currentTarget.duration) });
              } catch (err) {
                status(err.message);
              }
            }}
          />
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <button
              disabled={!clip.frames}
              onClick={() => {
                stop();
                patch({
                  vo_file: clip.path,
                  durationFrames: Math.max(clip.frames, ...scene.sfx_cues.map((c) => Number(c.atFrame) + 1)),
                });
              }}
            >
              Use recording and fit timing
            </button>
            <button
              className="plain"
              onClick={() => {
                stop();
                onClip(null);
              }}
            >
              Clear preview
            </button>
          </div>
          <p className="hint">
            {clip.path} · {clip.frames || '…'} frames. Timing keeps any later sound cues.
          </p>
        </>
      )}
      <p className="hint">
        Keep the file in your project’s audio/ folder. Only the filename and timing are saved. Preview files
        are released when you leave Audio plan.
      </p>
      <p role="status" className="text-sm text-lime-200">
        {message}
      </p>
    </div>
  );
}
