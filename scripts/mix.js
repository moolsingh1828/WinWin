import {
  readFileSync,
  mkdirSync,
  openSync,
  closeSync,
  mkdtempSync,
  constants,
  copyFileSync,
  rmSync,
  statSync,
} from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { resolveManifest } from '../src/resolver.js';
import { extendCatalog } from '../src/library.js';
import { pathToFileURL } from 'node:url';

const rate = 48000,
  samplesPerFrame = 1600;
const exists = (path) => statSync(path, { throwIfNoEntry: false })?.isFile() || false;
const read = (file) => JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
function run(command, args, output = 'pipe') {
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    windowsHide: true,
    stdio: ['ignore', output, 'pipe'],
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw Error(result.stderr?.slice(-1500) || command + ' failed.');
  return result;
}
export function sceneMix(scene, check = exists) {
  const samples = scene.durationFrames * samplesPerFrame;
  const inputs = [],
    filters = [],
    missing = [];
  const asset = (id) => ['wav', 'mp3', 'm4a', 'ogg'].map((ext) => 'audio/' + id + '.' + ext).find(check);
  function track(file, delay = 0, gain = 0, loop = false) {
    const i = filters.length;
    if (loop) inputs.push('-stream_loop', '-1');
    inputs.push('-i', file);
    filters.push(
      '[' +
        i +
        ':a:0]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,asetpts=PTS-STARTPTS,atrim=end_sample=' +
        (samples - delay) +
        ',volume=' +
        gain +
        'dB,adelay=' +
        delay +
        'S:all=1[t' +
        i +
        ']',
    );
  }
  const voice = check(scene.vo_file);
  if (voice) track(scene.vo_file);
  else if (scene.explain_line.trim()) missing.push(scene.vo_file);
  if (scene.bgm) {
    const file = asset(scene.bgm);
    if (file) track(file, 0, voice ? scene.bgm_duck_db : 0, true);
    else missing.push(scene.bgm);
  }
  for (const cue of scene.sfx_cues) {
    const file = asset(cue.id);
    if (file) track(file, cue.atFrame * samplesPerFrame);
    else missing.push(cue.id);
  }
  const tracks = filters.length;
  if (!tracks) filters.push('anullsrc=r=48000:cl=stereo,atrim=end_sample=' + samples + '[t0]');
  const mix =
    filters.map((_, i) => '[t' + i + ']').join('') +
    'amix=inputs=' +
    filters.length +
    ':duration=longest:normalize=0,apad=whole_len=' +
    samples +
    ',atrim=end_sample=' +
    samples +
    '[out]';
  return {
    voice,
    tracks,
    samples,
    missing,
    args: [
      '-v',
      'error',
      '-nostdin',
      ...inputs,
      '-filter_complex',
      [...filters, mix].join(';'),
      '-map',
      '[out]',
      '-ar',
      '48000',
      '-ac',
      '2',
      '-f',
      'f32le',
      'pipe:1',
    ],
  };
}
export function mixEpisode(args) {
  const file = args.find((arg) => !arg.startsWith('--')) || 'manifest.json';
  const doc = read(file);
  const seed = read(new URL('../public/registry.json', import.meta.url));
  const custom = args.find((a) => a.startsWith('--registry='));
  const registry = custom
    ? read(custom.slice(11))
    : doc.manifest
      ? extendCatalog(seed, doc.records || [])
      : seed;
  const report = resolveManifest(doc.manifest || doc, registry, {}, { fromExport: true });
  if (!report.valid) throw Error(report.errors.map((e) => e.message).join(' '));
  const scenes = report.manifest.scenes;
  const jobs = scenes.map((scene, i) => {
    const job = sceneMix(scene);
    if (job.voice) {
      const probe = run('ffprobe', [
        '-v',
        'error',
        '-show_entries',
        'format=duration',
        '-of',
        'default=nw=1:nk=1',
        scene.vo_file,
      ]);
      const seconds = Number(probe.stdout);
      if (!Number.isFinite(seconds) || seconds <= 0) throw Error('Unknown duration for ' + scene.vo_file);
      if (seconds * rate > job.samples + 1)
        throw Error(
          'Scene ' + (i + 1) + ' needs at least ' + Math.ceil(seconds * 30) + ' frames for ' + scene.vo_file,
        );
    }
    console.log(
      'Scene',
      i + 1,
      job.tracks,
      'tracks',
      job.missing.length ? 'missing ' + job.missing.join(', ') : '',
    );
    return job;
  });
  if (jobs.some((j) => j.missing.length)) throw Error('Missing audio. Add the listed files before mixing.');
  if (!jobs.some((j) => j.tracks)) throw Error('No audio tracks to mix.');
  if (args.includes('--check')) return;
  mkdirSync('out', { recursive: true });
  const folder = mkdtempSync('out/mix-');
  const raw = join(folder, 'mix.raw'),
    master = join(folder, 'master.wav');
  try {
    const fd = openSync(raw, 'wx');
    try {
      for (const job of jobs) run('ffmpeg', job.args, fd);
    } finally {
      closeSync(fd);
    }
    const count = jobs.reduce((n, j) => n + j.samples, 0);
    if (statSync(raw).size !== count * 8) throw Error('Unexpected mix length.');
    const input = [
      '-hide_banner',
      '-nostats',
      '-nostdin',
      '-f',
      'f32le',
      '-ar',
      '48000',
      '-ac',
      '2',
      '-i',
      raw,
    ];
    const target = 'loudnorm=I=-14:TP=-1.0:LRA=11';
    const probe = run('ffmpeg', [...input, '-af', target + ':print_format=json', '-f', 'null', '-']);
    const stats = JSON.parse(probe.stderr.match(/\{\s*"input_i"[^}]+\}/)?.[0] || '{}');
    const params = Object.entries({
      measured_I: 'input_i',
      measured_TP: 'input_tp',
      measured_LRA: 'input_lra',
      measured_thresh: 'input_thresh',
      offset: 'target_offset',
    })
      .map(([key, name]) => {
        if (!Number.isFinite(Number(stats[name])))
          throw Error('Loudness cannot be measured. Check for silence or a very short track.');
        return key + '=' + stats[name];
      })
      .join(':');
    run('ffmpeg', [
      ...input,
      '-af',
      target +
        ':' +
        params +
        ':linear=true,aresample=48000,apad=whole_len=' +
        count +
        ',atrim=end_sample=' +
        count,
      '-ar',
      '48000',
      '-c:a',
      'pcm_s24le',
      master,
    ]);
    let out = 'out/master.wav',
      index = 1;
    for (;;) {
      try {
        copyFileSync(master, out, constants.COPYFILE_EXCL);
        break;
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
        out = 'out/master-' + ++index + '.wav';
      }
    }
    console.log('Saved', out, '·', count, 'samples per channel');
    return out;
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    mixEpisode(process.argv.slice(2));
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
