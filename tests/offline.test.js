import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyReview, updateAndRestart } from '../scripts/offline.js';

const first = { frames: 467, lines: 5, reused: 0, clips: [['audio/sample.wav', 467]] };
const repeat = { ...first, reused: 5 };
const stream = { channels: 2, sample_rate: '48000', duration_ts: 747200, time_base: '1/48000' };

test('Offline acceptance rejects audio drift, regeneration and mismatched clips', () => {
  verifyReview(first, stream);
  verifyReview(repeat, stream, first);
  assert.throws(() => verifyReview(first, { ...stream, duration_ts: 747199 }), /matching/);
  assert.throws(() => verifyReview(first, stream, first), /Repeat/);
  assert.throws(() => verifyReview({ ...repeat, clips: [] }, stream, first), /Repeat/);
});

test('Only a clean WinWin branch can pull and restart with the original input path', () => {
  const options = ['codex/ww-001-characters', 'https://github.com/moolsingh1828/WinWin.git', ''];
  for (const index of [0, 1, 2]) {
    const responses = [...options];
    responses[index] = 'unexpected';
    assert.throws(
      () =>
        updateAndRestart(
          [],
          () => responses.shift(),
          () => assert.fail('ran tests'),
        ),
      /Update stopped/,
    );
  }
  let restart, pull;
  updateAndRestart(
    ['my file.txt'],
    (cmd, args) => {
      assert.equal(cmd, 'git');
      if (args[0] === 'pull') pull = args;
      return options.shift();
    },
    (args) => {
      restart = args;
    },
  );
  assert.ok(pull.includes('--ff-only'));
  assert.deepEqual(restart, ['run', 'test:offline', '--', 'my file.txt']);
});
