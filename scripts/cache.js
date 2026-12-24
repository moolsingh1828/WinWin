import { createHash } from 'node:crypto';
import {
  createReadStream,
  readFileSync,
  writeFileSync,
  renameSync,
  rmSync,
  mkdirSync,
  existsSync,
  statSync,
} from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { sceneReferences } from '../src/library.js';
import { builtIn } from '../src/jugnu.js';
import { shotLayout } from '../src/production.js';

const digest = (value) => createHash('sha256').update(value).digest('hex');
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, canonical(value[key])]),
    );
  return value;
}
export function rendererVersion() {
  const hash = createHash('sha256');
  for (const path of [
    './render.js',
    './cache.js',
    '../src/jugnu.js',
    '../src/rig.js',
    '../src/keyframes.js',
    '../src/library.js',
    '../src/production.js',
  ]) {
    hash.update(readFileSync(new URL(path, import.meta.url)));
  }
  const ffmpeg = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8', windowsHide: true });
  let canvas = 'unavailable';
  try {
    canvas = createRequire(import.meta.url)('@napi-rs/canvas/package.json').version;
  } catch {}
  return hash
    .update(
      JSON.stringify([process.platform, process.arch, process.version, canvas, ffmpeg.stdout || 'no-ffmpeg']),
    )
    .digest('hex');
}
export function signatures(story, layout, sources, version) {
  const assets = new Map();
  return story.scenes.map((s, i) => {
    const refs = sceneReferences(s, i, layout).map((key) => {
      if (!assets.has(key)) {
        if (!sources.has(key) && !builtIn.includes(key)) throw Error('Missing image for ' + key);
        assets.set(key, sources.has(key) ? digest(sources.get(key)) : 'built-in');
      }
      return [key, assets.get(key)];
    });
    const input = {
      version,
      refs,
      frames: s.durationFrames,
      caption: s.explain_line,
      speaker: s.speaker,
      settings: shotLayout(s, layout, i, 0),
    };
    return digest(JSON.stringify(canonical(input)));
  });
}
async function checksum(file) {
  const h = createHash('sha256');
  for await (const buffer of createReadStream(file)) h.update(buffer);
  return h.digest('hex');
}
export async function verified(file) {
  try {
    const sum = readFileSync(file + '.sha256', 'utf8');
    return statSync(file).size > 0 && sum === (await checksum(file));
  } catch {
    return false;
  }
}
export async function planScenes(
  story,
  layout,
  sources,
  version,
  { dir = 'out/scene-cache', refresh = false } = {},
) {
  const hashes = signatures(story, layout, sources, version);
  const seen = new Map(),
    plan = [];
  for (const [i, key] of hashes.entries()) {
    const scene = story.scenes[i],
      file = join(dir, key + '.mp4');
    const earlier = seen.get(key);
    const action = earlier !== undefined ? 'repeat' : !refresh && (await verified(file)) ? 'reuse' : 'build';
    if (earlier === undefined) seen.set(key, i);
    const audio = [
      ...(scene.explain_line.trim() ? [scene.vo_file] : []),
      ...scene.sfx_cues.map((c) => c.id),
      scene.bgm,
    ].filter(Boolean);
    const missing = audio.filter((id) =>
      id.startsWith('audio/')
        ? !existsSync(id)
        : !['wav', 'mp3', 'ogg', 'm4a'].some((ext) => existsSync('audio/' + id + '.' + ext)),
    );
    plan.push({ i, key, file, action, earlier, missing, frames: scene.durationFrames });
  }
  return plan;
}
// Only publish a cache entry after the encoder exits cleanly.
export async function buildScenes(plan, encode) {
  for (const entry of plan) {
    if (entry.action !== 'build') continue;
    const file = entry.file,
      temp = file + '.' + process.pid + '.tmp.mp4';
    try {
      await encode(entry.i, temp);
      if (!statSync(temp).size) throw Error('Empty scene output');
      writeFileSync(temp + '.sha256', await checksum(temp));
      renameSync(temp, file);
      renameSync(temp + '.sha256', file + '.sha256');
    } finally {
      rmSync(temp, { force: true });
      rmSync(temp + '.sha256', { force: true });
    }
  }
}
export async function assemble(plan, encode) {
  const dir = 'out/scene-cache';
  mkdirSync(dir, { recursive: true });
  await buildScenes(plan, encode);
  const list = join(dir, 'order-' + process.pid + '.txt');
  const temp = 'out/episode-' + process.pid + '.tmp.mp4';
  let destination = 'out/draft.mp4',
    index = 1;
  while (existsSync(destination)) destination = 'out/draft-' + ++index + '.mp4';
  try {
    writeFileSync(
      list,
      plan.map((e) => "file '" + e.key + ".mp4'\nduration " + (e.frames / 30).toFixed(9) + '\n').join(''),
    );
    const result = spawnSync(
      'ffmpeg',
      [
        '-v',
        'error',
        '-n',
        '-f',
        'concat',
        '-safe',
        '1',
        '-i',
        resolve(list),
        '-map',
        '0:v:0',
        '-c:v',
        'copy',
        '-video_track_timescale',
        '30000',
        '-movflags',
        '+faststart',
        temp,
      ],
      { stdio: 'inherit' },
    );
    if (result.error) throw result.error;
    if (result.status !== 0) throw Error('Assembly failed. Valid scene files are still available.');
    if (existsSync(destination)) throw Error('Output path already in use.');
    renameSync(temp, destination);
    console.log('Saved', destination);
    return destination;
  } finally {
    rmSync(list, { force: true });
    rmSync(temp, { force: true });
  }
}
