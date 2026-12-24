import { readFileSync, writeFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { planDialogue, renderBundle } from '../src/dialogue.js';
import { extendCatalog, profile, referenceImages } from '../src/library.js';
import { resolveManifest } from '../src/resolver.js';
import { signatures } from './cache.js';
import { voiceEpisode } from './speak.js';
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

async function checkTools() {
  const encoders = spawnSync('ffmpeg', ['-hide_banner', '-encoders'], {
    encoding: 'utf8',
    windowsHide: true,
  });
  if (encoders.status !== 0 || !/\blibx264\b/.test(encoders.stdout) || !/\baac\b/.test(encoders.stdout))
    throw Error('Install FFmpeg with libx264 and AAC and add it to PATH.');
  if (spawnSync('ffprobe', ['-version'], { windowsHide: true }).status !== 0)
    throw Error('Add ffprobe to PATH.');
  await import('@napi-rs/canvas').catch(() => {
    throw Error('Run npm install with dev dependencies for the canvas renderer.');
  });
}

// Carry the exact paths returned by this run. Previous numbered exports may belong to other stories.
export async function produce(
  input,
  review,
  stages = { checkTools, voiceEpisode, mixEpisode, render, finish },
) {
  validateInput(input);
  await stages.checkTools();
  const { bundle, reused } = stages.voiceEpisode(input);
  mkdirSync('out', { recursive: true });
  const file = join(mkdtempSync('out/run-'), 'voiced.json');
  writeFileSync(file, JSON.stringify(bundle), { flag: 'wx' });
  console.log('Timed plan', file, '· reused speech clips', reused);
  const audio = stages.mixEpisode([file]);
  if (!audio) throw Error('Audio mix produced no file.');
  if (review) {
    await stages.render(['--plan', file]);
    console.log('Review ready. No video encoded.');
    return { file, audio };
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
    const files = args.filter((a) => a !== '--review');
    if (files.length > 1 || files.some((a) => a.startsWith('--')))
      throw Error('Use npm run reel -- script.txt [--review] or provide render.json.');
    const file = files[0] || 'render.json';
    const input = readScript(file, readFileSync(file, 'utf8'));
    await produce(input, args.includes('--review'));
  } catch (error) {
    console.error('Reel stopped ·', error.message);
    process.exitCode = 1;
  }
}
