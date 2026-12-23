// Compares isolated still poses only. This does not launch FFmpeg or create an episode.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { assetCache } from '../src/reuse.js';
import { artStore } from './art-store.js';
import { actorPixels, actorSpec } from '../src/jugnu.js';

async function benchmark() {
  const { createCanvas } = await import('@napi-rs/canvas').catch(() => {
    throw Error('Install the canvas renderer first. See Video studio for the command.');
  });
  const ctx = createCanvas(1, 1).getContext('2d');
  const dir = mkdtempSync(join(tmpdir(), 'winwin-bench-'));
  try {
    const scene = { start: 0, durationFrames: 90 };
    const specs = ['Idle', 'Wave', 'Walk left', 'Nod'].map((action, i) =>
      actorSpec(
        { id: i % 2 ? 'char_bhalu_bhai' : 'char_lomdi', size: 248, x: 165, action },
        scene,
        12 + i * 7,
        2,
        1,
      ),
    );
    const store = artStore({ dir }),
      cache = assetCache({ store });
    const run = (label, c, expected) => {
      const times = [];
      const sums = specs.map((spec) => {
        const start = performance.now();
        const img = actorPixels(ctx, spec, c);
        times.push(performance.now() - start);
        return createHash('sha256').update(img.data).digest('hex');
      });
      if (expected && sums.some((v, i) => v !== expected[i])) throw Error('Cached image mismatch');
      console.log(label, (times.reduce((n, t) => n + t, 0) / times.length).toFixed(2), 'ms per pose');
      return sums;
    };
    // Warm up the JS runtime separately from the timed samples.
    actorPixels(ctx, specs[0]);
    const original = run('Fresh generation', null);
    run('Generation + first save', cache, original);
    run('Memory reuse', cache, original);
    const restarted = assetCache({ store: artStore({ dir }) });
    run('Disk reuse', restarted, original);
    if (restarted.stats.diskHits !== specs.length || cache.stats.memoryHits !== specs.length)
      throw Error('Cache unavailable or full');
    console.log(
      specs.length,
      'identical poses verified. Temporary storage:',
      Math.ceil(store.stats.bytes / 1024),
      'KiB.',
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
benchmark().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
