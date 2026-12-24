import { createHash, randomUUID } from 'node:crypto';
import { deflateSync, inflateSync } from 'node:zlib';
import { join } from 'node:path';
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync, renameSync, rmSync } from 'node:fs';

const hash = (data) => createHash('sha256').update(data).digest();
const header = 72;
const maxBytes = 48 * 1024 * 1024;
// Each entry stores a versioned identity, payload checksum, dimensions and lossless pixels.
// A full or unavailable store must never prevent an ordinary render.
export function artStore({
  dir = 'out/character-cache',
  limit = 512 * 1024 * 1024,
  refresh = false,
  version,
} = {}) {
  const revision =
    version ??
    hash(
      Buffer.concat(
        ['jugnu.js', 'rig.js'].map((file) => readFileSync(new URL('../src/' + file, import.meta.url))),
      ),
    ).toString('hex');
  const fileFor = (key) => hash(revision + '|' + key).toString('hex') + '.rgba';
  const files = new Map(),
    fresh = new Set();
  const stats = { bytes: 0, written: 0, skipped: 0, invalid: 0 };
  try {
    for (const name of readdirSync(dir)) {
      if (!/^[a-f0-9]{64}\.rgba$/.test(name)) continue;
      const size = statSync(join(dir, name)).size;
      files.set(name, size);
      stats.bytes += size;
    }
  } catch (e) {
    if (e.code !== 'ENOENT') stats.skipped++;
  }
  function has(key) {
    const name = fileFor(key);
    return files.has(name) && (!refresh || fresh.has(name));
  }
  function read(key, ctx) {
    if (!has(key)) return;
    const name = fileFor(key);
    try {
      if (files.get(name) > maxBytes + header) throw Error();
      const bytes = readFileSync(join(dir, name));
      if (
        bytes.length < header ||
        bytes.subarray(0, 32).toString('hex') !== name.slice(0, 64) ||
        !hash(bytes.subarray(64)).equals(bytes.subarray(32, 64))
      )
        throw Error();
      const w = bytes.readUInt32LE(64),
        h = bytes.readUInt32LE(68),
        size = w * h * 4;
      if (!size || size > maxBytes) throw Error();
      const pixels = inflateSync(bytes.subarray(header), { maxOutputLength: size });
      if (pixels.length !== size) throw Error();
      const image = ctx.createImageData(w, h);
      image.data.set(pixels);
      return image;
    } catch {
      stats.invalid++;
      return;
    }
  }
  function write(key, image) {
    const name = fileFor(key),
      previous = files.get(name) || 0;
    const path = join(dir, name),
      temp = path + '.' + randomUUID() + '.tmp';
    if (stats.bytes - previous >= limit || image.data.byteLength > maxBytes) {
      stats.skipped++;
      return;
    }
    try {
      const packed = deflateSync(image.data, { level: 1 });
      const length = header + packed.length;
      if (stats.bytes - previous + length > limit || packed.length > maxBytes) {
        stats.skipped++;
        return;
      }
      const bytes = Buffer.allocUnsafe(length);
      Buffer.from(name.slice(0, 64), 'hex').copy(bytes);
      bytes.writeUInt32LE(image.width, 64);
      bytes.writeUInt32LE(image.height, 68);
      packed.copy(bytes, header);
      hash(bytes.subarray(64)).copy(bytes, 32);
      mkdirSync(dir, { recursive: true });
      writeFileSync(temp, bytes, { flag: 'wx' });
      renameSync(temp, path);
      stats.bytes += length - previous;
      stats.written++;
      fresh.add(name);
      files.set(name, length);
    } catch {
      stats.skipped++;
    } finally {
      try {
        rmSync(temp, { force: true });
      } catch {}
    }
  }
  return { has, read, write, stats };
}
