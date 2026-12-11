import * as THREE from 'three';

const textureCache = new Map<string, THREE.CanvasTexture>();

function createCanvas(size = 256): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(
  key: string,
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  isColor = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  textureCache.set(key, tex);
  return tex;
}

// Deterministic pseudo-random helper so procedural textures never flicker
function makeRng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

export function getGrassTexture(repeat = 24): THREE.CanvasTexture {
  const key = `grass_${repeat}`;
  const cached = textureCache.get(key);
  if (cached) return cached;

  const [canvas, ctx] = createCanvas(256);
  const rnd = makeRng(101);
  ctx.fillStyle = '#4ade80';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle checkerboard turf blocks (Roblox adventure vibe)
  const cell = 32;
  for (let y = 0; y < 256; y += cell) {
    for (let x = 0; x < 256; x += cell) {
      const shade = ((x / cell + y / cell) % 2 === 0 ? 0.04 : -0.04) + (rnd() - 0.5) * 0.05;
      ctx.fillStyle = shade > 0 ? `rgba(255,255,255,${shade})` : `rgba(0,60,20,${-shade})`;
      ctx.fillRect(x, y, cell, cell);
    }
  }

  // Stylized grass tufts & tiny clover dots
  for (let i = 0; i < 420; i++) {
    const x = rnd() * 256;
    const y = rnd() * 256;
    ctx.fillStyle = rnd() > 0.4 ? '#22c55e' : '#86efac';
    ctx.fillRect(x, y, 3, 6);
  }
  for (let i = 0; i < 18; i++) {
    ctx.fillStyle = rnd() > 0.5 ? '#fef08a' : '#ffffff';
    ctx.beginPath();
    ctx.arc(rnd() * 256, rnd() * 256, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  return finalizeTexture(key, canvas, repeat, repeat, true);
}

export function getForestTexture(repeat = 8): THREE.CanvasTexture {
  const key = `forest_${repeat}`;
  const cached = textureCache.get(key);
  if (cached) return cached;

  const [canvas, ctx] = createCanvas(256);
  const rnd = makeRng(202);
  ctx.fillStyle = '#15803d';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 350; i++) {
    const x = rnd() * 256;
    const y = rnd() * 256;
    ctx.fillStyle = rnd() > 0.5 ? '#166534' : '#22c55e';
    ctx.fillRect(x, y, 6, 6);
  }
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = 'rgba(120, 53, 15, 0.25)';
    ctx.fillRect(rnd() * 256, rnd() * 256, 8, 4);
  }

  return finalizeTexture(key, canvas, repeat, repeat, true);
}

export function getCobbleTexture(repeat = 6): THREE.CanvasTexture {
  const key = `cobble_${repeat}`;
  const cached = textureCache.get(key);
  if (cached) return cached;

  const [canvas, ctx] = createCanvas(256);
  const rnd = makeRng(303);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(0, 0, 256, 256);

  const step = 32;
  for (let row = 0; row < 8; row++) {
    const offset = row % 2 === 0 ? 0 : step / 2;
    for (let col = -1; col < 9; col++) {
      const x = col * step + offset;
      const y = row * step;
      const tone = 212 + Math.floor((rnd() - 0.5) * 28);
      ctx.fillStyle = `rgb(${tone}, ${tone + 4}, ${tone + 10})`;
      ctx.fillRect(x + 2, y + 2, step - 4, step - 4);
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.fillRect(x + 2, y + 2, step - 4, 3);
    }
  }

  return finalizeTexture(key, canvas, repeat, repeat, true);
}

export function getSandTexture(repeat = 8): THREE.CanvasTexture {
  const key = `sand_${repeat}`;
  const cached = textureCache.get(key);
  if (cached) return cached;

  const [canvas, ctx] = createCanvas(256);
  const rnd = makeRng(404);
  ctx.fillStyle = '#fde047';
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 16) {
    ctx.fillStyle = y % 32 === 0 ? 'rgba(245, 158, 11, 0.14)' : 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(0, y, 256, 8);
  }
  for (let i = 0; i < 240; i++) {
    ctx.fillStyle = rnd() > 0.5 ? '#facc15' : '#fef08a';
    ctx.fillRect(rnd() * 256, rnd() * 256, 4, 3);
  }

  return finalizeTexture(key, canvas, repeat, repeat, true);
}

export function getSnowTexture(repeat = 8): THREE.CanvasTexture {
  const key = `snow_${repeat}`;
  const cached = textureCache.get(key);
  if (cached) return cached;

  const [canvas, ctx] = createCanvas(256);
  const rnd = makeRng(505);
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 220; i++) {
    ctx.fillStyle = rnd() > 0.5 ? '#ffffff' : '#dbeafe';
    ctx.fillRect(rnd() * 256, rnd() * 256, 6, 6);
  }

  return finalizeTexture(key, canvas, repeat, repeat, true);
}

export function getStoneWallTexture(repeatX = 4, repeatY = 1): THREE.CanvasTexture {
  const key = `stone_${repeatX}_${repeatY}`;
  const cached = textureCache.get(key);
  if (cached) return cached;

  const [canvas, ctx] = createCanvas(256);
  const rnd = makeRng(606);
  ctx.fillStyle = '#334155';
  ctx.fillRect(0, 0, 256, 256);

  const brickW = 64;
  const brickH = 32;
  for (let r = 0; r < 8; r++) {
    const off = r % 2 === 0 ? 0 : brickW / 2;
    for (let c = -1; c < 5; c++) {
      const x = c * brickW + off;
      const y = r * brickH;
      const v = 90 + Math.floor(rnd() * 35);
      ctx.fillStyle = `rgb(${v}, ${v + 8}, ${v + 20})`;
      ctx.fillRect(x + 2, y + 2, brickW - 4, brickH - 4);
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(x + 2, y + 2, brickW - 4, 3);
    }
  }

  return finalizeTexture(key, canvas, repeatX, repeatY, true);
}

export function getWoodTexture(repeatX = 2, repeatY = 2): THREE.CanvasTexture {
  const key = `wood_${repeatX}_${repeatY}`;
  const cached = textureCache.get(key);
  if (cached) return cached;

  const [canvas, ctx] = createCanvas(256);
  const rnd = makeRng(707);
  ctx.fillStyle = '#78350f';
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 32) {
    ctx.fillStyle = rnd() > 0.5 ? '#92400e' : '#78350f';
    ctx.fillRect(0, y + 1, 256, 30);
    ctx.fillStyle = '#451a03';
    ctx.fillRect(0, y, 256, 2);
    for (let g = 0; g < 8; g++) {
      ctx.fillStyle = 'rgba(69, 26, 3, 0.25)';
      ctx.fillRect(rnd() * 200, y + 6 + g * 3, 40 + rnd() * 30, 1.5);
    }
  }

  return finalizeTexture(key, canvas, repeatX, repeatY, true);
}

export function getRoofTexture(color = '#dc2626', repeat = 3): THREE.CanvasTexture {
  const key = `roof_${color}_${repeat}`;
  const cached = textureCache.get(key);
  if (cached) return cached;

  const [canvas, ctx] = createCanvas(256);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 24) {
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.fillRect(0, y, 256, 3);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(0, y + 3, 256, 2);
  }
  for (let x = 0; x < 256; x += 32) {
    ctx.fillStyle = 'rgba(0,0,0,0.1)';
    ctx.fillRect(x, 0, 2, 256);
  }

  return finalizeTexture(key, canvas, repeat, repeat, true);
}

export function getContactShadowTexture(): THREE.CanvasTexture {
  const key = 'contact_shadow';
  const cached = textureCache.get(key);
  if (cached) return cached;

  const [canvas, ctx] = createCanvas(128);
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(15, 23, 42, 0.55)');
  grad.addColorStop(0.6, 'rgba(15, 23, 42, 0.22)');
  grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  textureCache.set(key, tex);
  return tex;
}
