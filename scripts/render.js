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
import { extendCatalog, profile, referenceImages, referenceKeys } from '../src/library.js';
import { resolveManifest } from '../src/resolver.js';
async function render() {
  const { createCanvas, loadImage } = await import('@napi-rs/canvas').catch(() => {
    throw Error('Run npm install --no-save --no-package-lock @napi-rs/canvas@1.2.1 first.');
  });
  const duo = process.argv[2] === '--taali';
  const file = duo ? null : process.argv[2];
  const canvas = createCanvas(1080, 1920);
  const images = new Map();
  let story = duo ? taali : demo,
    paint;
  if (file) {
    const { manifest, records, layout } = JSON.parse(readFileSync(file, 'utf8'));
    const rows = records.map(profile);
    const seed = JSON.parse(readFileSync(new URL('../public/registry.json', import.meta.url), 'utf8'));
    const report = resolveManifest(manifest, extendCatalog(seed, rows), {}, { fromExport: true });
    if (!report.valid) throw Error(JSON.stringify(report.errors));
    story = report.manifest;
    const sources = referenceImages(rows);
    for (const key of referenceKeys(story.scenes, layout || {})) {
      const src = sources.get(key);
      if (!src && builtIn.includes(key)) continue;
      if (!src) throw Error('Missing image for ' + key);
      images.set(key, await loadImage(Buffer.from(src.split(',')[1], 'base64')));
    }
    paint = draftPainter(canvas, images, layout || {}, () => createCanvas(1, 1));
  } else paint = (duo ? taaliPainter : painter)(canvas, () => createCanvas(1, 1));
  mkdirSync('out', { recursive: true });
  const name = 'out/' + (file ? 'draft' : duo ? 'Taali' : 'Jugnu');
  const destination = name + '.mp4',
    temp = name + '.' + process.pid + '.mp4';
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
    for (const shot of timeline(story)) {
      console.log('Scene', shot.i + 1, '·', shot.durationFrames, 'frames');
      for (let i = shot.start; i < shot.end; i++) {
        if (file) paint(shot, i);
        else paint(i / 30);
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
render().catch((e) => {
  console.error(
    e.code === 'ENOENT' && e.path === 'ffmpeg' ? 'Install FFmpeg and add it to PATH.' : e.message,
  );
  process.exitCode = 1;
});
