import * as THREE from 'three';
import type {
  FloorMaterialId,
  FurnitureMaterialId,
  RoomType,
  WallMaterialId,
} from '../types/floorplan.ts';

export interface MaterialMeta<T extends string> {
  id: T;
  label: string;
  swatchHex: string;
  roughness: number;
}

export const FLOOR_MATERIALS: Array<MaterialMeta<FloorMaterialId>> = [
  { id: 'default', label: 'Auto by Room', swatchHex: '#F1F5F9', roughness: 0.85 },
  { id: 'oak-wood', label: 'Warm Oak Wood', swatchHex: '#D4A373', roughness: 0.58 },
  { id: 'walnut-wood', label: 'Walnut Plank', swatchHex: '#7F5539', roughness: 0.52 },
  { id: 'marble-white', label: 'Carrara Marble', swatchHex: '#F8FAFC', roughness: 0.25 },
  { id: 'ceramic-tile', label: 'Porcelain Tile', swatchHex: '#E2E8F0', roughness: 0.35 },
  { id: 'terrazzo', label: 'Terrazzo Stone', swatchHex: '#EAE4DD', roughness: 0.45 },
  { id: 'concrete', label: 'Smooth Concrete', swatchHex: '#CBD5E1', roughness: 0.82 },
];

export const WALL_MATERIALS: Array<MaterialMeta<WallMaterialId>> = [
  { id: 'default', label: 'Default Wall', swatchHex: '#F8FAFC', roughness: 0.72 },
  { id: 'plaster-white', label: 'Crisp White', swatchHex: '#FFFFFF', roughness: 0.78 },
  { id: 'warm-cream', label: 'Warm Plaster', swatchHex: '#F7F1E3', roughness: 0.8 },
  { id: 'sage-mist', label: 'Sage Mist', swatchHex: '#D6E2D9', roughness: 0.78 },
  { id: 'slate-accent', label: 'Charcoal Accent', swatchHex: '#334155', roughness: 0.72 },
  { id: 'exposed-brick', label: 'Exposed Brick', swatchHex: '#9A4A3A', roughness: 0.9 },
];

export const FURNITURE_MATERIALS: Array<MaterialMeta<FurnitureMaterialId>> = [
  { id: 'default', label: 'Auto Finish', swatchHex: '#C28B58', roughness: 0.65 },
  { id: 'oak', label: 'Warm Oak', swatchHex: '#C8925A', roughness: 0.62 },
  { id: 'walnut', label: 'Dark Walnut', swatchHex: '#5C3A24', roughness: 0.55 },
  { id: 'cream-linen', label: 'Cream Linen', swatchHex: '#E7DFD3', roughness: 0.86 },
  { id: 'charcoal', label: 'Slate Fabric', swatchHex: '#475569', roughness: 0.85 },
  { id: 'navy-velvet', label: 'Navy Velvet', swatchHex: '#1E3A5F', roughness: 0.8 },
  { id: 'sage', label: 'Sage Green', swatchHex: '#5F7A6A', roughness: 0.82 },
  { id: 'marble', label: 'White Marble', swatchHex: '#F1F5F9', roughness: 0.25 },
  { id: 'matte-black', label: 'Matte Black', swatchHex: '#1E293B', roughness: 0.7 },
];

export function resolveFloorMaterialForRoom(
  roomType: RoomType,
  explicit?: FloorMaterialId
): FloorMaterialId {
  if (explicit && explicit !== 'default') return explicit;
  switch (roomType) {
    case 'bedroom':
    case 'study':
      return 'oak-wood';
    case 'living':
    case 'dining':
      return 'marble-white';
    case 'kitchen':
    case 'bathroom':
    case 'balcony':
      return 'ceramic-tile';
    case 'garage':
      return 'concrete';
    default:
      return 'terrazzo';
  }
}

const textureCache = new Map<string, THREE.CanvasTexture>();

function makePlankTexture(base: string, grain: string, seam: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);

  const plankH = 32;
  for (let row = 0; row < 8; row++) {
    const y = row * plankH;
    // Slight tone variation per plank
    ctx.fillStyle = row % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.04)';
    ctx.fillRect(0, y, 256, plankH);

    // Subtle horizontal wood grain streaks
    ctx.strokeStyle = grain;
    ctx.lineWidth = 1;
    for (let g = 0; g < 6; g++) {
      const gy = y + 4 + g * 4.5;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(85, gy + (g % 2 ? 1.5 : -1.5), 170, gy - 1, 256, gy);
      ctx.stroke();
    }

    // Plank seam + staggered vertical joint
    ctx.strokeStyle = seam;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    const vx = ((row * 96 + 48) % 256);
    ctx.moveTo(vx, y);
    ctx.lineTo(vx, y + plankH);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1.2, 1.2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeTileTexture(base: string, grout: string, gridCount: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);

  const step = 256 / gridCount;
  ctx.strokeStyle = grout;
  ctx.lineWidth = 2;
  for (let i = 0; i <= gridCount; i++) {
    const p = i * step;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, 256);
    ctx.moveTo(0, p);
    ctx.lineTo(256, p);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1.5, 1.5);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeMarbleTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(0, i * 44);
    ctx.bezierCurveTo(70, i * 44 + 18, 180, i * 44 - 16, 256, i * 44 + 8);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(203, 213, 225, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(0, 0, 128, 128);
  ctx.strokeRect(128, 128, 128, 128);
  ctx.strokeRect(128, 0, 128, 128);
  ctx.strokeRect(0, 128, 128, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1.1, 1.1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeTerrazzoTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#F1EDE6';
  ctx.fillRect(0, 0, 256, 256);

  const chips = ['#94A3B8', '#CBD5E1', '#B45309', '#64748B', '#D6D3D1'];
  for (let i = 0; i < 140; i++) {
    const x = (i * 53) % 250;
    const y = (i * 97) % 250;
    ctx.fillStyle = chips[i % chips.length];
    ctx.beginPath();
    ctx.arc(x, y, (i % 3) + 1.2, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1.5, 1.5);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBrickTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#CBD5E1';
  ctx.fillRect(0, 0, 256, 256);

  const rows = 8;
  const cols = 4;
  const bh = 256 / rows;
  const bw = 256 / cols;
  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : bw / 2;
    for (let c = -1; c <= cols; c++) {
      ctx.fillStyle = (r + c) % 3 === 0 ? '#9A4A3A' : '#B45341';
      ctx.fillRect(c * bw + offset + 2, r * bh + 2, bw - 4, bh - 4);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function getFloorThreeMaterial(
  materialId: FloorMaterialId
): THREE.MeshStandardMaterial {
  const key = `floor-${materialId}`;
  let tex = textureCache.get(key);
  const meta =
    FLOOR_MATERIALS.find((m) => m.id === materialId) ?? FLOOR_MATERIALS[0];

  if (!tex) {
    if (materialId === 'oak-wood') {
      tex = makePlankTexture('#D7A979', 'rgba(130, 82, 38, 0.25)', 'rgba(92, 54, 24, 0.45)');
    } else if (materialId === 'walnut-wood') {
      tex = makePlankTexture('#7C5238', 'rgba(54, 30, 18, 0.35)', 'rgba(35, 18, 10, 0.55)');
    } else if (materialId === 'marble-white') {
      tex = makeMarbleTexture();
    } else if (materialId === 'ceramic-tile') {
      tex = makeTileTexture('#E9EEF4', '#CBD5E1', 4);
    } else if (materialId === 'terrazzo') {
      tex = makeTerrazzoTexture();
    } else if (materialId === 'concrete') {
      tex = makeTileTexture('#CBD5E1', 'rgba(148,163,184,0.35)', 2);
    }
    if (tex) textureCache.set(key, tex);
  }

  return new THREE.MeshStandardMaterial({
    color: tex ? 0xffffff : new THREE.Color(meta.swatchHex),
    map: tex ?? null,
    roughness: meta.roughness,
    metalness: 0.04,
  });
}

export function getWallThreeMaterial(
  role: 'boundary' | 'interior',
  explicit?: WallMaterialId
): THREE.MeshStandardMaterial {
  const id: WallMaterialId =
    explicit && explicit !== 'default'
      ? explicit
      : role === 'boundary'
        ? 'slate-accent'
        : 'plaster-white';

  const meta = WALL_MATERIALS.find((m) => m.id === id) ?? WALL_MATERIALS[1];

  if (id === 'exposed-brick') {
    const key = 'wall-exposed-brick';
    let tex = textureCache.get(key);
    if (!tex) {
      tex = makeBrickTexture();
      textureCache.set(key, tex);
    }
    return new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.9,
      metalness: 0.02,
    });
  }

  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(meta.swatchHex),
    roughness: meta.roughness,
    metalness: 0.03,
  });
}
