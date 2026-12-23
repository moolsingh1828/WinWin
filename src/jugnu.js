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
function fox(ctx, size, time, look, glow) {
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
  const orange = 0xff7524,
    cream = 0xffe7be,
    brown = 0x421932,
    ink = 0x160e21;
  const breath = sin(time * 3),
    lift = 4 * breath;
  for (let i = 0; i <= 32; i++) {
    let t = i / 32,
      r = 24 + 21 * sin(t * PI) - 21 * t ** 8;
    ball(
      61 + 113 * sin(1.7 * t) + 14 * sin(3 * time) * t,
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
  for (const side of [-1, 1]) {
    ball(side * 72, 177, 0, 41, 51, 40, orange);
    ball(side * 71, 209, 48, 38, 24, 42, brown);
    ball(side * 49, 158 + lift, 65, 24, 58, 26, orange, side * 0.08);
    ball(side * 45, 214, 79, 29, 23, 29, brown);
  }
  ball(0, 75 + lift, 60, 93, 26, 36, 0x14a599, 0.02);
  ball(-60, 105 + lift, 85, 22, 51, 16, 0x198d90, 0.45);
  ball(-37, 84 + lift, 98, 21, 21, 20, 0xfab344, 0, 90);
  const tilt = 0.11 * sin(time * 1.8) + 0.15 * look;
  const nod = lift + 10 * Math.exp(-((time - 5.33) ** 2) * 22);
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
  for (let i = 0; i < 3; i++) head(-24 + i * 20, -103 + i * 4, 28 + i * 4, 17, 38, 23, orange, -0.65);
  const blink =
    1 - 0.94 * max(...[1.22, 3.4, 5.35, 7.15, 9.4].map((t) => Math.exp(-((time - t) ** 2) * 130)));
  for (const side of [-1, 1]) {
    head(side * 65, 43, 46, 79, 49, 46, cream, -side * 0.29);
    const x = side * 53 + look * 9;
    head(x, -10, 84, 35, 43 * blink, 22, brown);
    if (blink > 0.48) {
      head(x, -8, 91, 32, 39 * blink, 22, 0xfff6d9);
      const pupil = x + 12 * look - side * 4,
        py = -9 + (-2 + glow * 9) * blink;
      head(pupil, py, 109, 24, 31 * blink, 14, 0x9a4a21);
      head(pupil, py - 3 * blink, 117, 20, 25 * blink, 13, ink, 0, 48);
      head(pupil - 7, py - 14 * blink, 131, 7 * blink, 8 * blink, 4, 0xffffff, 0, 160);
      head(pupil + 8, py + 7 * blink, 130, 3 * blink, 3 * blink, 3, 0xffdb8c);
    }
    head(x, -64 + 6 * sin(time * 3 + side), 83, 23, 6, 7, brown, side * (0.16 + glow * 0.15));
    head(side * 89, 35, 91, 19, 8, 4, 0xf59467, -side * 0.2);
  }
  head(look * 16, 58, 98, 18, 11 + glow * 6, 8, brown);
  head(look * 16, 64, 105, 11, 5, 3, 0xff8084);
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
export function positions(scene, layout) {
  return scene.characters.map((id, i) => ({
    id,
    x: (540 * (i + 1)) / (scene.characters.length + 1),
    y: 504,
    size: Math.min(390, 495 / scene.characters.length),
    ...layout[scene.i + '_' + id],
  }));
}
export function draftPainter(canvas, images, layout) {
  const g = canvas.getContext('2d');
  return (scene, frame) => {
    const scale = canvas.width / 540;
    g.setTransform(scale, 0, 0, scale, 0, 0);
    const bg = images.get(scene.background);
    g.fillStyle = '#121d32';
    g.fillRect(0, 0, 540, 960);
    if (bg) {
      const ratio =
        Math.max(540 / bg.width, 960 / bg.height) *
        (1 + (0.06 * (frame - scene.start)) / scene.durationFrames);
      g.drawImage(
        bg,
        270 - (bg.width * ratio) / 2,
        480 - (bg.height * ratio) / 2,
        bg.width * ratio,
        bg.height * ratio,
      );
    }
    for (const { id, x, y, size } of positions(scene, layout)) {
      const img = images.get(id);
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
