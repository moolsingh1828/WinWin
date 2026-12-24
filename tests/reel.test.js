import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkTools, readScript, produce, validateInput } from '../scripts/reel.js';

const script = () => readScript('camp.txt', '\uFEFFAtharv: नमस्ते!\r\nAarya: Hello!');
function worker(t) {
  const original = process.cwd();
  const dir = mkdtempSync(join(tmpdir(), 'ww-reel- test '));
  process.chdir(dir);
  t.after(() => {
    process.chdir(original);
    rmSync(dir, { recursive: true, force: true });
  });
  const calls = [];
  const stages = {
    checkTools: () => calls.push('preflight'),
    voiceEpisode: (input) => ({ bundle: input, reused: 2 }),
    mixEpisode: ([file]) => {
      calls.push(['mix', file]);
      return 'out/master-9.wav';
    },
    render: async (args) => {
      calls.push(args);
      return 'out/draft-3.mp4';
    },
    finish: (args) => {
      calls.push(args);
      return 'out/final-6.mp4';
    },
  };
  return { calls, stages };
}

test('Raw UTF-8 dialogue and browser bundles use the same validated scenes', () => {
  const input = script();
  assert.equal(validateInput(input).scenes[0].explain_line, 'नमस्ते!');
  assert.deepEqual(readScript('render.json', JSON.stringify(input)), input);
  assert.throws(() => readScript('wrong.txt', 'No speaker'), /Line 1/);
  assert.throws(() => validateInput(readScript('x.txt', 'Sheru Bhai: Hello')), /Missing image/);
  input.manifest.scenes[0].props.push('prop_crate');
  assert.throws(() => validateInput(input), /props/);
});

test('Review writes a fresh timed plan and never calls an encoder or muxer', async (t) => {
  const { calls, stages } = worker(t);
  const input = script();
  const a = await produce(input, true, stages);
  assert.deepEqual(calls, ['preflight', ['mix', a.file], ['--plan', a.file]]);
  assert.deepEqual(JSON.parse(readFileSync(a.file, 'utf8')), input);
  const b = await produce(input, true, stages);
  assert.notEqual(a.file, b.file);
});

test('Export passes the exact draft and master returned by this run', async (t) => {
  const { calls, stages } = worker(t);
  const result = await produce(script(), false, stages);
  assert.equal(result.final, 'out/final-6.mp4');
  assert.deepEqual(calls.slice(-2), [
    ['--delta', result.file],
    ['out/draft-3.mp4', 'out/master-9.wav'],
  ]);
});

test('Renderer failure prevents final publication', async (t) => {
  const { stages } = worker(t);
  stages.render = async () => {
    throw Error('Encoder stopped');
  };
  stages.finish = () => assert.fail('Unexpected publish');
  await assert.rejects(produce(script(), false, stages), /Encoder stopped/);
});

const pcm = ' A....D pcm_s16le PCM\r\n A....D pcm_f32le PCM\r\n A....D pcm_s24le PCM';
test('Review runs without video encoders or Canvas and export names each missing encoder', async () => {
  const tools = {
    run: () => ({ status: 0, stdout: pcm + '\n V....D libx264rgb Other\n' }),
    canvas: async () => { throw Error('Unavailable'); },
  };
  await checkTools(true, tools);
  await assert.rejects(checkTools(false, tools), /libx264, aac\nCanvas unavailable/);
});

test('Doctor collects PATH errors, nonzero exits and missing voice pairs', async () => {
  const tools = {
    doctor: true, exists: () => false,
    run: cmd => cmd === 'ffprobe' ? { status: 1, stderr: 'broken' } : { error: { code: 'ENOENT' } },
  };
  await assert.rejects(checkTools(true, tools), error => {
    assert.match(error.message, /ffmpeg was not found on PATH/);
    assert.match(error.message, /ffprobe could not run. broken/);
    assert.match(error.message, /Piper unavailable/);
    assert.equal(error.message.match(/Missing voice file/g).length, 4);
    return true;
  });
});

test('Doctor accepts spaces in the project path and Python module fallback', async t => {
  worker(t);
  await checkTools(false, {
    doctor: true, canvas: async () => {},
    exists: path => path.includes('ww-reel- test ') && path.includes(' ') && path.includes('char_'),
    run: cmd => cmd === 'piper' ? { error: { code:'ENOENT' } } :
      { status: 0, stdout: pcm + '\n V....D libx264 H264\n A....D aac AAC' },
  });
});
