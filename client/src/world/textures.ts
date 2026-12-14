import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';
import { createRng, randRange, type Rng } from '../core/rng';

/**
 * Textures painted in code at startup: leaf clusters (with transparent gaps for
 * alpha-cut foliage cards), pine needle sprays, palm fronds and tree bark.
 * No image files to download, and every texture is the same on every machine.
 */

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function texture(c: HTMLCanvasElement, repeat = false): CanvasTexture {
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) {
    t.wrapS = RepeatWrapping;
    t.wrapT = RepeatWrapping;
  }
  return t;
}

const hsl = (h: number, s: number, l: number, a = 1) => `hsla(${h.toFixed(0)}, ${s.toFixed(0)}%, ${l.toFixed(0)}%, ${a})`;

/** One leaf: pointed oval with a midrib, base at (0,0), tip along +y. */
function leaf(g: CanvasRenderingContext2D, x: number, y: number, len: number, width: number, angle: number, fill: string, rib: string): void {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.beginPath();
  g.moveTo(0, 0);
  g.bezierCurveTo(width, len * 0.25, width * 0.9, len * 0.75, 0, len);
  g.bezierCurveTo(-width * 0.9, len * 0.75, -width, len * 0.25, 0, 0);
  g.fillStyle = fill;
  g.fill();
  g.strokeStyle = rib;
  g.lineWidth = Math.max(0.6, width * 0.08);
  g.beginPath();
  g.moveTo(0, len * 0.05);
  g.lineTo(0, len * 0.9);
  g.stroke();
  g.restore();
}

/** Twigs fanning out from the bottom centre, ending in leaves. */
function leafCluster(rng: Rng, size: number, opts: { leaves: number; len: [number, number]; width: number; hue: [number, number]; light: [number, number] }): HTMLCanvasElement {
  const [c, g] = canvas(size, size);
  const cx = size / 2;
  // Twigs.
  g.strokeStyle = 'rgba(70, 50, 30, 0.9)';
  g.lineCap = 'round';
  const tips: [number, number][] = [];
  for (let i = 0; i < 9; i++) {
    const a = -Math.PI / 2 + randRange(rng, -1.1, 1.1);
    const len = randRange(rng, size * 0.25, size * 0.44);
    const x1 = cx + Math.cos(a) * len;
    const y1 = size * 0.92 + Math.sin(a) * len;
    g.lineWidth = randRange(rng, 1.5, 3);
    g.beginPath();
    g.moveTo(cx, size * 0.92);
    g.quadraticCurveTo(cx + Math.cos(a) * len * 0.5 + randRange(rng, -12, 12), size * 0.92 + Math.sin(a) * len * 0.5, x1, y1);
    g.stroke();
    tips.push([x1, y1]);
  }
  // Leaves, denser toward the middle of the cluster, darker underneath.
  for (let i = 0; i < opts.leaves; i++) {
    const r = Math.sqrt(rng()) * size * 0.42;
    const a = rng() * Math.PI * 2;
    const x = cx + Math.cos(a) * r;
    const y = size * 0.5 + Math.sin(a) * r * 0.9;
    const depth = y / size;
    const light = randRange(rng, opts.light[0], opts.light[1]) - depth * 8;
    const hue = randRange(rng, opts.hue[0], opts.hue[1]);
    leaf(
      g,
      x,
      y,
      randRange(rng, opts.len[0], opts.len[1]),
      opts.width * randRange(rng, 0.8, 1.2),
      rng() * Math.PI * 2,
      hsl(hue, randRange(rng, 38, 58), light),
      hsl(hue, 35, light + 12, 0.7),
    );
  }
  return c;
}

/** Oak-like leaf cluster. */
export function broadleafTexture(): CanvasTexture {
  return texture(leafCluster(createRng(11), 512, { leaves: 230, len: [26, 40], width: 13, hue: [88, 118], light: [22, 38] }));
}

/** Small, light birch leaves on hanging twigs. */
export function birchLeafTexture(): CanvasTexture {
  return texture(leafCluster(createRng(23), 512, { leaves: 190, len: [16, 24], width: 10, hue: [78, 100], light: [36, 52] }));
}

/** A pine branch spray: twig along the card's length, needles to both sides. */
export function needleTexture(): CanvasTexture {
  const rng = createRng(37);
  const [c, g] = canvas(512, 256);
  g.lineCap = 'round';
  const branch = (x0: number, y0: number, x1: number, y1: number, needleLen: number, density: number) => {
    g.strokeStyle = 'rgba(80, 58, 36, 0.95)';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
    const steps = Math.floor(Math.hypot(x1 - x0, y1 - y0) / density);
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      const x = x0 + (x1 - x0) * t;
      const y = y0 + (y1 - y0) * t;
      const dir = Math.atan2(y1 - y0, x1 - x0);
      const len = needleLen * (0.55 + 0.45 * Math.sin(t * Math.PI)) * randRange(rng, 0.8, 1.15);
      for (const side of [-1, 1]) {
        const a = dir + side * randRange(rng, 0.7, 1.15);
        g.strokeStyle = hsl(randRange(rng, 105, 135), randRange(rng, 35, 50), randRange(rng, 16, 30));
        g.lineWidth = randRange(rng, 1.4, 2.4);
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
        g.stroke();
      }
    }
  };
  branch(4, 128, 500, 128, 46, 5);
  for (let i = 0; i < 6; i++) {
    const x = 60 + i * 72;
    const up = i % 2 ? -1 : 1;
    branch(x, 128, x + 90, 128 + up * randRange(rng, 55, 85), 30, 5);
  }
  return texture(c);
}

/** A palm frond: central stem along the card's length with leaflets to both sides. */
export function palmFrondTexture(): CanvasTexture {
  const rng = createRng(53);
  const [c, g] = canvas(256, 1024);
  g.lineCap = 'round';
  g.strokeStyle = 'rgb(120, 108, 60)';
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(128, 1020);
  g.lineTo(128, 6);
  g.stroke();
  for (let y = 1000; y > 20; y -= 9) {
    const t = 1 - y / 1024; // 0 at the base, 1 at the tip
    const len = 120 * Math.sin(Math.min(1, (t + 0.08) * 1.15) * Math.PI) * randRange(rng, 0.85, 1.05);
    for (const side of [-1, 1]) {
      const light = randRange(rng, 24, 36);
      g.strokeStyle = hsl(randRange(rng, 85, 110), 48, light);
      g.lineWidth = randRange(rng, 4, 7) * (1 - t * 0.5);
      g.beginPath();
      g.moveTo(128, y);
      g.quadraticCurveTo(128 + side * len * 0.5, y - len * 0.25, 128 + side * len, y - len * 0.55);
      g.stroke();
    }
  }
  return texture(c);
}

/** Rough, vertically furrowed bark (tiles). */
export function barkTexture(base: [number, number, number], seed: number): CanvasTexture {
  const rng = createRng(seed);
  const [c, g] = canvas(256, 256);
  g.fillStyle = `rgb(${base.join(',')})`;
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    const x = rng() * 256;
    const y = rng() * 256;
    const len = randRange(rng, 20, 90);
    const shade = randRange(rng, -40, 30);
    g.strokeStyle = `rgba(${base.map((v) => Math.max(0, Math.min(255, v + shade))).join(',')}, ${randRange(rng, 0.3, 0.8)})`;
    g.lineWidth = randRange(rng, 1, 4);
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + randRange(rng, -4, 4), y + len);
    g.stroke();
    // Wrap vertically so the texture tiles up the trunk.
    if (y + len > 256) {
      g.beginPath();
      g.moveTo(x, y - 256);
      g.lineTo(x, y - 256 + len);
      g.stroke();
    }
  }
  return texture(c, true);
}

/** White birch bark with dark horizontal marks. */
export function birchBarkTexture(): CanvasTexture {
  const rng = createRng(71);
  const [c, g] = canvas(256, 256);
  g.fillStyle = 'rgb(232, 228, 216)';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 400; i++) {
    g.fillStyle = `rgba(200, 192, 176, ${randRange(rng, 0.2, 0.5)})`;
    g.fillRect(rng() * 256, rng() * 256, randRange(rng, 10, 40), randRange(rng, 1, 3));
  }
  for (let i = 0; i < 70; i++) {
    g.fillStyle = `rgba(30, 28, 26, ${randRange(rng, 0.6, 0.95)})`;
    const w = randRange(rng, 8, 46);
    g.fillRect(rng() * 256, rng() * 256, w, randRange(rng, 2, 6));
  }
  return texture(c, true);
}

/** Palm trunk: stacked ring scars. */
export function palmBarkTexture(): CanvasTexture {
  const rng = createRng(83);
  const [c, g] = canvas(128, 256);
  for (let y = 0; y < 256; y += 16) {
    const grad = g.createLinearGradient(0, y, 0, y + 16);
    grad.addColorStop(0, 'rgb(150, 122, 88)');
    grad.addColorStop(0.75, 'rgb(120, 96, 66)');
    grad.addColorStop(1, 'rgb(78, 60, 40)');
    g.fillStyle = grad;
    g.fillRect(0, y, 128, 16);
  }
  for (let i = 0; i < 300; i++) {
    g.fillStyle = `rgba(60, 44, 28, ${randRange(rng, 0.15, 0.4)})`;
    g.fillRect(rng() * 128, rng() * 256, 1.5, randRange(rng, 3, 10));
  }
  return texture(c, true);
}
