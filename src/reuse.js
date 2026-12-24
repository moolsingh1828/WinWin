// The byte budget counts RGBA payloads. Canvas surfaces and renderer scratch space are separate.
export function assetCache({ limit = 32 * 1024 * 1024, store } = {}) {
  const entries = new Map();
  const stats = { memoryHits: 0, diskHits: 0, built: 0, bytes: 0 };
  function get(key, ctx, build) {
    if (entries.has(key)) {
      const image = entries.get(key);
      entries.delete(key);
      entries.set(key, image);
      stats.memoryHits++;
      return image;
    }
    let image = store?.read(key, ctx);
    if (image) stats.diskHits++;
    else {
      image = build();
      stats.built++;
      store?.write(key, image);
    }
    const bytes = image.data.byteLength;
    if (bytes <= limit) {
      while (stats.bytes + bytes > limit && entries.size) {
        const oldest = entries.keys().next().value;
        stats.bytes -= entries.get(oldest).data.byteLength;
        entries.delete(oldest);
      }
      entries.set(key, image);
      stats.bytes += bytes;
    }
    return image;
  }
  return { get, stats };
}
export const previewModes = [
  { name: 'Light', width: 270, height: 480, fps: 10 },
  { name: 'Balanced', width: 540, height: 960, fps: 15 },
  { name: 'Full speed', width: 540, height: 960, fps: 30 },
];
export function previewFrame(offset, elapsedMs, mode) {
  return offset + Math.floor((Math.max(0, elapsedMs) * mode.fps) / 1000) * (30 / mode.fps);
}

// Pool lifetime is tied to a single registry snapshot. Only recent decoded images are retained.
export function imagePool(decode, limit = 64 * 1024 * 1024) {
  const recent = new Map(),
    pending = new Map();
  let bytes = 0;
  async function get(key) {
    if (recent.has(key)) {
      const entry = recent.get(key);
      recent.delete(key);
      recent.set(key, entry);
      return entry.image;
    }
    if (pending.has(key)) return pending.get(key);
    const job = Promise.resolve()
      .then(() => decode(key))
      .then((image) => {
        const size = image.width * image.height * 4;
        if (size > 0 && size <= limit) {
          while (recent.size && bytes + size > limit) {
            const oldest = recent.keys().next().value;
            bytes -= recent.get(oldest).size;
            recent.delete(oldest);
          }
          recent.set(key, { image, size });
          bytes += size;
        }
        return image;
      })
      .finally(() => pending.delete(key));
    pending.set(key, job);
    return job;
  }
  return {
    get,
    get bytes() {
      return bytes;
    },
  };
}
