// The layout stores scene-local frame numbers. No changes to the story manifest are needed.
export const transitions = ['Smooth', 'Linear', 'Hold'];
const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
export function retime(keys, oldDuration, duration) {
  const result = new Map();
  if (!Array.isArray(keys)) return [];
  const last = duration - 1;
  for (const k of keys) {
    if (!k || !Number.isInteger(k.frame) || ![k.x, k.y, k.size].every(Number.isFinite)) continue;
    result.set(k.frame, {
      frame: k.frame,
      x: clamp(k.x, 0, 540),
      y: clamp(k.y, 0, 960),
      size: clamp(k.size, 1, 700),
    });
  }
  const sorted = [...result.values()].sort((a, b) => a.frame - b.frame);
  // Reserve space for later markers when rounding times into a shorter shot.
  const count = Math.min(sorted.length, duration);
  let previous = -1;
  return Array.from({ length: count }, (_, i) => {
    const key = sorted[Math.round((i * (sorted.length - 1)) / Math.max(1, count - 1))];
    const scaled = Math.round((key.frame * last) / Math.max(1, (oldDuration || duration) - 1));
    previous = clamp(scaled, previous + 1, duration - count + i);
    return { ...key, frame: previous };
  });
}
export function sampleTrack(item, local) {
  const keys = item.keys;
  if (!keys?.length) return item;
  const next = keys.findIndex((k) => k.frame >= local);
  const b = next < 0 ? keys.at(-1) : keys[next];
  const a = next <= 0 ? b : keys[next - 1];
  let t = a === b || local === b.frame ? 1 : (local - a.frame) / (b.frame - a.frame);
  if (t < 1) {
    if (item.transition === 'Hold') t = 0;
    else if (item.transition !== 'Linear') t = t * t * (3 - 2 * t);
  }
  const mix = (k) => a[k] + (b[k] - a[k]) * t;
  return { ...item, x: mix('x'), y: mix('y'), size: mix('size') };
}
export function putKey(item, frame, changes = {}) {
  const { x, y, size } = { ...item, ...changes };
  return [...(item.keys || []).filter((k) => k.frame !== frame), { frame, x, y, size }].sort(
    (a, b) => a.frame - b.frame,
  );
}
export function moveKey(keys, from, to, duration) {
  const i = keys.findIndex((k) => k.frame === from);
  if (i < 0) return keys;
  const frame = clamp(
    Math.round(to),
    i ? keys[i - 1].frame + 1 : 0,
    i < keys.length - 1 ? keys[i + 1].frame - 1 : duration - 1,
  );
  return keys.map((k, j) => (j === i ? { ...k, frame } : k));
}
