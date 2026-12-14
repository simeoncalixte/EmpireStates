import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';
import { createRng, randRange } from '../core/rng';

/** Textures for the leader, painted in code: skin, hair, fur, leather and wood. */

function make(w: number, h: number, paint: (g: CanvasRenderingContext2D) => void): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  paint(c.getContext('2d')!);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** Fine mottling and pores, multiplied over the skin colour (kept near white). */
export function skinTexture(): CanvasTexture {
  const rng = createRng(7);
  return make(256, 256, (g) => {
    g.fillStyle = 'rgb(246, 240, 236)';
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) {
      const v = randRange(rng, 215, 255);
      g.fillStyle = `rgba(${v}, ${v * 0.95}, ${v * 0.93}, ${randRange(rng, 0.15, 0.4)})`;
      const r = randRange(rng, 0.6, 2.4);
      g.beginPath();
      g.arc(rng() * 256, rng() * 256, r, 0, Math.PI * 2);
      g.fill();
    }
  });
}

/** Strands of hair running along the texture's length. */
export function hairTexture(): CanvasTexture {
  const rng = createRng(19);
  return make(256, 256, (g) => {
    g.fillStyle = 'rgb(200, 200, 200)';
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1400; i++) {
      const x = rng() * 256;
      const v = randRange(rng, 120, 255);
      g.strokeStyle = `rgba(${v}, ${v}, ${v}, ${randRange(rng, 0.3, 0.8)})`;
      g.lineWidth = randRange(rng, 0.6, 1.6);
      g.beginPath();
      g.moveTo(x, 0);
      g.bezierCurveTo(x + randRange(rng, -6, 6), 85, x + randRange(rng, -6, 6), 170, x + randRange(rng, -8, 8), 256);
      g.stroke();
    }
  });
}

/** Animal fur: tufts of short strands in mixed browns. */
export function furTexture(): CanvasTexture {
  const rng = createRng(29);
  return make(256, 256, (g) => {
    g.fillStyle = 'rgb(122, 92, 62)';
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 5200; i++) {
      const x = rng() * 256;
      const y = rng() * 256;
      const shade = randRange(rng, -45, 45);
      g.strokeStyle = `rgba(${122 + shade}, ${92 + shade * 0.8}, ${62 + shade * 0.6}, ${randRange(rng, 0.35, 0.85)})`;
      g.lineWidth = randRange(rng, 0.8, 2);
      const a = Math.PI / 2 + randRange(rng, -0.5, 0.5);
      const len = randRange(rng, 4, 12);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
      g.stroke();
    }
  });
}

/** Worn, creased leather. */
export function leatherTexture(): CanvasTexture {
  const rng = createRng(41);
  return make(256, 256, (g) => {
    g.fillStyle = 'rgb(120, 82, 50)';
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1500; i++) {
      const v = randRange(rng, -30, 25);
      g.fillStyle = `rgba(${120 + v}, ${82 + v}, ${50 + v}, ${randRange(rng, 0.2, 0.5)})`;
      g.fillRect(rng() * 256, rng() * 256, randRange(rng, 2, 14), randRange(rng, 1, 3));
    }
    for (let i = 0; i < 60; i++) {
      g.strokeStyle = `rgba(60, 38, 22, ${randRange(rng, 0.2, 0.5)})`;
      g.lineWidth = randRange(rng, 0.5, 1.5);
      g.beginPath();
      const x = rng() * 256;
      const y = rng() * 256;
      g.moveTo(x, y);
      g.quadraticCurveTo(x + randRange(rng, -30, 30), y + randRange(rng, -10, 10), x + randRange(rng, -50, 50), y + randRange(rng, -20, 20));
      g.stroke();
    }
  });
}

/** Spear shaft wood grain. */
export function woodTexture(): CanvasTexture {
  const rng = createRng(53);
  return make(64, 256, (g) => {
    g.fillStyle = 'rgb(150, 112, 70)';
    g.fillRect(0, 0, 64, 256);
    for (let i = 0; i < 140; i++) {
      const x = rng() * 64;
      const v = randRange(rng, -35, 20);
      g.strokeStyle = `rgba(${150 + v}, ${112 + v}, ${70 + v}, 0.6)`;
      g.lineWidth = randRange(rng, 0.5, 2);
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x + randRange(rng, -3, 3), 256);
      g.stroke();
    }
  });
}
