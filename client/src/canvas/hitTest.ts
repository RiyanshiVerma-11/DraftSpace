import type {
  FloorPlanProject,
  FurnitureItem,
  Opening,
  Point2D,
  RoomZone,
  WallSegment,
} from '../types/floorplan.ts';
import {
  add,
  closestPointOnSegment,
  dist,
  getWallOffsets,
  lerp,
  normalize,
  perpCW,
  pointInPolygon,
  scale,
  sub,
} from '../core/geometry.ts';
import { hitTestStairItem, isStairItem } from '../core/stairs.ts';
import {
  hitTestKitchenCabinetItem,
  isKitchenCabinetItem,
} from '../core/kitchenCabinets.ts';

export type HitTarget =
  | { kind: 'wall-endpoint'; wallId: string; end: 'start' | 'end' }
  | { kind: 'opening'; openingId: string }
  | { kind: 'mep-item'; mepId: string }
  | { kind: 'mep-run'; runId: string }
  | { kind: 'pillar'; pillarId: string }
  | { kind: 'furniture'; furnitureId: string }
  | { kind: 'wall'; wallId: string }
  | { kind: 'room'; roomId: string }
  | null;

export function hitTestProject(
  worldPt: Point2D,
  project: FloorPlanProject,
  zoomPxPerMm: number,
  selectedWallId: string | null,
  options?: { mepEnabled?: boolean }
): HitTarget {
  const handleTolMm = Math.max(120, 12 / Math.max(zoomPxPerMm, 0.004));

  // 1. Endpoint handles on selected wall first
  if (selectedWallId) {
    const selWall = project.walls.find((w) => w.id === selectedWallId);
    if (selWall && !selWall.locked) {
      if (dist(worldPt, selWall.start) <= handleTolMm) {
        return { kind: 'wall-endpoint', wallId: selWall.id, end: 'start' };
      }
      if (dist(worldPt, selWall.end) <= handleTolMm) {
        return { kind: 'wall-endpoint', wallId: selWall.id, end: 'end' };
      }
    }
  }

  // 2. Openings along walls (check visual wall box + hinged door leaf)
  for (const op of project.openings) {
    const host = project.walls.find((w) => w.id === op.wallId);
    if (!host) continue;
    if (hitTestOpeningItem(worldPt, op, host, handleTolMm)) {
      return { kind: 'opening', openingId: op.id };
    }
  }

  // 2a. MEP Items & Runs when MEP layer is visible or active
  if (options?.mepEnabled) {
    const mepItems = project.mepItems ?? [];
    const mepTol = Math.max(220, handleTolMm);
    for (let i = mepItems.length - 1; i >= 0; i--) {
      if (dist(worldPt, { x: mepItems[i].x, y: mepItems[i].y }) <= mepTol) {
        return { kind: 'mep-item', mepId: mepItems[i].id };
      }
    }
    const mepRuns = project.mepRuns ?? [];
    const runTol = Math.max(150, handleTolMm * 0.85);
    for (let i = mepRuns.length - 1; i >= 0; i--) {
      const cp = closestPointOnSegment(worldPt, mepRuns[i].start, mepRuns[i].end);
      if (cp.distance <= runTol) {
        return { kind: 'mep-run', runId: mepRuns[i].id };
      }
    }
  }

  // 2b. Structural Pillars
  const pillars = project.pillars ?? [];
  for (let i = pillars.length - 1; i >= 0; i--) {
    const p = pillars[i];
    if (
      Math.abs(worldPt.x - p.x) <= p.widthMm / 2 + 50 &&
      Math.abs(worldPt.y - p.y) <= p.depthMm / 2 + 50
    ) {
      return { kind: 'pillar', pillarId: p.id };
    }
  }

  // 3. Furniture (check top-most first)
  for (let i = project.furniture.length - 1; i >= 0; i--) {
    const item = project.furniture[i];
    if (hitTestFurnitureItem(worldPt, item)) {
      return { kind: 'furniture', furnitureId: item.id };
    }
  }

  // 4. Wall bodies
  let bestWall: { id: string; d: number } | null = null;
  for (const w of project.walls) {
    const cp = closestPointOnSegment(worldPt, w.start, w.end);
    const tol = Math.max(w.thicknessMm * 0.75, handleTolMm * 0.7);
    if (cp.distance <= tol && (!bestWall || cp.distance < bestWall.d)) {
      bestWall = { id: w.id, d: cp.distance };
    }
  }
  if (bestWall) {
    return { kind: 'wall', wallId: bestWall.id };
  }

  // 5. Room polygons
  for (const room of project.rooms) {
    if (pointInPolygon(worldPt, room.polygon)) {
      return { kind: 'room', roomId: room.id };
    }
  }

  return null;
}

function getOpeningVisualCenter(op: Opening, host: WallSegment): Point2D {
  const dir = normalize(sub(host.end, host.start));
  const n = perpCW(dir);
  const { leftOffset, rightOffset } = getWallOffsets(
    host.thicknessMm,
    host.alignment
  );
  const centerOffset = (leftOffset + rightOffset) / 2;
  return add(lerp(host.start, host.end, op.offsetRatio), scale(n, centerOffset));
}

function hitTestOpeningItem(
  pt: Point2D,
  op: Opening,
  host: WallSegment,
  handleTolMm: number
): boolean {
  if (dist(host.start, host.end) < 40) return false;
  const dir = normalize(sub(host.end, host.start));
  const visualCenter = getOpeningVisualCenter(op, host);
  const delta = sub(pt, visualCenter);
  const along = delta.x * dir.x + delta.y * dir.y;
  const perp = -delta.x * dir.y + delta.y * dir.x;

  const perpTol = Math.max(host.thicknessMm * 0.75, handleTolMm * 0.85);
  if (Math.abs(along) <= op.widthMm / 2 + 50 && Math.abs(perp) <= perpTol) {
    return true;
  }

  // Also allow clicking directly along a swung hinged door leaf
  if (
    !op.type.startsWith('window') &&
    op.type !== 'archway' &&
    op.type !== 'door-sliding'
  ) {
    const leafTol = Math.max(90, handleTolMm * 0.75);
    if (op.type === 'door-double') {
      const half = op.widthMm / 2;
      const dirY = op.swingDirection === 'right' ? 1 : -1;
      const dLeft = closestPointOnSegment(
        { x: along, y: perp },
        { x: -half, y: 0 },
        { x: -half, y: dirY * half }
      ).distance;
      const dRight = closestPointOnSegment(
        { x: along, y: perp },
        { x: half, y: 0 },
        { x: half, y: dirY * half }
      ).distance;
      if (Math.min(dLeft, dRight) <= leafTol) return true;
    } else {
      const hingeX = op.hingeSide === 'start' ? -op.widthMm / 2 : op.widthMm / 2;
      const dirY = op.swingDirection === 'right' ? 1 : -1;
      const dLeaf = closestPointOnSegment(
        { x: along, y: perp },
        { x: hingeX, y: 0 },
        { x: hingeX, y: dirY * op.widthMm }
      ).distance;
      if (dLeaf <= leafTol) return true;
    }
  }

  return false;
}

function hitTestFurnitureItem(pt: Point2D, item: FurnitureItem): boolean {
  if (isStairItem(item)) {
    return hitTestStairItem(pt, item);
  }
  if (isKitchenCabinetItem(item)) {
    return hitTestKitchenCabinetItem(pt, item);
  }
  const rad = (-item.rotationDeg * Math.PI) / 180;
  const dx = pt.x - item.x;
  const dy = pt.y - item.y;
  const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
  const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
  return (
    Math.abs(lx) <= item.widthMm / 2 + 40 &&
    Math.abs(ly) <= item.depthMm / 2 + 40
  );
}

export function findClosestWallForOpening(
  worldPt: Point2D,
  walls: WallSegment[],
  zoomPxPerMm: number
): WallSegment | null {
  const tolMm = Math.max(220, 20 / Math.max(zoomPxPerMm, 0.004));
  let best: { wall: WallSegment; d: number } | null = null;
  for (const w of walls) {
    if (w.role === 'divider') continue;
    const cp = closestPointOnSegment(worldPt, w.start, w.end);
    const maxDist = Math.max(w.thicknessMm, tolMm);
    if (cp.distance <= maxDist && (!best || cp.distance < best.d)) {
      best = { wall: w, d: cp.distance };
    }
  }
  return best?.wall ?? null;
}

export interface OpeningDragWallMatch {
  wall: WallSegment | null;
  tooShortWall: WallSegment | null;
  offsetRatio: number;
  snappedToMidpoint: boolean;
}

export function findWallForOpeningDrag(
  worldPt: Point2D,
  walls: WallSegment[],
  openingWidthMm: number,
  zoomPxPerMm: number,
  snapToMidpoint = false
): OpeningDragWallMatch {
  const tolMm = Math.max(420, 32 / Math.max(zoomPxPerMm, 0.004));
  let bestValid: { wall: WallSegment; d: number; t: number; len: number } | null =
    null;
  let bestShort: { wall: WallSegment; d: number } | null = null;

  for (const w of walls) {
    if (w.role === 'divider') continue;
    const len = dist(w.start, w.end);
    if (len < 40) continue;

    const dir = normalize(sub(w.end, w.start));
    const n = perpCW(dir);
    const { leftOffset, rightOffset } = getWallOffsets(
      w.thicknessMm,
      w.alignment
    );
    const centerOffset = (leftOffset + rightOffset) / 2;
    const visStart = add(w.start, scale(n, centerOffset));
    const visEnd = add(w.end, scale(n, centerOffset));

    const cp = closestPointOnSegment(worldPt, visStart, visEnd);
    const maxDist = Math.max(w.thicknessMm * 1.15, tolMm);
    if (cp.distance > maxDist) continue;

    if (len >= openingWidthMm + 80) {
      if (!bestValid || cp.distance < bestValid.d) {
        bestValid = { wall: w, d: cp.distance, t: cp.t, len };
      }
    } else if (!bestShort || cp.distance < bestShort.d) {
      bestShort = { wall: w, d: cp.distance };
    }
  }

  if (bestValid) {
    const halfRatio = (openingWidthMm / 2 + 40) / bestValid.len;
    let rawT = bestValid.t;
    let snappedToMidpoint = false;
    const midSnapMm = Math.max(90, 10 / Math.max(zoomPxPerMm, 0.004));
    if (snapToMidpoint && Math.abs(rawT - 0.5) * bestValid.len <= midSnapMm) {
      rawT = 0.5;
      snappedToMidpoint = true;
    }
    const offsetRatio = Math.max(halfRatio, Math.min(1 - halfRatio, rawT));
    return {
      wall: bestValid.wall,
      tooShortWall: null,
      offsetRatio,
      snappedToMidpoint,
    };
  }

  return {
    wall: null,
    tooShortWall: bestShort?.wall ?? null,
    offsetRatio: 0.5,
    snappedToMidpoint: false,
  };
}

export function getOpeningWorldCenter(
  op: Opening,
  walls: WallSegment[]
): Point2D | null {
  const host = walls.find((w) => w.id === op.wallId);
  if (!host) return null;
  return getOpeningVisualCenter(op, host);
}

export type { RoomZone };
