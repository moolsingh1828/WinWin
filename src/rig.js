// All joint positions are in character space, before camera, scale and breathing.
export const expressions = ['Neutral', 'Happy', 'Surprised', 'Worried', 'Angry'];
export const gestures = ['Clap', 'Cheer', 'Shrug', 'Point left', 'Point right'];

export function suggestGesture(line) {
  const text = String(line ?? '')
    .normalize()
    .toLowerCase();
  const words = new Set(text.match(/[\p{L}\p{M}]+/gu));
  const has = (...tokens) => tokens.some((t) => words.has(t));
  if (has('stop', 'angry', 'gussa', 'गुस्सा', 'चुप', 'बस')) return { action: 'Nod', expression: 'Angry' };
  if (has('hello', 'hi', 'hey', 'namaste', 'नमस्ते', 'bye', 'अलविदा'))
    return { action: 'Wave', expression: 'Happy' };
  if (has('bravo', 'shabash', 'वाह', 'शाबाश', 'taali', 'ताली', 'waah'))
    return { action: 'Clap', expression: 'Happy' };
  if (has('yay', 'hooray', 'जीत', 'jeet', 'जीते', 'jeete')) return { action: 'Cheer', expression: 'Happy' };
  if (has('left', 'बाएँ', 'बाएं')) return { action: 'Point left', expression: 'Neutral' };
  if (has('right', 'दाएँ', 'दाएं')) return { action: 'Point right', expression: 'Neutral' };
  if (has('wow', 'अरे', 'arey', 'oh')) return { action: 'Shrug', expression: 'Surprised' };
  if (text.includes('?') || has('kahan', 'कहाँ', 'kyun', 'क्यों', 'why', 'where'))
    return { action: 'Shrug', expression: 'Worried' };
  return null;
}

// Equal-length links. Clamp the end effector before solving for the hinge.
export function solveLimb(root, target, length, bend) {
  const dx = target.x - root.x,
    dy = target.y - root.y;
  const distance = Math.hypot(dx, dy);
  const x = distance ? dx / distance : 0,
    y = distance ? dy / distance : 1;
  const half = Math.min(length, distance / 2);
  const h = bend * Math.sqrt(Math.max(0, length * length - half * half));
  return [
    root,
    { x: root.x + x * half - y * h, y: root.y + y * half + x * h },
    { x: root.x + 2 * x * half, y: root.y + 2 * y * half },
  ];
}

const samples = new Map();
export function skeleton({ motion, reach, stride, walk, phase, bear }) {
  const key = JSON.stringify([motion, reach, bear && reach > 0, stride, walk, walk ? phase : 0]);
  if (samples.has(key)) return samples.get(key);
  const [action, tick] = motion;
  const progress = tick / 52;
  const amount = Math.sin(Math.PI * progress) ** 2;
  const joints = [-1, 1].map((side) => {
    const step = side * stride;
    const up = walk * Math.max(0, side * Math.cos(phase)) * 29;
    const wave = side === (bear ? -1 : 1) ? reach : 0;
    let x = 79 + 69 * wave - side * step * 21,
      y = 176 - 126 * wave;
    const point = action === (side < 0 ? 'Point left' : 'Point right');
    if (point) {
      x += 88 * amount;
      y -= 82 * amount;
    }
    if (action === 'Cheer') {
      x += 65 * amount;
      y -= 168 * amount;
    }
    if (action === 'Shrug') {
      x += 77 * amount;
      y -= 110 * amount;
    }
    if (action === 'Clap') {
      const close = Math.min(1, amount * 2) * (0.68 + 0.32 * Math.cos(8 * Math.PI * progress));
      x -= 56 * close;
      y -= 51 * Math.min(1, amount * 2);
    }
    const arm = solveLimb({ x: side * 61, y: 106 }, { x: side * x, y }, 56, -side);
    const leg = solveLimb({ x: side * 40, y: 150 }, { x: side * 46 + step * 26, y: 217 - up }, 41, -side);
    return { side, arm, leg, wave, point: point ? amount : 0, palm: action === 'Shrug' ? amount : wave };
  });
  if (samples.size >= 256) samples.delete(samples.keys().next().value);
  samples.set(key, joints);
  return joints;
}
