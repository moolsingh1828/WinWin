import { spawnSync } from 'node:child_process';
import { existsSync, rmSync, renameSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

function execute(binary, args) {
  const result = spawnSync(binary, args, { encoding: 'utf8', windowsHide: true });
  if (result.error) throw result.error;
  if (result.status !== 0) throw Error(result.stderr?.slice(-1200) || binary + ' failed.');
  return result.stdout;
}
function inspect(file, selector) {
  const doc = JSON.parse(
    execute('ffprobe', ['-v', 'error', '-select_streams', selector, '-show_streams', '-of', 'json', file]),
  );
  if (!doc.streams.length) throw Error('No matching stream in ' + file);
  return doc.streams[0];
}
export function checkPair(video, audio) {
  if (
    video.codec_name !== 'h264' ||
    video.width !== 1080 ||
    video.height !== 1920 ||
    video.pix_fmt !== 'yuv420p'
  )
    throw Error('Use a WinWin H.264 portrait draft at 1080 × 1920.');
  for (const fps of [video.avg_frame_rate, video.r_frame_rate]) {
    const [n, d] = String(fps).split('/').map(Number);
    if (!Number.isFinite(n) || !Number.isFinite(d) || d <= 0 || n / d !== 30)
      throw Error('Video must be 30 fps.');
  }
  const seconds = Number(video.duration),
    sound = Number(audio.duration);
  if (
    !Number.isFinite(seconds) ||
    !Number.isFinite(sound) ||
    seconds <= 0 ||
    sound <= 0 ||
    Math.abs(seconds - sound) > 1 / 30 + 0.000001
  )
    throw Error('Audio and video durations must match within one frame. Rebuild both from the same episode.');
  if (+audio.sample_rate !== 48000 || audio.channels !== 2)
    throw Error('Use the stereo 48 kHz master from npm run audio.');
  return seconds;
}
export function muxArgs(video, audio, destination) {
  return [
    '-nostdin',
    '-v',
    'error',
    '-n',
    '-i',
    video,
    '-i',
    audio,
    '-map',
    '0:v:0',
    '-map',
    '1:a:0',
    '-c:v',
    'copy',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-af',
    'apad',
    '-shortest',
    '-movflags',
    '+faststart',
    destination,
  ];
}
export function finish(args) {
  const paths = args.filter((x) => x !== '--check');
  if (paths.length !== 2 || paths.some((p) => p.startsWith('--')))
    throw Error('Specify the matching files, e.g. npm run finish -- out/draft.mp4 out/master.wav');
  const [video, audio] = paths.map((p) => resolve(p));
  const seconds = checkPair(inspect(video, 'v:0'), inspect(audio, 'a:0'));
  console.log('Compatible streams · ' + seconds.toFixed(3) + ' seconds');
  if (args.includes('--check')) return;
  mkdirSync('out', { recursive: true });
  let out = 'out/final.mp4',
    n = 1;
  while (existsSync(out)) out = 'out/final-' + ++n + '.mp4';
  const temp = 'out/finish-' + process.pid + '.mp4';
  try {
    execute('ffmpeg', muxArgs(video, audio, temp));
    checkPair(inspect(temp, 'v:0'), inspect(temp, 'a:0'));
    if (existsSync(out)) throw Error('Output already exists.');
    renameSync(temp, out);
    console.log('Saved', out);
    return out;
  } finally {
    rmSync(temp, { force: true });
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    finish(process.argv.slice(2));
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
