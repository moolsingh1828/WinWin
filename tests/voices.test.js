import test from 'node:test';
import assert from 'node:assert/strict';
import { voiceKey, localVoices, getSettings, clipFrames, recordingName } from '../src/voices.js';
import { sceneMix } from '../scripts/mix.js';
import { newScene, editScene } from '../src/library.js';
import { resolveManifest } from '../src/resolver.js';
const scene = {
  ...newScene('bg_home', 0),
  characters: ['char_student'],
  speaker: 'char_student',
  explain_line: 'Hello',
};
const registry = { characters: scene.characters, backgrounds: ['bg_home'], essentials: [] };
test('Speakers follow the cast and are removed when a character leaves', () => {
  const story = { title: 'Example', asset_requests: [], scenes: [scene] };
  assert.equal(resolveManifest(story, registry).valid, true);
  const edited = JSON.parse(editScene(JSON.stringify(story), 0, 'char_student', true));
  assert.equal(edited.scenes[0].speaker, null);
  edited.scenes[0].speaker = 'char_student';
  assert.ok(resolveManifest(edited, registry).errors.some((e) => e.code === 'speaker'));
});
test('Voice selection stays local and profiles follow stable voice IDs', () => {
  const rows = [{ id: 'char_student', voice: 'atharv' }];
  assert.equal(voiceKey('char_student', rows), 'voice/atharv');
  assert.equal(voiceKey('char_other', rows), 'character/char_other');
  assert.equal(voiceKey(null, rows), 'narrator');
  const voice = { localService: true, voiceURI: 'local', lang: 'hi_IN' };
  assert.deepEqual(
    localVoices([voice, { ...voice, localService: false }, { ...voice, lang: 'en-IN' }], 'hi-IN'),
    [voice],
  );
  assert.equal(getSettings({ getItem: () => JSON.stringify({ pitch: 22, rate: 1.1 }) }, 'narrator').pitch, 1);
});
test('Fitted audio rounds up and accepts safe recording names', () => {
  assert.equal(clipFrames(0.501), 16);
  assert.throws(() => clipFrames(Infinity));
  assert.equal(recordingName('line_1.wav'), 'audio/line_1.wav');
  assert.throws(() => recordingName('../file.wav'));
});
test('Mixer offsets effects by 1600 samples per frame and flags missing tracks', () => {
  const track = { ...scene, bgm: 'bgm_a', sfx_cues: [{ id: 'sfx_note', atFrame: 7 }] };
  const job = sceneMix(track, () => true);
  assert.equal(job.samples, 144000);
  assert.match(job.args.join(' '), /adelay=11200S/);
  assert.match(job.args.join(' '), /volume=-12dB/);
  assert.deepEqual(sceneMix(track, () => false).missing, ['audio/vo_01.wav', 'bgm_a', 'sfx_note']);
});

import { checkPair, muxArgs } from '../scripts/finish.js';
test('Finish preflight checks compatible audio and video without running an encoder', () => {
  const v = {
    width: 1080,
    height: 1920,
    pix_fmt: 'yuv420p',
    codec_name: 'h264',
    avg_frame_rate: '30/1',
    r_frame_rate: '30000/1000',
    duration: '10.000',
  };
  const a = { duration: '10.005', sample_rate: '48000', channels: 2 };
  assert.equal(checkPair(v, a), 10);
  assert.throws(() => checkPair(v, { ...a, duration: 9.8 }), /durations/);
  assert.throws(() => checkPair({ ...v, avg_frame_rate: '25/1' }, a), /30 fps/);
  assert.throws(() => checkPair(v, { ...a, channels: 1 }), /stereo/);
  const args = muxArgs('one.mp4', 'two.wav', 'out.mp4');
  assert.equal(args[args.indexOf('-c:v') + 1], 'copy');
  assert.ok(args.includes('-n'));
});
