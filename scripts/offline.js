import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, delimiter, join, resolve } from 'node:path';
import { cpus, totalmem, release } from 'node:os';
import { pathToFileURL } from 'node:url';

const branch = 'codex/ww-001-characters';
const sample = `Atharv: आर्या, तुमने मेरी चॉकलेट देखी है?
Aarya: नहीं तो, मैंने तो कुछ नहीं देखा।
Atharv: फिर तुम्हारे मुँह पर चॉकलेट कैसे लगी?
Aarya: वो तो एक साइंटिफिक एक्सपेरिमेंट था!
Atharv: अच्छा, अब मेरा एक्सपेरिमेंट देखना!`;

function run(command, args, show = false) {
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    windowsHide: true,
    stdio: show ? 'inherit' : 'pipe',
  });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw Error(result.stderr?.trim() || command + ' failed with exit code ' + result.status);
  return result.stdout?.trim();
}

function npm(args) {
  if (!process.env.npm_execpath) throw Error('Start with npm run test:offline.');
  run(process.execPath, [process.env.npm_execpath, '--offline', ...args], true);
}

export function updateAndRestart(files, execute = run, restart = npm) {
  const current = execute('git', ['branch', '--show-current']);
  if (current !== branch) throw Error('Update stopped. Expected branch ' + branch + '.');
  const origin = execute('git', ['remote', 'get-url', 'origin']);
  if (!/^(?:https:\/\/github\.com\/|git@github\.com:)moolsingh1828\/WinWin(?:\.git)?\/?$/i.test(origin))
    throw Error('Update stopped. Check the WinWin origin URL.');
  if (execute('git', ['status', '--porcelain', '--untracked-files=no']))
    throw Error('Update stopped. Save your tracked changes first or use npm run test:offline.');
  execute('git', ['pull', '--ff-only', '--no-rebase', '--no-autostash', 'origin', branch], true);
  // A pull may have updated this launcher or its imports.
  restart(['run', 'test:offline', '--', ...files]);
}

export function verifyReview(summary, stream, previous) {
  const samples = summary.frames * 1600;
  if (
    !Number.isSafeInteger(samples) ||
    samples <= 0 ||
    Number(stream?.sample_rate) !== 48000 ||
    stream.channels !== 2 ||
    stream.time_base !== '1/48000' ||
    Number(stream.duration_ts) !== samples
  )
    throw Error('Expected stereo 48 kHz audio matching the planned frame count.');
  if (
    previous &&
    (summary.reused !== summary.lines ||
      summary.lines < 1 ||
      summary.frames !== previous.frames ||
      summary.lines !== previous.lines ||
      JSON.stringify(summary.clips) !== JSON.stringify(previous.clips))
  )
    throw Error('Repeat review changed timing, regenerated a clip or used different recordings.');
}

async function offline(file, english) {
  const bin = resolve('.venv', process.platform === 'win32' ? 'Scripts' : 'bin');
  if (existsSync(bin)) process.env.PATH = bin + delimiter + process.env.PATH;
  process.env.npm_config_offline = 'true';
  process.env.npm_config_update_notifier = 'false';
  mkdirSync('out', { recursive: true });
  const reportFile = join(mkdtempSync('out/check-'), 'report.json');
  let commit = 'unavailable';
  try {
    commit = run('git', ['rev-parse', '--short', 'HEAD']);
  } catch {
    /* ZIP checkouts can run offline. */
  }
  const report = {
    started: new Date().toISOString(),
    commit,
    node: process.version,
    platform: process.platform,
    os: release(),
    cpu: cpus()[0]?.model,
    ramGiB: Math.round(totalmem() / 2 ** 30),
    input: file ? basename(file) : english ? 'English Flite check' : 'Built-in Hindi dialogue',
    steps: [],
    reviews: [],
  };
  const start = performance.now();
  async function step(name, fn) {
    console.log('\n[' + (report.steps.length + 1) + '/5] ' + name);
    const record = { name, passed: false };
    report.steps.push(record);
    const before = performance.now();
    try {
      const result = await fn();
      record.passed = true;
      return result;
    } finally {
      record.seconds = +((performance.now() - before) / 1000).toFixed(2);
    }
  }
  try {
    const { produce, input } = await step('Check input and offline setup', async () => {
      const { checkTools, readScript, validateInput, produce } = await import('./reel.js');
      const text = english ? 'Atharv: Hello there!\nAarya: Hello, how are you?' : sample;
      const input = readScript(file || 'WinWin.txt', file ? readFileSync(file, 'utf8') : text);
      validateInput(input);
      await checkTools(true, { doctor: !english });
      if (english) {
        if (!/\bflite\b/.test(run('ffmpeg', ['-hide_banner', '-filters'])))
          throw Error('English check requires FFmpeg with Flite.');
        const { voiceEpisode } = await import('./speak.js');
        const { mixEpisode } = await import('./mix.js');
        const { render } = await import('./render.js');
        const stages = {
          checkTools,
          voiceEpisode: (data) => voiceEpisode(data, { flite: true }),
          mixEpisode,
          render,
        };
        return { input, produce: (data) => produce(data, true, stages) };
      }
      return { input, produce };
    });
    await step('Run non-video tests', () => npm(['test']));
    await step('Build the static studio', () => npm(['run', 'build']));
    let previous;
    for (const label of ['Review speech and timing', 'Repeat and verify reuse']) {
      await step(label, async () => {
        const { file: plan, audio, frames, lines, reused } = await produce(input, true);
        const { manifest } = JSON.parse(readFileSync(plan, 'utf8'));
        const clips = manifest.scenes.map((s) => [s.vo_file, s.durationFrames]);
        const stream = JSON.parse(
          run('ffprobe', [
            '-v',
            'error',
            '-select_streams',
            'a:0',
            '-show_entries',
            'stream=sample_rate,channels,duration_ts,time_base',
            '-of',
            'json',
            audio,
          ]),
        ).streams[0];
        const summary = { frames, lines, reused, clips };
        verifyReview(summary, stream, previous);
        previous = summary;
        report.reviews.push({ plan, audio, frames, lines, reused, seconds: frames / 30 });
      });
    }
    report.passed = true;
    console.log('\nPASS · both audio reviews verified. No video encoded.');
  } catch (err) {
    report.passed = false;
    report.error = err.message;
    throw err;
  } finally {
    report.elapsedSeconds = +((performance.now() - start) / 1000).toFixed(2);
    writeFileSync(reportFile, JSON.stringify(report, null, 2), { flag: 'wx' });
    console.log('Report:', reportFile);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const files = process.argv.slice(2);
    const update = files[0] === '--pull' && process.env.npm_lifecycle_event === 'test:latest';
    if (update) files.shift();
    const english = files.length === 1 && files[0] === '--english-test';
    if (!english && (files.length > 1 || files.some((f) => f.startsWith('-') || !/\.(txt|json)$/i.test(f))))
      throw Error('Use npm run test:offline with an optional -- script.txt or -- render.json.');
    if (update) updateAndRestart(files);
    else await offline(english ? undefined : files[0], english);
  } catch (error) {
    console.error('Test stopped · ' + error.message);
    process.exitCode = 1;
  }
}
