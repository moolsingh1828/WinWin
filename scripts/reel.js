import { existsSync, readFileSync, writeFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { planDialogue, renderBundle } from '../src/dialogue.js';
import { extendCatalog, profile, referenceImages } from '../src/library.js';
import { resolveManifest } from '../src/resolver.js';
import { signatures } from './cache.js';
import { modelPath, voiceEpisode } from './speak.js';
import { mixEpisode } from './mix.js';
import { render } from './render.js';
import { finish } from './finish.js';

const registry = JSON.parse(readFileSync(new URL('../public/registry.json', import.meta.url)));
export function readScript(file, text) {
  const source = text.replace(/^\uFEFF/, '');
  const ext = extname(file).toLowerCase();
  if (ext === '.json') return JSON.parse(source);
  if (ext !== '.txt') throw Error('Use a dialogue .txt or a studio render.json file.');
  const plan = planDialogue(
    {
      title: basename(file, extname(file)),
      text: source,
      background: 'bg_night_camp',
    },
    registry,
  );
  if (plan.errors.length) throw Error(plan.errors.join('\n'));
  for (const c of plan.cast) console.log(c.name, '→', c.id);
  return renderBundle(plan, []);
}

export function validateInput(input) {
  if (!Array.isArray(input?.records)) throw Error('Download render.json from Script to scenes.');
  const rows = input.records.map(profile);
  const report = resolveManifest(input.manifest, extendCatalog(registry, rows), {}, { fromExport: true });
  if (!report.valid) throw Error(report.errors.map((e) => e.message).join('\n'));
  const story = report.manifest;
  if (story.scenes.some((s) => s.video_file || s.props.length))
    throw Error('The current renderer cannot draw props or imported video clips. Remove them before export.');
  signatures(story, input.layout || {}, referenceImages(rows), 'preflight');
  if (!story.scenes.some((s) => s.explain_line.trim()))
    throw Error('Add spoken dialogue before generating voices.');
  return story;
}

export async function checkTools(
  review = false,
  { doctor = false, run = spawnSync, exists = existsSync, canvas = () => import('@napi-rs/canvas') } = {},
) {
  const issues = [];
  const probe = (cmd, args) =>
    run(cmd, args, {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 15000,
      env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' },
    });
  function inspect(cmd, args) {
    const result = probe(cmd, args);
    if (result.error?.code === 'ENOENT') {
      issues.push(
        cmd + ' was not found on PATH. Install FFmpeg or reopen your terminal and IDE after installation.',
      );
    } else if (result.error || result.status !== 0) {
      issues.push(
        cmd +
          ' could not run. ' +
          (result.error?.message || result.stderr?.trim().slice(0, 200) || 'Exit ' + result.status),
      );
    } else {
      return result.stdout || '';
    }
  }
  const listing = inspect('ffmpeg', ['-hide_banner', '-encoders']);
  if (listing !== undefined) {
    const names = new Set(listing.split(/\r?\n/).map((line) => line.trim().split(/\s+/)[1]));
    const required = ['pcm_s16le', 'pcm_f32le', 'pcm_s24le'];
    if (!review) required.push('libx264', 'aac');
    const missing = required.filter((name) => !names.has(name));
    if (missing.length) issues.push('FFmpeg is installed but lacks these encoders: ' + missing.join(', '));
  }
  inspect('ffprobe', ['-version']);
  if (!review) {
    try {
      await canvas();
    } catch {
      issues.push('Canvas unavailable. Run npm install with dev dependencies.');
    }
  }
  if (doctor) {
    const piper = probe('piper', ['--help']);
    const available =
      piper.error?.code === 'ENOENT'
        ? probe('python', ['-m', 'piper_tts', '--help']).status === 0
        : piper.status === 0;
    if (!available)
      issues.push('Piper unavailable. Activate your virtual environment and run npm run setup:hi.');
    for (const id of ['char_lomdi', 'char_bhalu_bhai']) {
      const model = modelPath(id, exists);
      for (const path of [model, model + '.json']) {
        if (!exists(path)) issues.push('Missing voice file ' + path);
      }
    }
  }
  if (issues.length) throw Error(issues.join('\n'));
}

// Carry the exact paths returned by this run. Previous numbered exports may belong to other stories.
export async function produce(
  input,
  review,
  stages = { checkTools, voiceEpisode, mixEpisode, render, finish },
) {
  const started = performance.now();
  validateInput(input);
  await stages.checkTools(review);
  const speechStart = performance.now();
  const { bundle, reused } = stages.voiceEpisode(input);
  const speechEnd = performance.now();
  mkdirSync('out', { recursive: true });
  const file = join(mkdtempSync('out/run-'), 'voiced.json');
  writeFileSync(file, JSON.stringify(bundle), { flag: 'wx' });
  console.log('Timed plan', file, '· reused speech clips', reused);
  const mixStart = performance.now();
  const audio = stages.mixEpisode([file]);
  const mixEnd = performance.now();
  if (!audio) throw Error('Audio mix produced no file.');
  if (review) {
    await stages.render(['--plan', file]);
    const scenes = bundle.manifest.scenes;
    const frames = scenes.reduce((sum, shot) => sum + shot.durationFrames, 0);
    const lines = scenes.filter((shot, i) => bundle.spoken?.[i]?.trim() || shot.explain_line.trim()).length;
    const elapsed = (start, end) => ((end - start) / 1000).toFixed(2) + 's';
    console.log(
      'Review · ' +
        scenes.length +
        ' shots · ' +
        frames +
        ' frames · ' +
        (frames / 30).toFixed(2) +
        's of audio · reused ' +
        reused +
        '/' +
        lines +
        ' speech clips',
    );
    console.log(
      'Elapsed · speech ' +
        elapsed(speechStart, speechEnd) +
        ' · mix ' +
        elapsed(mixStart, mixEnd) +
        ' · total ' +
        elapsed(started, performance.now()),
    );
    console.log('Review ready. No video encoded.');
    return { file, audio, frames, lines, reused };
  }
  const draft = await stages.render(['--delta', file]);
  if (!draft) throw Error('Renderer produced no draft.');
  const final = stages.finish([draft, audio]);
  if (!final) throw Error('Final export failed.');
  return { file, audio, draft, final };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const args = process.argv.slice(2);
    if (args.includes('--check')) {
      if (args.some((a) => !['--check', '--review'].includes(a)))
        throw Error('Use npm run doctor [-- --review].');
      await checkTools(args.includes('--review'), { doctor: true });
      console.log('Setup checks passed for ' + (args.includes('--review') ? 'audio review.' : 'MP4 export.'));
    } else {
      const files = args.filter((a) => a !== '--review');
      if (files.length > 1 || files.some((a) => a.startsWith('--')))
        throw Error('Use npm run reel -- script.txt [--review] or provide render.json.');
      const file = files[0] || 'render.json';
      const input = readScript(file, readFileSync(file, 'utf8'));
      await produce(input, args.includes('--review'));
    }
  } catch (error) {
    console.error('Reel stopped ·', error.message);
    process.exitCode = 1;
  }
}
