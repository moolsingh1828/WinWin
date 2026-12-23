import { gestures, skeleton, expressions } from './rig.js';
import { retime, sampleTrack } from './keyframes.js';
import { referenceKey } from './library.js';
// Orthographic ellipsoid rasterizer. The depth buffer lets animated features pass in front of each other.
const { sin, cos, sqrt, max, min, PI } = Math;
const clamp = (x) => max(0, min(1, x));
function ease(x) {
  x = clamp(x);
  return x * x * (3 - 2 * x);
}
export const demo = {
  title: 'Jugnu',
  asset_requests: [],
  scenes: ['Itna andhera…', 'Tum akele ho?', 'Hum toh hazaaron hain!'].map((explain_line, i) => ({
    background: 'bg_night_camp',
    characters: ['char_lomdi'],
    explain_line,
    durationFrames: [90, 90, 120][i],
    props: [],
    sfx_cues: [],
  })),
};
function fox(ctx, size, time, look, glow, pose = null) {
  const bear = pose?.bear,
    reach = pose?.reach || 0,
    stride = pose?.stride || 0;

  const w = Math.ceil(470 * size),
    h = Math.ceil(510 * size);
  const img = ctx.createImageData(w, h),
    pixels = img.data,
    zbuf = new Float32Array(w * h);
  function ball(x, y, z, a, b, d, col, angle = 0, shine = 0) {
    x = (x + 235) * size;
    y = (y + 255) * size;
    const c = cos(angle),
      s = sin(angle),
      radius = max(a, b) * size;
    const x0 = max(0, Math.floor(x - radius)),
      x1 = min(w, Math.ceil(x + radius)),
      y1 = min(h, Math.ceil(y + radius));
    const red = col >> 16,
      green = (col >> 8) & 255,
      blue = col & 255;
    for (let j = max(0, Math.floor(y - radius)); j < y1; j++) {
      for (let i = x0; i < x1; i++) {
        const u = ((i - x) * c + (j - y) * s) / (size * a),
          v = ((j - y) * c - (i - x) * s) / (size * b);
        const q = 1 - u * u - v * v;
        if (q <= 0) continue;
        const n = sqrt(q),
          depth = z + d * n + 300,
          k = j * w + i;
        if (depth <= zbuf[k]) continue;
        zbuf[k] = depth;
        const nx = u * c - v * s,
          ny = v * c + u * s;
        const light = max(0, 0.22 - 0.46 * nx - 0.58 * ny + 0.51 * n);
        const rim = max(0, 0.84 * nx - 0.56 * ny - 0.48 * n);
        const highlight = shine * Math.pow(max(0, -0.28 * nx - 0.46 * ny + 0.842 * n), 23);
        const warm = glow * max(0, 1 - ((i / size - 235) ** 2 + (j / size - 223) ** 2) / 10500);
        pixels[4 * k] = red * (0.43 + 0.66 * light) + 200 * rim + highlight + warm * 100;
        pixels[4 * k + 1] = green * (0.35 + 0.7 * light) + 111 * rim + highlight + warm * 65;
        pixels[4 * k + 2] = blue * (0.58 + 0.44 * light) + 50 * rim + highlight + 12 + warm * 13;
        pixels[4 * k + 3] = 255;
      }
    }
  }
  const orange = bear ? 0x975131 : 0xff7524,
    cream = bear ? 0xffbf79 : 0xffe7be,
    brown = 0x421932,
    ink = 0x160e21;
  const breath = sin(time * 3),
    lift = 4 * breath;
  if (!bear)
    for (let i = 0; i <= 32; i++) {
      let t = i / 32,
        r = 24 + 21 * sin(t * PI) - 21 * t ** 8;
      ball(
        (pose ? -1 : 1) * (61 + 113 * sin(1.7 * t) + 14 * sin(3 * time) * t),
        173 - 151 * t * t + 14 * sin(time * 3) * t,
        -110 + i,
        r,
        r,
        r,
        i > 23 ? cream : orange,
      );
    }
  ball(0, 116 + lift, -10, 83, 111, 76, orange);
  ball(0, 126 + lift, 41, 57, 84, 32, cream);
  function drawChain([a, b, c], z, r, dy) {
    for (const [from, to] of [
      [a, b],
      [b, c],
    ]) {
      const dx = to.x - from.x,
        delta = to.y - from.y;
      ball(
        (from.x + to.x) / 2,
        (from.y + to.y) / 2 + dy,
        z,
        r,
        Math.hypot(dx, delta) / 2 + 12,
        r + 2,
        orange,
        -Math.atan2(dx, delta),
      );
    }
    ball(b.x, b.y + dy, z, r, r, r + 2, orange);
  }
  if (pose?.skeleton) {
    for (const { arm, leg, side, palm, point } of pose.skeleton) {
      drawChain(leg, 0, 30, 0);
      ball(leg[2].x, leg[2].y, 24, 34, 22, 41, brown);
      drawChain(arm, 66, 20, lift);
      const x = arm[2].x,
        y = arm[2].y + lift;
      ball(x, y, 108, 25, 26, 24, brown);
      ball(x - side * 16, y - 9, 111, 11, 13, 12, brown);
      if (point > 0.1) ball(x + side * 21 * point, y - 7, 111, 25 * point, 10, 11, brown);
      if (palm > 0.1) ball(x, y + 4, 131, 13 * palm, 12 * palm, 4, 0xe58268);
    }
  } else
    for (const side of [-1, 1]) {
      if (!pose) {
        ball(side * 72, 177, 0, 41, 51, 40, orange);
        ball(side * 71, 209, 48, 38, 24, 42, brown);
        ball(side * 49, 158 + lift, 65, 24, 58, 26, orange, side * 0.08);
        ball(side * 45, 214, 79, 29, 23, 29, brown);
      } else {
        const step = side * stride;
        const up = pose.walk * max(0, side * cos(pose.phase)) * 29;
        ball(side * 43 + step * 12, 183 - up / 2, 0, 34, 48, 37, orange, -0.25 * step);
        ball(side * 46 + step * 26, 217 - up, 24, 34, 22, 41, brown);
        const hand = side === (bear ? -1 : 1) ? reach : 0;
        const sx = side * 61,
          sy = 106 + lift;
        const px = side * (79 + 69 * hand) - step * 21,
          py = 176 - 126 * hand + lift * (1 - hand);
        ball(
          (sx + px) / 2,
          (sy + py) / 2,
          56,
          22,
          Math.hypot(px - sx, py - sy) / 2 + 12,
          24,
          orange,
          -Math.atan2(px - sx, py - sy),
        );
        ball(px, py, 85, 25, 28, 24, brown);
        ball(px - side * 17, py - 9, 86, 12, 14, 12, brown);
        if (hand > 0.1) ball(px, py + 4, 108, 13 * hand, 12 * hand, 4, 0xe58268);
      }
    }
  ball(0, 75 + lift, 60, 93, 26, 36, bear ? 0xca334b : 0x14a599, 0.02);
  ball(-60, 105 + lift, 85, 22, 51, 16, bear ? 0x9b1638 : 0x198d90, 0.45);
  ball(-37, 84 + lift, 98, 21, 21, 20, 0xfab344, 0, 90);
  const tilt = 0.11 * sin(time * 1.8) + 0.15 * look + (pose?.tilt || 0);
  const nod = lift + (pose?.nod || 0) + 10 * Math.exp(-((time - 5.33) ** 2) * 22);
  function head(x, y, z, a, b, d, color, angle = 0, spec = 0) {
    ball(
      x * cos(tilt) - y * sin(tilt) + look * 12,
      x * sin(tilt) + y * cos(tilt) - 32 + nod,
      z,
      a,
      b,
      d,
      color,
      angle + tilt,
      spec,
    );
  }
  for (const side of [-1, 1]) {
    if (bear) {
      head(side * 103, -90, -35, 48, 48, 43, orange);
      head(side * 103, -90, 1, 31, 31, 17, brown);
      head(side * 103, -90, 13, 23, 23, 10, 0xcd7b63);
      continue;
    }
    const twitch = 0.08 * sin(time * 5 + side);
    for (let i = 0; i <= 20; i++) {
      let t = i / 20,
        r = 48 - 41 * t;
      head(side * (76 + t * (36 + 20 * twitch)), -53 - 104 * t, -36, r, r, r, i > 14 ? brown : orange);
      if (i < 16)
        head(
          side * (76 + t * (36 + 20 * twitch)),
          -53 - 104 * t,
          8 - 27 * t,
          r * 0.64,
          r * 0.68,
          r * 0.45,
          0xdd695b,
        );
    }
  }
  head(0, 0, 3, 139, 116, 98, orange);
  if (!bear)
    for (let i = 0; i < 3; i++) head(-24 + i * 20, -103 + i * 4, 28 + i * 4, 17, 38, 23, orange, -0.65);
  const emotion = pose?.expression;
  const surprised = emotion === 'Surprised',
    happy = emotion === 'Happy',
    angry = emotion === 'Angry',
    worried = emotion === 'Worried';
  const brow = angry ? -0.5 : worried ? 0.48 : 0.16 + glow * 0.15;
  const blink =
    1 - 0.94 * max(...[1.22, 3.4, 5.35, 7.15, 9.4].map((t) => Math.exp(-((time - t) ** 2) * 130)));
  for (const side of [-1, 1]) {
    if (!bear) head(side * 65, 43, 46, 79, 49, 46, cream, -side * 0.29);
    const x = side * 53 + look * 9;
    head(x, -10, 84, 35, 43 * blink, 22, brown);
    if (blink > 0.48) {
      head(x, -8, 91, 32, 39 * blink, 22, 0xfff6d9);
      const pupil = x + 12 * look - side * 4,
        py = -9 + (-2 + glow * 9) * blink;
      head(pupil, py, 109, surprised ? 19 : 24, (surprised ? 24 : 31) * blink, 14, 0x9a4a21);
      head(pupil, py - 3 * blink, 117, surprised ? 15 : 20, (surprised ? 19 : 25) * blink, 13, ink, 0, 48);
      head(pupil - 7, py - 14 * blink, 131, 7 * blink, 8 * blink, 4, 0xffffff, 0, 160);
      head(pupil + 8, py + 7 * blink, 130, 3 * blink, 3 * blink, 3, 0xffdb8c);
    }
    head(
      x,
      (surprised ? -80 : angry ? -54 : -64) + 5 * sin(time * 3 + side),
      83,
      23,
      angry ? 8 : 6,
      7,
      brown,
      side * brow,
    );
    head(side * 89, 35, 91, 19, 8, 4, 0xf59467, -side * 0.2);
  }
  if (bear) head(look * 16, 47, 80, 64, 39, 17, cream);
  if (pose?.aperture !== undefined) {
    const gap = pose.aperture * 4;
    head(look * 16, 64, 105, happy ? 28 : surprised ? 13 : 19, 3 + gap, 8, brown);
    if (gap >= 8) head(look * 16, 65 + gap / 2, 113, 10, gap / 3, 3, 0xff8084);
  } else if (angry || worried) {
    for (let i = -20; i <= 20; i += 2) head(look * 16 + i, 64 + (i * i) / 45, 107, 4, 4, 4, brown);
  } else if (happy || surprised) {
    head(look * 16, 59, 101, happy ? 31 : 14, 18, 9, brown);
    head(look * 16, 70, 109, happy ? 19 : 8, 6, 3, 0xff8084);
  } else {
    head(look * 16, 58, 98, 18, 11 + glow * 6 + (pose?.talk || 0) * 6, 8, brown);
    head(look * 16, 64, 105, 11, 5, 3, 0xff8084);
  }
  for (const side of [-1, 1]) head(side * 19 + look * 16, 41, 100, 31, 21, 24, cream);
  head(look * 17, 25, 126, 21, 15, 15, ink, 0, 110);
  return img;
}
function dot(g, x, y, r, color) {
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, r, 0, PI * 2);
  g.fill();
}
function halo(g, x, y, r, color) {
  const grad = g.createRadialGradient(x, y, 0, x, y, r);
  grad.addColorStop(0, color);
  grad.addColorStop(1, 'rgba(255,173,54,0)');
  dot(g, x, y, r, grad);
}
function forest(g) {
  const sky = g.createLinearGradient(0, 0, 0, 960);
  ['#0a1234', '#283277', '#b25781', '#ffac67', '#2f5470', '#112138', '#060f28'].forEach((c, i) =>
    sky.addColorStop(i / 6, c),
  );
  g.fillStyle = sky;
  g.fillRect(0, 0, 540, 960);
  halo(g, 355, 231, 150, '#ffd79a90');
  dot(g, 355, 231, 41, '#fff6cf');
  for (let i = 0; i < 125; i++) dot(g, (i * 247) % 540, (i * i * 37) % 365, 0.5 + (i % 3) * 0.4, '#fff5db94');
  for (let k = 0; k < 3; k++) {
    g.fillStyle = ['#70517b', '#3a3d66', '#202e51'][k];
    g.beginPath();
    g.moveTo(0, 650);
    for (let x = 0; x <= 540; x += 3)
      g.lineTo(x, 450 + k * 65 + 46 * sin(x / 84 + k * 4) + 14 * sin(x / 32 + k));
    g.lineTo(540, 650);
    g.fill();
  }
  for (let i = 0; i < 75; i++) {
    const x = (i * 163) % 555,
      y = 516 + (i % 5) * 31,
      h = 115 + 67 * cos(i * 32) + (140 * Math.abs(x - 270)) / 270;
    g.fillStyle = ['#393462', '#232b51', '#192849', '#102344', '#091c33'][i % 5];
    for (let j = 0; j < 4; j++) {
      g.beginPath();
      g.moveTo(x, y - h + j * h * 0.16);
      g.lineTo(x - h * (0.1 + j * 0.021), y - h * 0.56 + j * h * 0.19);
      g.lineTo(x + h * (0.1 + j * 0.021), y - h * 0.56 + j * h * 0.19);
      g.fill();
    }
  }
  for (let s of [-1, 1]) {
    g.fillStyle = '#07172e';
    g.beginPath();
    g.moveTo(270 + s * 280, 0);
    g.lineTo(270 + s * 178, 0);
    g.quadraticCurveTo(270 + s * 267, 383, 270 + s * 162, 713);
    g.lineTo(270 + s * 287, 791);
    g.fill();
    for (let i = 0; i < 48; i++)
      dot(
        g,
        270 + s * (109 + (i % 6) * 35 + sin(i * 24) * 37),
        i * 3 - 56,
        46 + 24 * cos(i),
        i % 2 ? '#0c2442' : '#102b4c',
      );
  }
  const floor = g.createLinearGradient(0, 605, 0, 947);
  floor.addColorStop(0, '#1b5460');
  floor.addColorStop(1, '#061127');
  g.fillStyle = floor;
  g.beginPath();
  g.ellipse(270, 965, 630, 362, 0, 0, PI * 2);
  g.fill();
  for (let i = 0; i < 450; i++) {
    const x = (i * 167) % 540,
      y = 630 + ((i * i * 17) % 330);
    g.fillStyle = i % 3 ? '#09233488' : '#47958866';
    g.beginPath();
    g.ellipse(x, y, 2, 4 + (i % 12), sin(i) * 0.8, 0, PI * 2);
    g.fill();
  }
}
export function painter(canvas, create = () => document.createElement('canvas')) {
  const g = canvas.getContext('2d'),
    bg = create(),
    sprite = create();
  bg.width = canvas.width;
  bg.height = canvas.height;
  const scale = canvas.width / 540,
    b = bg.getContext('2d');
  b.scale(scale, scale);
  forest(b);
  return function paint(t) {
    const shot = t < 3 ? 0 : t < 6 ? 1 : 2;
    const z = shot === 0 ? 0.83 + 0.06 * t : shot === 1 ? 1.62 + 0.08 * (t - 3) : 1.15 - 0.09 * (t - 6);
    const y = shot === 1 ? 472 : 703 - 225 * z;
    const approach = ease((t - 2.6) / 2.4),
      depart = ease((t - 5.6) / 1.5);
    const glow = approach * (1 - depart);
    const look = 0.88 * sin(t * 2 - 1.7) * (1 - approach) - depart * 0.25;
    const x = 270 + look * 23;
    g.setTransform(scale, 0, 0, scale, 0, 0);
    const zoom = 1 + (z - 0.76) * 0.33;
    g.drawImage(bg, 270 - 270 * zoom, 500 - 500 * zoom, 540 * zoom, 960 * zoom);
    g.fillStyle = '#041127aa';
    g.beginPath();
    g.ellipse(270, y + 223 * z, 169 * z, 24 * z, 0, 0, PI * 2);
    g.fill();
    for (let i = 0; i < 96; i++) {
      const u = ((i * 137.35) % 540) + 24 * sin(i + t),
        v = ((i * 83.3) % 900) + 27 * cos(t + i) - 100 * depart;
      if (i < 73 && t < 6) continue;
      const a = i < 73 ? ease((t - 6 - i * 0.013) / 1.2) : 0.18;
      g.globalAlpha = a * (0.65 + 0.35 * sin(t * 4 + i * 23));
      halo(g, u, v, 14 + (i % 6) * 4, '#ffbb41d0');
      dot(g, u, v, 1 + (i % 4) * 0.55, '#ffffad');
    }
    g.globalAlpha = 1;
    const img = fox(g, scale * z, t, look, glow);
    sprite.width = img.width;
    sprite.height = img.height;
    sprite.getContext('2d').putImageData(img, 0, 0);
    g.drawImage(sprite, 270 - 235 * z, y - 255 * z, 470 * z, 510 * z);
    const fx = x + (1 - approach) * 178 * sin(t * 2 - 1.7) - depart * 127,
      fy =
        (1 - approach) * (310 + 71 * sin(t * 3)) + approach * (y - 35 * z) - depart * (209 + 42 * sin(t * 3));
    halo(g, fx, fy, 106, '#ffa923a0');
    halo(g, fx, fy, 40, '#ffeb55');
    for (let s of [-1, 1]) {
      g.fillStyle = '#fffed9aa';
      g.beginPath();
      g.ellipse(fx + s * 9, fy - 8, 5, 11, s * (0.9 + 0.51 * sin(39 * t)), 0, PI * 2);
      g.fill();
    }
    dot(g, fx, fy, 8, '#fffccd');
    for (let i = 0; i < 12; i++) {
      const u = (i * 289) % 580,
        v = 920 + 52 * cos(i + t * 0.6);
      halo(g, u, v, 60, '#ffad493d');
    }
    g.textAlign = 'center';
    g.font = 'bold 29px sans-serif';
    const title = demo.scenes[shot].explain_line;
    g.shadowColor = '#000';
    g.shadowBlur = 8 * scale;
    g.fillStyle = '#fff5d8';
    g.fillText(title, 270, 807, 465);
    g.shadowBlur = 0;
    g.fillStyle = 'rgba(4,8,25,' + (1 - min(ease(t * 3), ease((10 - t) * 2))) + ')';
    g.fillRect(0, 0, 540, 960);
  };
}
export function timeline(manifest) {
  let cursor = 0;
  return manifest.scenes.map((scene, i) => {
    const start = cursor;
    cursor += scene.durationFrames;
    return { ...scene, i, start, end: cursor };
  });
}
export function positions(scene, layout, frame = scene.start) {
  return scene.characters.map((id, i) => {
    const saved = layout[scene.i + '_' + id] || {};
    const item = {
      x: (540 * (i + 1)) / (scene.characters.length + 1),
      y: 504,
      size: Math.min(390, 495 / scene.characters.length),
      ...saved,
      id,
    };
    if (!saved.keys?.length) return item;
    item.keys = retime(saved.keys, saved.keyDuration, scene.durationFrames);
    return sampleTrack(item, frame - scene.start);
  });
}
export const builtIn = ['bg_night_camp', 'char_bhalu_bhai', 'char_lomdi'];
export const cameras = ['Gentle drift', 'Locked', 'Push in', 'Pull back', 'Pan left', 'Pan right'];
export const actions = ['Idle', 'Nod', 'Wave', 'Walk left', 'Walk right', ...gestures];
const fraction = (scene, frame) => clamp((frame - scene.start) / max(1, scene.durationFrames - 1));
export function framing(scene, frame, layout) {
  const mode = layout[scene.i + '_camera'] || cameras[0];
  const f = ease(fraction(scene, frame));
  const pan = mode === 'Pan left' ? 1 : mode === 'Pan right' ? -1 : 0;
  const zoom = pan ? 1.2 : mode === 'Push in' ? 1 + 0.25 * f : mode === 'Pull back' ? 1.25 - 0.25 * f : 1;
  return {
    zoom,
    dx: 270 * (1 - zoom) + pan * (2 * f - 1) * 52,
    dy: 480 * (1 - zoom),
    background: mode === cameras[0] ? 1 + 0.06 * fraction(scene, frame) : 1,
  };
}
export function stagePoint(point, camera) {
  return { x: (point.x - camera.dx) / camera.zoom, y: (point.y - camera.dy) / camera.zoom };
}
export function poseAt(item, scene, frame) {
  const time = (frame - scene.start) / 30;
  const f = fraction(scene, frame);
  const direction = item.action === 'Walk left' ? -1 : item.action === 'Walk right' ? 1 : 0;
  const length = Math.min(140, (scene.durationFrames - 1) * 2, item.size * 0.48);
  const phase = 2 * PI * (time * 1.55);
  const walk = direction && f < 1 ? sin(PI * f) ** 0.5 : 0;
  const beat = sin(PI * min(1, max(f, time / 1.75))) ** 2;
  const wave = item.action === 'Wave' ? beat : 0;
  return {
    offset: direction * length * (ease(f) - 1),
    walk,
    phase,
    stride: direction * walk * sin(phase),
    reach: wave * (0.86 + 0.14 * sin(time * 17)),
    tilt: wave * 0.14,
    nod: item.action === 'Nod' ? beat * (5 - 14 * cos(time * 10)) : 0,
  };
}
export function reuseLayout(layout, previous, scene) {
  const next = { ...layout, [scene.i + '_camera']: layout[previous.i + '_camera'] || cameras[0] };
  for (const item of positions(previous, layout)) {
    if (!scene.characters.includes(item.id)) continue;
    const { x, y, size, action, expression, look, transition } = item;
    next[scene.i + '_' + item.id] = {
      x,
      y,
      size,
      action,
      expression,
      look,
      transition,
      keys: retime(item.keys, previous.durationFrames, scene.durationFrames),
      keyDuration: scene.durationFrames,
    };
  }
  return next;
}
// Only the rig inputs affect these pixels. Captions, camera translation, and backgrounds are composited later.
export function actorSpec(item, scene, frame, scale, zoom) {
  const bear = item.id === 'char_bhalu_bhai';
  const pose = poseAt(item, scene, frame);
  const facing = pose.walk ? (item.action === 'Walk left' ? -0.7 : 0.7) : item.x < 270 ? 0.5 : -0.5;
  const size = (item.size / 344) * scale * zoom;
  if (!Number.isFinite(size) || size <= 0 || size > 5.1) throw Error('Character size out of range.');
  const time = (frame - scene.start) / 30 + (bear ? 0.66 : 0);
  const { offset, ...rig } = pose;
  const tick = Math.round(52 * Math.min(1, Math.max(fraction(scene, frame), (frame - scene.start) / 52)));
  rig.motion = gestures.includes(item.action) && tick > 0 && tick < 52 ? [item.action, tick] : ['Idle', 0];
  if (typeof item.mouth === 'string' && item.id === scene.speaker) {
    const level = item.mouth[frame - scene.start];
    rig.aperture = level && /^[0-4]$/.test(level) ? Number(level) : 0;
  }
  rig.expression = expressions.includes(item.expression) ? item.expression : 'Neutral';
  const key = JSON.stringify([bear, size, time, facing, rig]);
  return { key, size, time, facing, offset, rig: { bear, ...rig } };
}
export function actorPixels(ctx, spec, cache) {
  const build = () =>
    fox(ctx, spec.size, spec.time, spec.facing, 0, { ...spec.rig, skeleton: skeleton(spec.rig) });
  return cache ? cache.get(spec.key, ctx, build) : build();
}
export function* actorSpecs(scene, layout, sources, scale = 2) {
  if (
    !scene.characters.some(
      (id) => builtIn.includes(id) && !sources.has(id) && !layout[scene.i + '_' + id]?.look,
    )
  )
    return;
  for (let frame = scene.start; frame < scene.end; frame++) {
    const { zoom } = framing(scene, frame, layout);
    for (const item of positions(scene, layout, frame)) {
      if (!item.look && builtIn.includes(item.id) && !sources.has(item.id))
        yield actorSpec(item, scene, frame, scale, zoom);
    }
  }
}
export function draftPainter(canvas, images, layout, create = () => document.createElement('canvas'), cache) {
  let woods, sprite;
  const g = canvas.getContext('2d');
  return (scene, frame) => {
    const scale = canvas.width / 540;
    g.setTransform(scale, 0, 0, scale, 0, 0);
    const camera = framing(scene, frame, layout);
    g.save();
    g.translate(camera.dx, camera.dy);
    g.scale(camera.zoom, camera.zoom);
    let bg = images.get(scene.background);
    if (!bg && scene.background === 'bg_night_camp') {
      if (cache?.woods?.width === canvas.width && cache.woods.height === canvas.height) woods = cache.woods;
      if (!woods) {
        woods = create();
        woods.width = canvas.width;
        woods.height = canvas.height;
        const layer = woods.getContext('2d');
        layer.scale(scale, scale);
        forest(layer);
        if (cache) cache.woods = woods;
      }
      bg = woods;
    }
    g.fillStyle = '#121d32';
    g.fillRect(0, 0, 540, 960);
    if (bg) {
      const ratio = Math.max(540 / bg.width, 960 / bg.height) * camera.background;
      g.drawImage(
        bg,
        270 - (bg.width * ratio) / 2,
        480 - (bg.height * ratio) / 2,
        bg.width * ratio,
        bg.height * ratio,
      );
    }
    for (const item of positions(scene, layout, frame)) {
      const { id, x, y, size } = item;
      const img = images.get(referenceKey(id, item.look));
      if (!img && !item.look && builtIn.includes(id)) {
        const z = size / 344;
        const spec = actorSpec(item, scene, frame, scale, camera.zoom);
        const art = actorPixels(g, spec, cache);
        g.save();
        g.translate(spec.offset, 0);
        sprite ??= create();
        sprite.width = art.width;
        sprite.height = art.height;
        sprite.getContext('2d').putImageData(art, 0, 0);
        g.fillStyle = '#04112788';
        g.beginPath();
        g.ellipse(x, y + 230 * z, 108 * z, 16 * z, 0, 0, 2 * PI);
        g.fill();
        g.drawImage(sprite, x - 235 * z, y - 255 * z, 470 * z, 510 * z);
        g.restore();
        continue;
      }
      if (!img) continue;
      const ratio = size / Math.max(img.width, img.height * 0.72);
      g.drawImage(
        img,
        x - (img.width * ratio) / 2,
        y - (img.height * ratio) / 2,
        img.width * ratio,
        img.height * ratio,
      );
    }
    g.restore();
    const shade = g.createLinearGradient(0, 648, 0, 951);
    shade.addColorStop(0, '#06091a00');
    shade.addColorStop(1, '#06091ae8');
    g.fillStyle = shade;
    g.fillRect(0, 648, 540, 312);
    g.textAlign = 'center';
    g.font = 'bold 26px sans-serif';
    g.fillStyle = 'white';
    const lines = [];
    let line = '';
    for (const word of scene.explain_line.split(/\s+/)) {
      const next = (line + ' ' + word).trim();
      if (line && g.measureText(next).width > 452) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    if (line) lines.push(line);
    const pages = Math.ceil(lines.length / 3);
    const start = 3 * Math.floor(((frame - scene.start) * pages) / scene.durationFrames);
    g.shadowColor = '#000';
    g.shadowBlur = 6 * scale;
    lines.slice(start, start + 3).forEach((l, i) => g.fillText(l, 270, 752 + i * 35, 460));
    g.shadowBlur = 0;
  };
}

// Two rigs share a world-space meeting point at the peak of the high five.
export const taali = {
  title: 'Taali',
  asset_requests: [],
  scenes: ['Jugnu ki light gayi!', 'Ek taali ho jaaye?', 'Ek… do… teen!', 'Arre! Poora jungle ON!'].map(
    (explain_line, i) => ({
      background: 'bg_night_camp',
      characters: ['char_lomdi', 'char_bhalu_bhai'],
      props: [],
      sfx_cues: [],
      explain_line,
      durationFrames: [84, 72, 48, 96][i],
    }),
  ),
};
export function blocking(t) {
  const walk = ease((t - 0.75) / 0.38) * (1 - ease((t - 3.25) / 0.38));
  const phase = (t - 0.75) * PI * 2.15;
  const reach = ease((t - 5.85) / 0.55) * (1 - ease((t - 6.56) / 0.48));
  const burst = ease((t - 6.4) / 0.23);
  const jump = sin(PI * clamp((t - 6.55) / 0.75)) * 47;
  return { walk, phase, reach, burst, jump, arrival: clamp((t - 0.75) / 2.88) };
}
export function taaliPainter(canvas, create = () => document.createElement('canvas')) {
  const g = canvas.getContext('2d'),
    scale = canvas.width / 540,
    bg = create(),
    sprite = create();
  bg.width = canvas.width;
  bg.height = canvas.height;
  const b = bg.getContext('2d');
  b.scale(scale, scale);
  forest(b);
  const shots = timeline(taali);
  return (t) => {
    const { walk, phase, reach, burst, jump, arrival } = blocking(t);
    const shot = shots.find((s) => t * 30 < s.end) || shots.at(-1);
    const close = 1 - ease((t - 1.2) / 2.3);
    const zoom = 1 + 0.49 * close + 0.22 * ease((t - 4.6) / 1.6) - 0.22 * ease((t - 6.4) / 0.92);
    const center = 270 - 86 * close;
    g.setTransform(scale, 0, 0, scale, 0, 0);
    g.save();
    g.translate(270, 493);
    g.scale(zoom, zoom);
    g.translate(-center, -493);
    g.drawImage(bg, 0, 0, 540, 960);
    g.fillStyle = 'rgba(3,4,40,' + 0.33 * (1 - burst) + ')';
    g.fillRect(0, 0, 540, 960);
    for (let i = 0; i < 99; i++) {
      const x = ((i * 183.4) % 540) + sin(i + t) * 14,
        y = ((i * 72.39) % 730) + 16 * cos(i + t * 2);
      const light = ease((t - 6.4 - Math.hypot(x - 270, y - 530) * 0.002) / 0.27);
      g.globalAlpha = (0.09 + light * 0.91) * (0.72 + sin(i + t * 5) * 0.28);
      halo(g, x, y, 25 + (i % 7), '#ffac26ca');
      dot(g, x, y, 1.4 + (i % 3), '#ffffa3');
    }
    g.globalAlpha = 1;
    for (const bear of [false, true]) {
      const z = 0.86,
        side = bear ? -1 : 1;
      const x = 270 - side * 148 * z + (bear ? 280 * (1 - arrival) : 0);
      if (x > center + 270 / zoom + 190) continue;
      const y = 492 - jump - (bear ? walk * 9 * Math.abs(cos(phase)) : 0);
      g.fillStyle = '#050c21a0';
      g.beginPath();
      g.ellipse(x, 686, 110 - jump * 0.4, 19, 0, 0, 2 * PI);
      g.fill();
      const talk = shot.i === (bear ? 1 : 0) ? Math.abs(sin(t * 11)) : 0;
      const img = fox(
        g,
        scale * z * zoom,
        t + (bear ? 0.66 : 0),
        side * (0.75 - 0.5 * burst),
        0.2 + 0.4 * reach,
        { bear, reach, walk: bear ? walk : 0, phase, stride: bear ? walk * sin(phase) : 0, talk },
      );
      sprite.width = img.width;
      sprite.height = img.height;
      sprite.getContext('2d').putImageData(img, 0, 0);
      g.drawImage(sprite, x - 235 * z, y - 255 * z, 470 * z, 510 * z);
    }
    const fly = ease((t - 6.4) / 1.9);
    const x = 270 + fly * 78 * sin(4 * t),
      y = 535 - 246 * fly + sin(5 * t) * 8;
    const power = 1 - ease((t - 0.32) / 0.61) + burst;
    if (power > 0) {
      halo(g, x, y, 100 * power, '#ffbf33cf');
      halo(g, x, y, 39 * power, '#fffb82');
    }
    for (const s of [-1, 1]) {
      g.fillStyle = '#fefde4cc';
      g.beginPath();
      g.ellipse(x + s * 11, y - 9, 5, 12, s * (0.81 + power * 0.52 * sin(t * 39)), 0, PI * 2);
      g.fill();
    }
    dot(g, x, y, 9, power > 0.3 ? '#ffffb4' : '#615580');
    for (let i = 0; i < 33; i++) {
      const a = i * 2.4,
        r = (180 + (i % 7) * 39) * ease((t - 6.4) / 1.48);
      g.globalAlpha = burst * (1 - ease((t - 7) / 0.95));
      const u = 270 + r * cos(a),
        v = 535 + r * sin(a);
      halo(g, u, v, 22, '#ffa837aa');
      dot(g, u, v, 3, '#fff9a5');
    }
    g.restore();
    g.fillStyle = 'rgba(255,236,167,' + 0.63 * Math.exp(-((t - 6.45) ** 2) * 95) + ')';
    g.fillRect(0, 0, 540, 960);
    const line =
      shot.i === 2
        ? ['Ek…', 'Ek… do…', 'Ek… do… TEEN!'][min(2, Math.floor((t - 5.2 + 0.0001) / 0.6))]
        : shot.explain_line;
    g.textAlign = 'center';
    g.font = 'bold 30px sans-serif';
    g.shadowColor = 'black';
    g.shadowBlur = 7 * scale;
    g.fillStyle = burst ? '#ffe692' : '#fff6de';
    g.fillText(line, 270, 794, 455);
    g.shadowBlur = 0;
    g.fillStyle = 'rgba(4,8,25,' + (1 - min(ease(t * 4), ease((10 - t) * 2))) + ')';
    g.fillRect(0, 0, 540, 960);
  };
}

// Shared 48 kHz mono score for the preview and FFmpeg.
export function taaliScore() {
  const hz = 48000,
    pcm = new Float32Array(hz * 10);
  function note(start, freq, length, gain, kind = 'bell') {
    const first = Math.round(start * hz);
    let seed = first + 1,
      last = 0;
    for (let j = 0; j < length * hz && first + j < pcm.length; j++) {
      const t = j / hz,
        p = t / length,
        w = 2 * PI * freq * t;
      seed = (1664525 * seed + 1013904223) >>> 0;
      const noise = seed / 2147483648 - 1;
      const env = min(1, t * 220) * Math.exp(-4 * p) * (1 - p);
      let v;
      if (kind === 'hit') v = (noise - last) * 0.65 + 0.4 * sin(w) * Math.exp(-t * 100);
      else if (kind === 'step') v = sin(w * (1 - 0.36 * p)) + 0.07 * noise;
      else if (kind === 'pad') v = (sin(w) + sin(w * 1.003) * 0.42) * sin(PI * p) ** 2;
      else v = sin(w) + 0.32 * sin(w * 2.002) + 0.16 * sin(3.01 * w) * Math.exp(-t * 8);
      pcm[first + j] += gain * v * (kind === 'pad' ? 1 : env);
      last = noise;
    }
  }
  for (const [start, freq] of [
    [0, 196],
    [1.6, 146.83],
    [3.2, 164.81],
    [4.8, 146.83],
    [6.4, 196],
    [7.9, 261.63],
  ]) {
    note(start, freq, 2.1, 0.052, 'pad');
    note(start, freq * 1.5, 2.1, 0.033, 'pad');
  }
  for (const [i, f] of [
    784, 587.33, 493.88, 392, 0, 329.63, 0, 293.66, 392, 493.88, 587.33, 0, 493.88,
  ].entries())
    if (f) note(0.06 + i * 0.39, f, 1.1, 0.12);
  for (let j = 0; j < 6; j++) note(1.1 + j * 0.46, 118 - j * 3, 0.16, 0.145, 'step');
  for (let j = 0; j < 3; j++) note(5.2 + j * 0.6, [392, 493.88, 587.33][j], 0.58, 0.2);
  for (let j = 0; j < 3; j++) note(6.4 + j * 0.013, 900, 0.155, 0.44 / (1 + j), 'hit');
  for (const [i, f] of [
    523.25, 659.25, 784, 1046.5, 1318.51, 1568, 1318.51, 1046.5, 784, 659.25, 784, 1046.5,
  ].entries()) {
    note(6.45 + i * 0.18, f, 1.54, 0.137);
    note(6.77 + i * 0.18, f, 1.3, 0.036);
  }
  for (let i = 0; i < pcm.length; i++) pcm[i] = Math.tanh(pcm[i] * 1.45) * min(1, (pcm.length - i) / 12000);
  return pcm;
}
