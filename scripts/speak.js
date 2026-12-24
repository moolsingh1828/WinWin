import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import {
  constants,
  copyFileSync,
  readdirSync,
  rmdirSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { extendCatalog, profile } from '../src/library.js';
import { builtIn, positions } from '../src/jugnu.js';
import { resolveManifest } from '../src/resolver.js';
import { piperModel } from '../src/voices.js';
import { mixEpisode } from './mix.js';

const read = (file) => JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const digest = (data) => createHash('sha256').update(data).digest('hex');
const catalog = read(new URL('../public/registry.json', import.meta.url));

function run(command, args, cwd) {
  const result = spawnSync(command, args, {
    cwd,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 180000,
    maxBuffer: 32 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw Error(command + ' failed. ' + result.stderr.toString().slice(-500));
  return result.stdout;
}

// 24 kHz mono PCM, exactly 800 samples per frame. Four aperture levels plus closed.
export function mouthTrack(pcm) {
  const levels = [];
  let peak = 0;
  for (let start = 0; start < pcm.length; start += 1600) {
    const end = Math.min(start + 1600, pcm.length);
    let energy = 0;
    for (let j = start; j < end; j += 2) energy += pcm.readInt16LE(j) ** 2;
    const rms = Math.sqrt(energy / ((end - start) / 2));
    levels.push(rms);
    peak = Math.max(peak, rms);
  }
  if (peak < 32) throw Error('The speech engine returned silence.');
  return levels.map((level) => (level < peak * 0.045 ? 0 : Math.round(4 * Math.sqrt(level / peak)))).join('');
}

function measure(file) {
  return mouthTrack(
    run('ffmpeg', [
      '-v',
      'error',
      '-nostdin',
      '-i',
      file,
      '-ac',
      '1',
      '-ar',
      '24000',
      '-f',
      's16le',
      'pipe:1',
    ]),
  );
}

export function modelPath(id, exists = existsSync) {
  const custom = resolve('voices', id + '.onnx');
  return exists(custom) ? custom : resolve('voices', piperModel(id) + '.onnx');
}

function engineFor(id, flite, models) {
  if (flite) {
    const voice = id === 'char_lomdi' ? 'slt' : 'rms';
    return { voice, revision: 'flite-v1/' + voice };
  }
  const model = modelPath(id);
  if (!models.has(model)) {
    if (!existsSync(model) || !existsSync(model + '.json'))
      throw Error(
        'Provide a local Piper model and its matching configuration at ' + model + ' and ' + model + '.json',
      );
    models.set(model, digest(readFileSync(model)) + digest(readFileSync(model + '.json')));
  }
  return { model, revision: 'piper-v1/' + models.get(model) };
}

function synthesize(engine, text, dir) {
  writeFileSync(join(dir, 'line.txt'), text);
  if (engine.model) {
    const args = ['-m', engine.model, '-f', 'speech.wav', '-i', 'line.txt'];
    try {
      run('piper', args, dir);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      run('python', ['-m', 'piper_tts', ...args], dir);
    }
  } else {
    // Dialogue is data, never a filter expression or shell command.
    run(
      'ffmpeg',
      [
        '-v',
        'error',
        '-nostdin',
        '-f',
        'lavfi',
        '-i',
        'flite=textfile=line.txt:voice=' + engine.voice,
        'speech.wav',
      ],
      dir,
    );
  }
}

// Claim a nonempty directory atomically. A dead process leaves a unique marker,
// so a second recovery attempt cannot remove a newer owner's marker.
function claim(meta) {
  const lock = meta + '.lock';
  const pending = mkdtempSync(meta + '.pending-');
  const owner = process.pid + '-' + randomUUID();
  const until = Date.now() + 380000;
  const wait = new Int32Array(new SharedArrayBuffer(4));
  try {
    writeFileSync(join(pending, owner), '');
    for (;;) {
      try {
        renameSync(pending, lock);
        return () => {
          rmSync(join(lock, owner), { force: true });
          removeEmpty(lock);
        };
      } catch (e) {
        if (!['EEXIST', 'ENOTEMPTY', 'EPERM', 'EACCES'].includes(e.code)) throw e;
      }
      let entries;
      try {
        entries = readdirSync(lock);
      } catch (e) {
        if (e.code === 'ENOENT' && Date.now() < until) continue;
        throw e;
      }
      if (!entries.length) removeEmpty(lock);
      else {
        const marker = entries[0];
        if (entries.length !== 1 || !/^\d+-[a-f0-9-]{36}$/.test(marker))
          throw Error('Unrecognized speech lock at ' + lock);
        try {
          process.kill(Number(marker.split('-')[0]), 0);
        } catch (e) {
          if (e.code === 'ESRCH') {
            rmSync(join(lock, marker), { force: true });
            removeEmpty(lock);
          } else if (e.code !== 'EPERM') throw e;
        }
      }
      if (Date.now() >= until) throw Error('Timed out waiting for speech generation at ' + lock);
      Atomics.wait(wait, 0, 0, 100);
    }
  } finally {
    rmSync(pending, { recursive: true, force: true });
  }
}

function removeEmpty(dir) {
  try {
    rmdirSync(dir);
  } catch (e) {
    if (!['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes(e.code)) throw e;
  }
}

function publish(meta, key, suffix, checksum, mouth) {
  const temp = meta + '.' + randomUUID() + '.tmp';
  const signature = digest(JSON.stringify([key, suffix, checksum, mouth]));
  try {
    writeFileSync(temp, JSON.stringify({ version: 2, suffix, checksum, mouth, signature }), { flag: 'wx' });
    renameSync(temp, meta);
  } finally {
    rmSync(temp, { force: true });
  }
}

function cached(meta, key, base) {
  let data;
  try {
    data = read(meta);
  } catch (e) {
    if (e.code === 'ENOENT' || e instanceof SyntaxError) return null;
    throw e;
  }
  if (!data || typeof data.checksum !== 'string') return null;
  const suffix = data.suffix ?? '';
  if (typeof suffix !== 'string' || !/^(?:_[0-9a-f-]{36})?$/.test(suffix)) return null;
  const file = base + suffix + '.wav';
  if (!existsSync(file) || digest(readFileSync(file)) !== data.checksum) return null;
  const expected = digest(JSON.stringify([key, suffix, data.checksum, data.mouth]));
  if (
    data.version === 2 &&
    data.signature === expected &&
    typeof data.mouth === 'string' &&
    /^[0-4]+$/.test(data.mouth)
  )
    return { file, mouth: data.mouth, reused: true };
  // Re-measure legacy or damaged timings from verified audio without using Piper.
  const mouth = measure(file);
  publish(meta, key, suffix, data.checksum, mouth);
  return { file, mouth, reused: true };
}

function recording(engine, text) {
  const key = digest(JSON.stringify([engine.revision, text]));
  const base = 'audio/ww_' + key;
  const meta = 'out/speech/' + key + '.json';
  const unlock = claim(meta);
  try {
    const hit = cached(meta, key, base);
    if (hit) return hit;
    const dir = mkdtempSync('audio/.speech-');
    try {
      synthesize(engine, text, dir);
      const temp = join(dir, 'speech.wav');
      const mouth = measure(temp);
      const checksum = digest(readFileSync(temp));
      // Never overwrite an existing recording, even if it has a generated name.
      const suffix = existsSync(base + '.wav') ? '_' + randomUUID() : '';
      const file = base + suffix + '.wav';
      copyFileSync(temp, file, constants.COPYFILE_EXCL);
      publish(meta, key, suffix, checksum, mouth);
      return { file, mouth, reused: false };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  } finally {
    unlock();
  }
}

export function voiceEpisode(input, { flite = false } = {}) {
  const rows = input.records.map(profile);
  const registry = extendCatalog(catalog, rows);
  const checked = resolveManifest(input.manifest, registry, {}, { fromExport: true });
  if (!checked.valid) throw Error(checked.errors.map((e) => e.message).join(' '));
  const manifest = structuredClone(checked.manifest);
  const layout = structuredClone(input.layout || {});
  const models = new Map();
  const spoken = input.spoken;
  if (
    spoken !== undefined &&
    (!Array.isArray(spoken) ||
      spoken.length !== manifest.scenes.length ||
      spoken.some((line) => line !== null && typeof line !== 'string'))
  )
    throw Error('Pronunciation edits must match the shot list.');
  const jobs = manifest.scenes.map((scene, i) => {
    const text = spoken?.[i]?.trim() || scene.explain_line.trim();
    if (!text) return null;
    if (flite && /\p{Script=Devanagari}/u.test(text))
      throw Error('English test mode cannot pronounce Devanagari. Use a Hindi Piper model.');
    if (text.length > 4000 || text.includes('\0')) throw Error('Split dialogue in shot ' + (i + 1) + '.');
    return { text, engine: engineFor(scene.speaker || 'narrator', flite, models) };
  });
  mkdirSync('audio', { recursive: true });
  mkdirSync('out/speech', { recursive: true });
  let reused = 0;
  for (const [i, job] of jobs.entries()) {
    if (!job) continue;
    const scene = manifest.scenes[i];
    const clip = recording(job.engine, job.text);
    if (clip.reused) reused++;
    scene.vo_file = clip.file;
    scene.durationFrames = Math.max(clip.mouth.length + 6, ...scene.sfx_cues.map((c) => c.atFrame + 1));
    if (builtIn.includes(scene.speaker) && !rows.some((r) => r.id === scene.speaker && r.image)) {
      const key = i + '_' + scene.speaker;
      const actor = positions({ ...scene, i, start: 0 }, layout, 0).find((a) => a.id === scene.speaker);
      if (!actor.look)
        layout[key] = { x: actor.x, y: actor.y, size: actor.size, ...layout[key], mouth: clip.mouth };
    }
  }
  const valid = resolveManifest(manifest, registry, {}, { fromExport: true });
  if (!valid.valid) throw Error(valid.errors.map((e) => e.message).join(' '));
  return { bundle: { manifest, layout, records: input.records, spoken }, reused };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const args = process.argv.slice(2);
    const files = args.filter((a) => !a.startsWith('--'));
    if (files.length > 1 || args.some((a) => a.startsWith('--') && a !== '--english-test'))
      throw Error('Use npm run speak -- render.json [--english-test]');
    const { bundle, reused } = voiceEpisode(read(files[0] || 'render.json'), {
      flite: args.includes('--english-test'),
    });
    let file = 'out/voiced.json',
      n = 1;
    for (;;) {
      try {
        writeFileSync(file, JSON.stringify(bundle), { flag: 'wx' });
        break;
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
        file = 'out/voiced-' + ++n + '.json';
      }
    }
    console.log('Saved', file, '· reused clips', reused);
    mixEpisode([file]);
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
