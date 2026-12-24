import { pathToFileURL } from 'node:url';
import { imagePool, assetCache } from '../src/reuse.js';
import { artStore } from './art-store.js';
import { actorSpecs, actorPixels } from '../src/jugnu.js';
import { rendererVersion, planScenes, assemble } from './cache.js';
import { readFileSync, writeFileSync, mkdirSync, existsSync, renameSync, rmSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import {
  builtIn,
  taali,
  taaliScore,
  taaliPainter,
  painter,
  demo,
  timeline,
  draftPainter,
} from '../src/jugnu.js';
import { extendCatalog, profile, referenceImages, sceneReferences } from '../src/library.js';
import { resolveManifest } from '../src/resolver.js';
export async function render(args = process.argv.slice(2)) {
  const flags = args.filter((a) => a.startsWith('--'));
  const files = args.filter((a) => !a.startsWith('--'));
  const duo = flags.includes('--taali');
  const planOnly = flags.includes('--plan');
  const prepare = flags.includes('--prepare-assets');
  const delta = prepare || planOnly || flags.includes('--delta') || flags.includes('--refresh');
  if (
    flags.some((f) => !['--taali', '--plan', '--delta', '--refresh', '--prepare-assets'].includes(f)) ||
    files.length > 1 ||
    (duo && (delta || files.length))
  )
    throw Error('Choose a render.json file or --taali.');
  const file = files[0] || (delta ? 'render.json' : null);
  const store = file ? artStore({ refresh: flags.includes('--refresh') }) : null;
  const cache = assetCache({ store });
  function stats() {
    console.log(
      'Character artwork · built',
      cache.stats.built,
      '· memory hits',
      cache.stats.memoryHits,
      '· disk hits',
      cache.stats.diskHits,
      '· written',
      store.stats.written,
    );
    if (store.stats.invalid) console.warn('Invalid entries regenerated:', store.stats.invalid);
    if (store.stats.skipped)
      console.warn('Character cache full or unavailable. Uncached poses:', store.stats.skipped);
  }
  let story = duo ? taali : demo,
    layout = {},
    sources = new Map(),
    plan;
  if (file) {
    const input = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    layout = input.layout || {};
    const rows = input.records.map(profile);
    const seed = JSON.parse(readFileSync(new URL('../public/registry.json', import.meta.url), 'utf8'));
    const report = resolveManifest(input.manifest, extendCatalog(seed, rows), {}, { fromExport: true });
    if (!report.valid) throw Error(JSON.stringify(report.errors));
    story = report.manifest;
    sources = referenceImages(rows);
    if (delta) {
      plan = await planScenes(story, layout, sources, rendererVersion(), {
        refresh: flags.includes('--refresh'),
      });
      for (const p of plan) {
        console.log('Scene', p.i + 1, p.action, p.earlier === undefined ? '' : 'scene ' + (p.earlier + 1));
        if (p.missing.length) console.warn('Missing planned audio (silent export)', p.missing.join(', '));
      }
      console.log(
        'Frames requiring rendering',
        plan.reduce((n, p) => n + (p.action === 'build' ? p.frames : 0), 0),
      );
      if (planOnly) {
        const shots = timeline(story);
        let found = 0,
          shared = 0,
          checks = 0;
        const unique = new Set();
        outer: for (const entry of plan) {
          if (entry.action !== 'build') continue;
          const shot = shots[entry.i];
          if (shot.durationFrames * shot.characters.length > 100000 - checks) {
            checks = 100001;
            break outer;
          }
          checks += shot.durationFrames * shot.characters.length;
          for (const spec of actorSpecs(shot, layout, sources)) {
            if (unique.has(spec.key)) {
              shared++;
              continue;
            }
            unique.add(spec.key);
            if (store.has(spec.key)) found++;
          }
        }
        if (checks > 100000) console.log('Character estimate skipped for large timeline.');
        else
          console.log(
            'Character artwork · on disk',
            found,
            '· missing',
            unique.size - found,
            '· repeated',
            shared,
            '· checked for integrity during use',
          );
        return;
      }
    }
  }
  const { createCanvas, loadImage } = await import('@napi-rs/canvas').catch(() => {
    throw Error('Run npm install --no-save --no-package-lock @napi-rs/canvas@1.2.1 first.');
  });
  const canvas = createCanvas(1080, 1920);
  const shots = timeline(story);
  if (prepare) {
    const ctx = canvas.getContext('2d');
    for (const entry of plan) {
      if (entry.action !== 'build') continue;
      for (const spec of actorSpecs(shots[entry.i], layout, sources)) actorPixels(ctx, spec, cache);
    }
    stats();
    return;
  }
  const decoded = imagePool(async (key) => loadImage(Buffer.from(sources.get(key).split(',')[1], 'base64')));
  async function paintDraft(keys) {
    const images = new Map();
    for (const key of keys) {
      const src = sources.get(key);
      if (!src && builtIn.includes(key)) continue;
      if (!src) throw Error('Missing image for ' + key);
      images.set(key, await decoded.get(key));
    }
    return draftPainter(canvas, images, layout, () => createCanvas(1, 1), cache);
  }
  if (delta) {
    const draft = await assemble(plan, async (i, destination) => {
      const paint = await paintDraft(sceneReferences(story.scenes[i], i, layout));
      await encode(canvas, [shots[i]], paint, destination, true, false, true);
    });
    stats();
    return draft;
  }
  const paint = file
    ? async (shot) => paintDraft(sceneReferences(shot, shot.i, layout))
    : (duo ? taaliPainter : painter)(canvas, () => createCanvas(1, 1));
  mkdirSync('out', { recursive: true });
  const name = 'out/' + (file ? 'draft' : duo ? 'Taali' : 'Jugnu');
  await encode(canvas, shots, paint, name + '.mp4', !!file, duo, false);
  if (file) stats();
}
async function encode(canvas, shots, paint, destination, file, duo, segment) {
  const temp = destination + '.' + process.pid + '.mp4';
  if (existsSync(destination)) throw Error('Move ' + destination + ' before rendering again.');
  const sound = temp + '.pcm';
  if (duo) writeFileSync(sound, Buffer.from(taaliScore().buffer));
  const child = spawn(
    'ffmpeg',
    [
      '-v',
      'error',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgba',
      '-s',
      '1080x1920',
      '-r',
      '30',
      '-i',
      'pipe:0',
      ...(duo
        ? ['-f', 'f32le', '-ar', '48000', '-ac', '1', '-i', sound, '-c:a', 'aac', '-b:a', '160k']
        : ['-an']),
      '-vf',
      'scale=out_color_matrix=bt709,format=yuv420p',
      '-colorspace',
      'bt709',
      '-color_primaries',
      'bt709',
      '-color_trc',
      'bt709',
      '-c:v',
      'libx264',
      '-threads',
      '4',
      '-preset',
      'veryfast',
      '-crf',
      '17',
      ...(segment ? ['-bf', '0', '-video_track_timescale', '30000'] : []),
      '-movflags',
      '+faststart',
      temp,
    ],
    { stdio: ['pipe', 'ignore', 'inherit'] },
  );
  const finished = once(child, 'close')
    .then(([code]) => code)
    .catch(() => -1);
  child.stdin.on('error', () => {});
  try {
    await once(child, 'spawn');
    for (const shot of shots) {
      const draw = file && !segment ? await paint(shot) : paint;
      console.log('Scene', shot.i + 1, '·', shot.durationFrames, 'frames');
      for (let i = shot.start; i < shot.end; i++) {
        if (file) draw(shot, i);
        else draw(i / 30);
        const pixels = canvas.getContext('2d').getImageData(0, 0, 1080, 1920).data;
        await new Promise((resolve, reject) => child.stdin.write(pixels, (e) => (e ? reject(e) : resolve())));
      }
    }
    child.stdin.end();
    if ((await finished) !== 0) throw Error('FFmpeg encoding failed.');
    renameSync(temp, destination);
    console.log('Saved', destination);
  } finally {
    if (child.exitCode === null) child.kill();
    await finished;
    if (duo) rmSync(sound, { force: true });
    rmSync(temp, { force: true });
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) render().catch((e) => {
  console.error(
    e.code === 'ENOENT' && e.path === 'ffmpeg' ? 'Install FFmpeg and add it to PATH.' : e.message,
  );
  process.exitCode = 1;
});
