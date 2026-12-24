import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mouthTrack, voiceEpisode } from '../scripts/speak.js';
import { actorSpec } from '../src/jugnu.js';
import { planDialogue, renderBundle } from '../src/dialogue.js';

const registry = JSON.parse(readFileSync(new URL('../public/registry.json', import.meta.url)));
function input(text) {
  return renderBundle(planDialogue({ title: 'Voices', background: 'bg_night_camp', text }, registry), []);
}

test('Audio energy tracks 30 fps including partial frames, and refuses silent clips', () => {
  const pcm = Buffer.alloc(3202);
  assert.throws(() => mouthTrack(pcm), /silence/);
  pcm.fill(32, 1600, 3200);
  assert.equal(mouthTrack(pcm), '040');
});

test('Mouth animation only affects the speaking character and closes after speech', () => {
  const actor = { id: 'char_lomdi', x: 123, size: 210, mouth: '24' };
  const scene = { start: 100, durationFrames: 80, speaker: actor.id };
  const pose = (frame) => actorSpec(actor, scene, frame, 1, 1);
  assert.equal(pose(101).rig.aperture, 4);
  assert.equal(pose(102).rig.aperture, 0);
  assert.notEqual(pose(101).key, actorSpec({ ...actor, mouth: '20' }, scene, 101, 1, 1).key);
  scene.speaker = 'char_bhalu_bhai';
  assert.equal(pose(100).rig.aperture, undefined);
});

test('English smoke test refuses Hindi instead of silently losing lines', () => {
  assert.throws(() => voiceEpisode(input('Aarya: नमस्ते'), { flite: true }), /Hindi/);
});

test('Offline English speech, retiming, cache and final audio mix', (t) => {
  const filters = spawnSync('ffmpeg', ['-filters'], { encoding: 'utf8' });
  if (!filters.stdout?.includes(' flite ') || spawnSync('ffprobe', ['-version']).status !== 0)
    return t.skip('Needs FFmpeg with Flite and ffprobe');
  const dir = mkdtempSync(join(tmpdir(), 'ww-speech-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const script = fileURLToPath(new URL('../scripts/speak.js', import.meta.url));
  const doc = input('Atharv: Hello there!\nAarya: Hello there!\nAtharv: Hello there!');
  doc.spoken = ['Hello there!', 'Hello there!', 'Hello there!'];
  doc.manifest.scenes[2].explain_line = 'नमस्ते';
  writeFileSync(join(dir, 'render.json'), JSON.stringify(doc));
  function run() {
    const result = spawnSync(process.execPath, [script, '--english-test'], { cwd: dir, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  }
  assert.match(run(), /reused clips 1/);
  const voiced = JSON.parse(readFileSync(join(dir, 'out/voiced.json')));
  const [a, b, c] = voiced.manifest.scenes;
  assert.equal(c.explain_line, 'नमस्ते');
  assert.equal(a.vo_file, c.vo_file);
  assert.notEqual(a.vo_file, b.vo_file);
  assert.equal(a.durationFrames, voiced.layout['0_' + a.speaker].mouth.length + 6);
  const probe = spawnSync(
    'ffprobe',
    ['-v', 'error', '-show_entries', 'stream=duration_ts', '-of', 'csv=p=0', 'out/master.wav'],
    { cwd: dir },
  );
  assert.equal(Number(probe.stdout), (a.durationFrames * 2 + b.durationFrames) * 1600);
  assert.match(run(), /reused clips 3/);
});

test('Speech overlays change the built-in sprite even when the face is happy', async (t) => {
  const canvas = await import('@napi-rs/canvas').catch(() => null);
  if (!canvas) return t.skip('Install optional canvas');
  const { actorPixels } = await import('../src/jugnu.js');
  const ctx = canvas.createCanvas(1, 1).getContext('2d');
  const scene = { start: 0, durationFrames: 30, speaker: 'char_lomdi' };
  const pixels = (mouth) =>
    actorPixels(
      ctx,
      actorSpec(
        {
          id: scene.speaker,
          size: 200,
          x: 140,
          expression: 'Happy',
          mouth,
        },
        scene,
        0,
        1,
        1,
      ),
    ).data;
  const open = pixels('4');
  assert.ok(pixels('0').some((v, i) => v !== open[i]));
});

function speechFolder(t) {
  if (!spawnSync('ffmpeg', ['-filters'], { encoding: 'utf8' }).stdout?.includes(' flite ')) {
    t.skip('Needs FFmpeg with Flite');
    return;
  }
  const cwd = process.cwd();
  const dir = mkdtempSync(join(tmpdir(), 'ww cache-'));
  process.chdir(dir);
  t.after(() => {
    process.chdir(cwd);
    rmSync(dir, { recursive: true, force: true });
  });
  return dir;
}

test('Repair interrupted writes and corrupt clips while preserving user files and other hits', (t) => {
  if (!speechFolder(t)) return;
  const doc = input('A: Hello there!\nB: Ready to start?');
  const run = () => voiceEpisode(doc, { flite: true });
  const first = run();
  const [a, b] = first.bundle.manifest.scenes;
  const meta = 'out/speech/' + a.vo_file.slice('audio/ww_'.length, -4) + '.json';
  const other = readFileSync(b.vo_file);
  const saved = JSON.parse(readFileSync(meta));
  writeFileSync(meta, JSON.stringify({ ...saved, mouth: '000' }));
  const recovered = run();
  assert.equal(recovered.reused, 2);
  assert.deepEqual(recovered.bundle.layout, first.bundle.layout);
  writeFileSync(a.vo_file, 'preserve my edited recording');
  writeFileSync('audio/manual.wav', 'unrelated');
  const repair = run();
  assert.equal(repair.reused, 1);
  const fresh = repair.bundle.manifest.scenes[0].vo_file;
  assert.notEqual(fresh, a.vo_file);
  assert.equal(readFileSync(a.vo_file, 'utf8'), 'preserve my edited recording');
  assert.equal(run().reused, 2);
  rmSync(fresh);
  assert.equal(run().reused, 1);
  writeFileSync(meta, '{"partial":');
  assert.equal(run().reused, 1);
  assert.equal(run().reused, 2);
  assert.deepEqual(readFileSync(b.vo_file), other);
  assert.equal(readFileSync('audio/manual.wav', 'utf8'), 'unrelated');
});

test('Concurrent workers reuse one clip, recover a dead owner and keep separate masters', async (t) => {
  const dir = speechFolder(t);
  if (!dir) return;
  const script = fileURLToPath(new URL('../scripts/speak.js', import.meta.url));
  writeFileSync('render.json', JSON.stringify(input('A: Hello there!')));
  const run = () =>
    new Promise((resolve, reject) => {
      execFile(process.execPath, [script, '--english-test'], { cwd: dir }, (err, stdout) =>
        err ? reject(err) : resolve(stdout),
      );
    });
  const outputs = await Promise.all([run(), run()]);
  assert.deepEqual(outputs.map((s) => s.match(/reused clips (\d+)/)[1]).sort(), ['0', '1']);
  assert.equal(readdirSync('audio').length, 1);
  assert.equal(readdirSync('out').filter((f) => f.endsWith('.wav')).length, 2);
  const [entry] = readdirSync('out/speech');
  const lock = 'out/speech/' + entry + '.lock';
  const child = spawnSync(process.execPath, ['-e', 'process.exit(0)']);
  mkdirSync(lock);
  writeFileSync(join(lock, child.pid + '-12345678-1234-1234-1234-123456789012'), '');
  assert.equal(voiceEpisode(input('A: Hello there!'), { flite: true }).reused, 1);
  assert.deepEqual(readdirSync('out/speech'), [entry]);
});
