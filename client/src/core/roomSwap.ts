import type {
  FurnitureItem,
  MepItem,
  MepRun,
  Opening,
  Point2D,
  RoomZone,
  WallSegment,
} from '../types/floorplan.ts';
import {
  closestPointOnSegment,
  dist,
  lerp,
  midpoint,
  normalize,
  perpCW,
  pointInPolygon,
  sub,
  wallToPolygon,
} from './geometry.ts';
import { isStairItem } from './stairs.ts';
import { isKitchenCabinetItem } from './kitchenCabinets.ts';

export interface RoomInnerBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  width: number;
  height: number;
}

export interface SwapRoomsInput {
  rooms: RoomZone[];
  walls: WallSegment[];
  openings: Opening[];
  furniture: FurnitureItem[];
  mepItems?: MepItem[];
  mepRuns?: MepRun[];
  sourceRoomId: string;
  targetRoomId: string;
}

export interface SwapRoomsResult {
  swapped: boolean;
  rooms: RoomZone[];
  furniture: FurnitureItem[];
  mepItems: MepItem[];
  mepRuns: MepRun[];
  movedToTargetFurnitureIds: string[];
  movedToSourceFurnitureIds: string[];
}

export type RoomContentTransformMode = 'rotate90' | 'flipH' | 'flipV';

const FLEXIBLE_FURNITURE_IDS = new Set([
  'kitchen-counter',
  'kitchen-cabinet-l',
  'kitchen-cabinet-u',
  'kitchen-double-sink',
  'kitchen-open-slab',
  'kitchen-island',
  'wardrobe',
  'tv-console',
  'dining-6',
  'dining-4',
  'sofa-3seat',
  'sofa-l',
  'study-desk',
  'puja-temple',
  'puja-temple-compact',
]);

function clamp01(val: number): number {
  return Math.max(0, Math.min(1, val));
}

function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

function intervalOverlap(a0: number, a1: number, b0: number, b1: number): number {
  return (
    Math.min(Math.max(a0, a1), Math.max(b0, b1)) -
    Math.max(Math.min(a0, a1), Math.min(b0, b1))
  );
}

export function getEffectiveFootprint(
  widthMm: number,
  depthMm: number,
  rotationDeg: number
): { effW: number; effD: number } {
  const rad = (rotationDeg * Math.PI) / 180;
  const c = Math.abs(Math.cos(rad));
  const s = Math.abs(Math.sin(rad));
  return {
    effW: widthMm * c + depthMm * s,
    effD: widthMm * s + depthMm * c,
  };
}

/**
 * Computes the clear interior bounding box of a room by inspecting the inward
 * faces of surrounding walls (excluding zero-thickness virtual dividers).
 */
export function getRoomInnerBounds(
  room: RoomZone,
  walls: WallSegment[]
): RoomInnerBounds {
  let polyMinX = Infinity;
  let polyMinY = Infinity;
  let polyMaxX = -Infinity;
  let polyMaxY = -Infinity;

  for (const p of room.polygon) {
    polyMinX = Math.min(polyMinX, p.x);
    polyMinY = Math.min(polyMinY, p.y);
    polyMaxX = Math.max(polyMaxX, p.x);
    polyMaxY = Math.max(polyMaxY, p.y);
  }

  if (!Number.isFinite(polyMinX)) {
    return { minX: 0, maxX: 0, minY: 0, maxY: 0, width: 0, height: 0 };
  }

  let minX = polyMinX;
  let maxX = polyMaxX;
  let minY = polyMinY;
  let maxY = polyMaxY;

  for (const w of walls) {
    if (w.role === 'divider') continue;
    if (dist(w.start, w.end) < 20) continue;

    if (Math.abs(w.start.x - w.end.x) <= 15) {
      if (intervalOverlap(w.start.y, w.end.y, polyMinY, polyMaxY) < 40) continue;
      const wx = (w.start.x + w.end.x) / 2;
      const poly = wallToPolygon(w);
      let wLeft = Infinity;
      let wRight = -Infinity;
      for (const pt of poly) {
        wLeft = Math.min(wLeft, pt.x);
        wRight = Math.max(wRight, pt.x);
      }
      if (Math.abs(wx - polyMinX) <= 25) {
        minX = Math.max(minX, wRight);
      } else if (Math.abs(wx - polyMaxX) <= 25) {
        maxX = Math.min(maxX, wLeft);
      }
    } else if (Math.abs(w.start.y - w.end.y) <= 15) {
      if (intervalOverlap(w.start.x, w.end.x, polyMinX, polyMaxX) < 40) continue;
      const wy = (w.start.y + w.end.y) / 2;
      const poly = wallToPolygon(w);
      let wTop = Infinity;
      let wBot = -Infinity;
      for (const pt of poly) {
        wTop = Math.min(wTop, pt.y);
        wBot = Math.max(wBot, pt.y);
      }
      if (Math.abs(wy - polyMinY) <= 25) {
        minY = Math.max(minY, wBot);
      } else if (Math.abs(wy - polyMaxY) <= 25) {
        maxY = Math.min(maxY, wTop);
      }
    }
  }

  if (maxX - minX < 100) {
    minX = polyMinX;
    maxX = polyMaxX;
  }
  if (maxY - minY < 100) {
    minY = polyMinY;
    maxY = polyMaxY;
  }

  return {
    minX,
    maxX,
    minY,
    maxY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
  };
}

function assignPointOwner(
  pt: Point2D,
  roomA: RoomZone,
  roomB: RoomZone
): 'A' | 'B' | null {
  const inA = pointInPolygon(pt, roomA.polygon);
  const inB = pointInPolygon(pt, roomB.polygon);
  if (inA && !inB) return 'A';
  if (inB && !inA) return 'B';
  if (inA && inB) {
    return dist(pt, roomA.center) <= dist(pt, roomB.center) ? 'A' : 'B';
  }
  return null;
}

function isFootprintInsidePolygon(
  cx: number,
  cy: number,
  halfW: number,
  halfD: number,
  poly: Point2D[]
): boolean {
  if (!pointInPolygon({ x: cx, y: cy }, poly)) return false;
  if (halfW <= 10 || halfD <= 10) return true;
  const px = halfW * 0.85;
  const py = halfD * 0.85;
  return (
    pointInPolygon({ x: cx - px, y: cy - py }, poly) &&
    pointInPolygon({ x: cx + px, y: cy - py }, poly) &&
    pointInPolygon({ x: cx + px, y: cy + py }, poly) &&
    pointInPolygon({ x: cx - px, y: cy + py }, poly)
  );
}

function ensurePointInsideRoomPolygon(
  pt: Point2D,
  poly: Point2D[],
  innerBox: RoomInnerBounds,
  halfW = 0,
  halfD = 0
): Point2D {
  const maxPadX = Math.max(0, Math.min(halfW, innerBox.width * 0.45));
  const maxPadY = Math.max(0, Math.min(halfD, innerBox.height * 0.45));
  const clamped: Point2D = {
    x: Math.max(
      innerBox.minX + maxPadX,
      Math.min(innerBox.maxX - maxPadX, pt.x)
    ),
    y: Math.max(
      innerBox.minY + maxPadY,
      Math.min(innerBox.maxY - maxPadY, pt.y)
    ),
  };

  if (isFootprintInsidePolygon(clamped.x, clamped.y, maxPadX, maxPadY, poly)) {
    return clamped;
  }

  // For L-shaped / concave polygons, find nearest valid interior point via grid search
  const steps = 14;
  const spanX = Math.max(1, innerBox.width - maxPadX * 2);
  const spanY = Math.max(1, innerBox.height - maxPadY * 2);
  let bestCornersPt: Point2D | null = null;
  let bestCornersDist = Infinity;
  let bestCenterPt: Point2D | null = null;
  let bestCenterDist = Infinity;

  for (let ix = 0; ix <= steps; ix++) {
    const cx = innerBox.minX + maxPadX + (spanX * ix) / steps;
    for (let iy = 0; iy <= steps; iy++) {
      const cy = innerBox.minY + maxPadY + (spanY * iy) / steps;
      if (!pointInPolygon({ x: cx, y: cy }, poly)) continue;
      const d = Math.hypot(cx - clamped.x, cy - clamped.y);
      if (isFootprintInsidePolygon(cx, cy, maxPadX, maxPadY, poly)) {
        if (d < bestCornersDist) {
          bestCornersDist = d;
          bestCornersPt = { x: cx, y: cy };
        }
      } else if (d < bestCenterDist) {
        bestCenterDist = d;
        bestCenterPt = { x: cx, y: cy };
      }
    }
  }

  if (bestCornersPt) return bestCornersPt;
  if (bestCenterPt) return bestCenterPt;

  // Fallback: step from clamped toward polygon edge inward
  let bestOnPoly = clamped;
  let minEdgeDist = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const cp = closestPointOnSegment(clamped, a, b);
    if (cp.distance < minEdgeDist) {
      minEdgeDist = cp.distance;
      const inward = perpCW(normalize(sub(b, a)));
      bestOnPoly = {
        x: cp.point.x + inward.x * Math.max(60, maxPadX),
        y: cp.point.y + inward.y * Math.max(60, maxPadY),
      };
    }
  }
  return pointInPolygon(bestOnPoly, poly) ? bestOnPoly : clamped;
}

interface DoorZone {
  center: Point2D;
  radiusMm: number;
}

function getRoomDoorZones(
  room: RoomZone,
  walls: WallSegment[],
  openings: Opening[]
): DoorZone[] {
  const zones: DoorZone[] = [];
  for (const op of openings) {
    if (op.type.startsWith('window')) continue;
    const host = walls.find((w) => w.id === op.wallId);
    if (!host) continue;
    const doorCenter = lerp(host.start, host.end, op.offsetRatio);

    // Check if opening lies on or adjacent to this room's boundary edges
    let nearRoomEdge = false;
    for (let i = 0; i < room.polygon.length; i++) {
      const cp = closestPointOnSegment(
        doorCenter,
        room.polygon[i],
        room.polygon[(i + 1) % room.polygon.length]
      );
      if (cp.distance <= Math.max(host.thicknessMm, 260)) {
        nearRoomEdge = true;
        break;
      }
    }
    if (!nearRoomEdge) continue;

    if (op.type === 'archway' || op.type === 'door-sliding') {
      zones.push({ center: doorCenter, radiusMm: op.widthMm * 0.45 });
    } else {
      const wDir = normalize(sub(host.end, host.start));
      const n = perpCW(wDir);
      const sign = op.swingDirection === 'right' ? 1 : -1;
      const swingCenter = {
        x: doorCenter.x + n.x * sign * (op.widthMm * 0.45),
        y: doorCenter.y + n.y * sign * (op.widthMm * 0.45),
      };
      if (pointInPolygon(swingCenter, room.polygon)) {
        zones.push({ center: swingCenter, radiusMm: op.widthMm * 0.5 });
      } else {
        zones.push({ center: doorCenter, radiusMm: op.widthMm * 0.4 });
      }
    }
  }
  return zones;
}

function fitItemDimsToBounds(
  item: FurnitureItem,
  newRot: number,
  maxW: number,
  maxD: number
): { widthMm: number; depthMm: number } {
  const { effW, effD } = getEffectiveFootprint(
    item.widthMm,
    item.depthMm,
    newRot
  );
  if (effW <= maxW && effD <= maxD) {
    return { widthMm: item.widthMm, depthMm: item.depthMm };
  }

  const rotNorm = Math.round(normalizeDeg(newRot));
  if (rotNorm === 0 || rotNorm === 180) {
    return {
      widthMm: Math.max(200, Math.round(Math.min(item.widthMm, maxW))),
      depthMm: Math.max(200, Math.round(Math.min(item.depthMm, maxD))),
    };
  }
  if (rotNorm === 90 || rotNorm === 270) {
    return {
      widthMm: Math.max(200, Math.round(Math.min(item.widthMm, maxD))),
      depthMm: Math.max(200, Math.round(Math.min(item.depthMm, maxW))),
    };
  }

  const scale = Math.min(maxW / Math.max(1, effW), maxD / Math.max(1, effD), 1);
  return {
    widthMm: Math.max(200, Math.round(item.widthMm * scale)),
    depthMm: Math.max(200, Math.round(item.depthMm * scale)),
  };
}

function shrinkAlongWorldAxis(
  item: FurnitureItem,
  axis: 'x' | 'y',
  targetWorldSpanMm: number
): FurnitureItem {
  if (isStairItem(item)) return item;
  const clampedTarget = Math.max(280, Math.round(targetWorldSpanMm));
  const rotNorm = Math.round(normalizeDeg(item.rotationDeg));
  const { effW, effD } = getEffectiveFootprint(
    item.widthMm,
    item.depthMm,
    item.rotationDeg
  );

  if (rotNorm === 0 || rotNorm === 180) {
    if (axis === 'x') {
      return { ...item, widthMm: Math.min(item.widthMm, clampedTarget) };
    }
    return { ...item, depthMm: Math.min(item.depthMm, clampedTarget) };
  }
  if (rotNorm === 90 || rotNorm === 270) {
    if (axis === 'x') {
      return { ...item, depthMm: Math.min(item.depthMm, clampedTarget) };
    }
    return { ...item, widthMm: Math.min(item.widthMm, clampedTarget) };
  }

  const curSpan = axis === 'x' ? effW : effD;
  const ratio = Math.min(1, clampedTarget / Math.max(1, curSpan));
  return {
    ...item,
    widthMm: Math.max(280, Math.round(item.widthMm * ratio)),
    depthMm: Math.max(280, Math.round(item.depthMm * ratio)),
  };
}

function resolveMovedFurnitureOverlaps(
  moved: FurnitureItem[],
  disjointPairs: Set<string>,
  dstPoly: Point2D[],
  boxB: RoomInnerBounds
): FurnitureItem[] {
  if (moved.length < 2) return moved;
  const items = moved.map((m) => ({ ...m }));
  const gapMm = 20;

  for (let pass = 0; pass < 4; pass++) {
    let anyChanged = false;
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const key = `${i}:${j}`;
        if (!disjointPairs.has(key)) continue;
        if (isStairItem(items[i]) && isStairItem(items[j])) continue;

        const fi = getEffectiveFootprint(
          items[i].widthMm,
          items[i].depthMm,
          items[i].rotationDeg
        );
        const fj = getEffectiveFootprint(
          items[j].widthMm,
          items[j].depthMm,
          items[j].rotationDeg
        );

        const ovX = fi.effW / 2 + fj.effW / 2 - Math.abs(items[i].x - items[j].x);
        const ovY = fi.effD / 2 + fj.effD / 2 - Math.abs(items[i].y - items[j].y);
        if (ovX <= 15 || ovY <= 15) continue;

        const axis: 'x' | 'y' = ovX < ovY ? 'x' : 'y';
        const spanI = axis === 'x' ? fi.effW : fi.effD;
        const spanJ = axis === 'x' ? fj.effW : fj.effD;
        const posI = axis === 'x' ? items[i].x : items[i].y;
        const posJ = axis === 'x' ? items[j].x : items[j].y;
        const boxMin = axis === 'x' ? boxB.minX : boxB.minY;
        const boxMax = axis === 'x' ? boxB.maxX : boxB.maxY;
        const boxSpan = boxMax - boxMin;

        const firstIdx = posI <= posJ ? i : j;
        const secondIdx = posI <= posJ ? j : i;
        const firstSpan = posI <= posJ ? spanI : spanJ;
        const secondSpan = posI <= posJ ? spanJ : spanI;

        // First see if compressing flexible/oversized items is necessary so both fit in boxSpan
        const totalNeeded = firstSpan + secondSpan + gapMm;
        if (totalNeeded > boxSpan - 10) {
          const flex1 = FLEXIBLE_FURNITURE_IDS.has(items[firstIdx].catalogId);
          const flex2 = FLEXIBLE_FURNITURE_IDS.has(items[secondIdx].catalogId);
          const avail = Math.max(580, boxSpan - 10 - gapMm);

          if (flex1 && !flex2 && avail - secondSpan >= 350) {
            items[firstIdx] = shrinkAlongWorldAxis(
              items[firstIdx],
              axis,
              avail - secondSpan
            );
          } else if (flex2 && !flex1 && avail - firstSpan >= 350) {
            items[secondIdx] = shrinkAlongWorldAxis(
              items[secondIdx],
              axis,
              avail - firstSpan
            );
          } else {
            const ratio = avail / Math.max(1, firstSpan + secondSpan);
            items[firstIdx] = shrinkAlongWorldAxis(
              items[firstIdx],
              axis,
              firstSpan * ratio
            );
            items[secondIdx] = shrinkAlongWorldAxis(
              items[secondIdx],
              axis,
              secondSpan * ratio
            );
          }
        }

        // Recompute spans after optional shrink and separate cleanly within bounds
        const f1 = getEffectiveFootprint(
          items[firstIdx].widthMm,
          items[firstIdx].depthMm,
          items[firstIdx].rotationDeg
        );
        const f2 = getEffectiveFootprint(
          items[secondIdx].widthMm,
          items[secondIdx].depthMm,
          items[secondIdx].rotationDeg
        );
        const s1 = axis === 'x' ? f1.effW : f1.effD;
        const s2 = axis === 'x' ? f2.effW : f2.effD;
        const p1 = axis === 'x' ? items[firstIdx].x : items[firstIdx].y;
        const p2 = axis === 'x' ? items[secondIdx].x : items[secondIdx].y;

        const targetDist = s1 / 2 + s2 / 2 + gapMm;
        const curDist = Math.abs(p2 - p1);
        if (curDist < targetDist - 2) {
          const mid = (p1 + p2) / 2;
          let np1 = mid - targetDist / 2;
          let np2 = mid + targetDist / 2;

          if (np1 - s1 / 2 < boxMin) {
            np1 = boxMin + s1 / 2;
            np2 = Math.min(boxMax - s2 / 2, np1 + targetDist);
          } else if (np2 + s2 / 2 > boxMax) {
            np2 = boxMax - s2 / 2;
            np1 = Math.max(boxMin + s1 / 2, np2 - targetDist);
          }

          if (axis === 'x') {
            items[firstIdx].x = Math.round(np1);
            items[secondIdx].x = Math.round(np2);
          } else {
            items[firstIdx].y = Math.round(np1);
            items[secondIdx].y = Math.round(np2);
          }

          // Re-verify L-shape / polygon containment
          for (const idx of [firstIdx, secondIdx]) {
            const fp = getEffectiveFootprint(
              items[idx].widthMm,
              items[idx].depthMm,
              items[idx].rotationDeg
            );
            const safe = ensurePointInsideRoomPolygon(
              { x: items[idx].x, y: items[idx].y },
              dstPoly,
              boxB,
              fp.effW / 2,
              fp.effD / 2
            );
            items[idx].x = Math.round(safe.x);
            items[idx].y = Math.round(safe.y);
          }
          anyChanged = true;
        }
      }
    }
    if (!anyChanged) break;
  }

  return items;
}

function transformNormalizedCoord(
  u: number,
  v: number,
  deltaRotDeg: number,
  flip?: 'flipH' | 'flipV'
): { u: number; v: number } {
  if (flip === 'flipH') return { u: 1 - u, v };
  if (flip === 'flipV') return { u, v: 1 - v };
  const rot = normalizeDeg(deltaRotDeg);
  if (rot === 90) return { u: 1 - v, v: u };
  if (rot === 180) return { u: 1 - u, v: 1 - v };
  if (rot === 270) return { u: v, v: 1 - u };
  return { u, v };
}

function mapFurnitureBatch(
  srcItems: FurnitureItem[],
  srcRoom: RoomZone,
  dstRoom: RoomZone,
  walls: WallSegment[],
  openings: Opening[],
  opts?: {
    fixedDeltaRotDeg?: number;
    flip?: 'flipH' | 'flipV';
  }
): { items: FurnitureItem[]; deltaRotDeg: number } {
  if (srcItems.length === 0) {
    return { items: [], deltaRotDeg: opts?.fixedDeltaRotDeg ?? 0 };
  }

  const boxA = getRoomInnerBounds(srcRoom, walls);
  const boxB = getRoomInnerBounds(dstRoom, walls);

  // Determine which pairs were disjoint in source room
  const disjointPairs = new Set<string>();
  for (let i = 0; i < srcItems.length; i++) {
    const fi = getEffectiveFootprint(
      srcItems[i].widthMm,
      srcItems[i].depthMm,
      srcItems[i].rotationDeg
    );
    for (let j = i + 1; j < srcItems.length; j++) {
      const fj = getEffectiveFootprint(
        srcItems[j].widthMm,
        srcItems[j].depthMm,
        srcItems[j].rotationDeg
      );
      const ovX =
        fi.effW / 2 + fj.effW / 2 - Math.abs(srcItems[i].x - srcItems[j].x);
      const ovY =
        fi.effD / 2 + fj.effD / 2 - Math.abs(srcItems[i].y - srcItems[j].y);
      if (ovX <= 15 || ovY <= 15) {
        disjointPairs.add(`${i}:${j}`);
      }
    }
  }

  const mapForCandidate = (
    deltaRotDeg: number,
    flip?: 'flipH' | 'flipV'
  ): FurnitureItem[] => {
    const maxW = Math.max(200, boxB.width - 20);
    const maxD = Math.max(200, boxB.height - 20);

    const mapped = srcItems.map((item) => {
      const { effW: effWa, effD: effDa } = getEffectiveFootprint(
        item.widthMm,
        item.depthMm,
        item.rotationDeg
      );
      const slackXa = Math.max(0, boxA.width - effWa);
      const slackYa = Math.max(0, boxA.height - effDa);
      const leftMarginA = item.x - effWa / 2 - boxA.minX;
      const topMarginA = item.y - effDa / 2 - boxA.minY;

      const uA = slackXa > 15 ? clamp01(leftMarginA / slackXa) : 0.5;
      const vA = slackYa > 15 ? clamp01(topMarginA / slackYa) : 0.5;

      const { u: uB, v: vB } = transformNormalizedCoord(
        uA,
        vA,
        deltaRotDeg,
        flip
      );

      let newRot = item.rotationDeg;
      if (flip === 'flipH') {
        newRot = normalizeDeg(360 - item.rotationDeg);
      } else if (flip === 'flipV') {
        newRot = normalizeDeg(180 - item.rotationDeg);
      } else {
        newRot = normalizeDeg(item.rotationDeg + deltaRotDeg);
      }

      const fittedDims = fitItemDimsToBounds(item, newRot, maxW, maxD);
      const { effW: effWb, effD: effDb } = getEffectiveFootprint(
        fittedDims.widthMm,
        fittedDims.depthMm,
        newRot
      );

      const slackXb = Math.max(0, boxB.width - effWb);
      const slackYb = Math.max(0, boxB.height - effDb);
      const candX = boxB.minX + effWb / 2 + uB * slackXb;
      const candY = boxB.minY + effDb / 2 + vB * slackYb;

      const safe = ensurePointInsideRoomPolygon(
        { x: candX, y: candY },
        dstRoom.polygon,
        boxB,
        effWb / 2,
        effDb / 2
      );

      return {
        ...item,
        x: Math.round(safe.x),
        y: Math.round(safe.y),
        widthMm: fittedDims.widthMm,
        depthMm: fittedDims.depthMm,
        rotationDeg: newRot,
        ...(flip && isKitchenCabinetItem(item)
          ? { cabinetMirror: !item.cabinetMirror }
          : {}),
      };
    });

    return resolveMovedFurnitureOverlaps(
      mapped,
      disjointPairs,
      dstRoom.polygon,
      boxB
    );
  };

  if (opts?.flip || opts?.fixedDeltaRotDeg !== undefined) {
    const rot = opts?.fixedDeltaRotDeg ?? 0;
    return { items: mapForCandidate(rot, opts?.flip), deltaRotDeg: rot };
  }

  // Rotate 90° only when room orientations are clearly perpendicular (landscape <-> portrait)
  const isOppositeAspect =
    (boxA.width > boxA.height * 1.25 && boxB.height > boxB.width * 1.25) ||
    (boxA.height > boxA.width * 1.25 && boxB.width > boxB.height * 1.25);

  if (!isOppositeAspect) {
    return { items: mapForCandidate(0), deltaRotDeg: 0 };
  }

  const doorZones = getRoomDoorZones(dstRoom, walls, openings);
  const candidates = [90, 270] as const;
  let bestRot: number = 90;
  let bestItems: FurnitureItem[] | null = null;
  let bestScore = Infinity;

  for (const rot of candidates) {
    const candItems = mapForCandidate(rot);
    let score = 0;

    for (let i = 0; i < candItems.length; i++) {
      const m = candItems[i];
      const orig = srcItems[i];
      // Penalize shrinkage
      score +=
        Math.max(0, orig.widthMm - m.widthMm) * 0.01 +
        Math.max(0, orig.depthMm - m.depthMm) * 0.01;

      if (isStairItem(m)) continue;
      // Penalize blocking destination room doors
      const fp = getEffectiveFootprint(m.widthMm, m.depthMm, m.rotationDeg);
      const radiusApprox = Math.min(fp.effW, fp.effD) * 0.4;
      for (const dz of doorZones) {
        if (dist({ x: m.x, y: m.y }, dz.center) < dz.radiusMm + radiusApprox) {
          score += 100;
        }
      }
    }

    if (score < bestScore) {
      bestScore = score;
      bestRot = rot;
      bestItems = candItems;
    }
  }

  return {
    items: bestItems ?? mapForCandidate(90),
    deltaRotDeg: bestRot,
  };
}

function mapPointBetweenRooms(
  pt: Point2D,
  boxA: RoomInnerBounds,
  boxB: RoomInnerBounds,
  dstPoly: Point2D[],
  deltaRotDeg: number,
  flip?: 'flipH' | 'flipV'
): Point2D {
  const uA = clamp01((pt.x - boxA.minX) / Math.max(1, boxA.width));
  const vA = clamp01((pt.y - boxA.minY) / Math.max(1, boxA.height));
  const { u: uB, v: vB } = transformNormalizedCoord(uA, vA, deltaRotDeg, flip);
  const cand = {
    x: boxB.minX + uB * boxB.width,
    y: boxB.minY + vB * boxB.height,
  };
  const safe = ensurePointInsideRoomPolygon(cand, dstPoly, boxB, 40, 40);
  return { x: Math.round(safe.x), y: Math.round(safe.y) };
}

/**
 * Swaps two detected rooms (names, types, fills, 3D floor materials) along with
 * all furniture, MEP fixtures, and internal MEP runs inside them.
 * Fits and adapts layouts cleanly into destination room bounds without moving structural walls.
 */
export function swapRoomsInFloor(input: SwapRoomsInput): SwapRoomsResult {
  const {
    rooms,
    walls,
    openings,
    furniture,
    mepItems = [],
    mepRuns = [],
    sourceRoomId,
    targetRoomId,
  } = input;

  if (sourceRoomId === targetRoomId) {
    return {
      swapped: false,
      rooms,
      furniture,
      mepItems,
      mepRuns,
      movedToTargetFurnitureIds: [],
      movedToSourceFurnitureIds: [],
    };
  }

  const roomA = rooms.find((r) => r.id === sourceRoomId);
  const roomB = rooms.find((r) => r.id === targetRoomId);
  if (!roomA || !roomB) {
    return {
      swapped: false,
      rooms,
      furniture,
      mepItems,
      mepRuns,
      movedToTargetFurnitureIds: [],
      movedToSourceFurnitureIds: [],
    };
  }

  // 1. Swap room identity, type, tint & 3D floor material while preserving each slot's spatial polygon
  const nextRooms = rooms.map((r) => {
    if (r.id === roomA.id) {
      return {
        ...r,
        name: roomB.name,
        type: roomB.type,
        fill: roomB.fill,
        materialId: roomB.materialId,
      };
    }
    if (r.id === roomB.id) {
      return {
        ...r,
        name: roomA.name,
        type: roomA.type,
        fill: roomA.fill,
        materialId: roomA.materialId,
      };
    }
    return r;
  });

  // 2. Partition furniture cleanly by room ownership
  const itemsA: FurnitureItem[] = [];
  const itemsB: FurnitureItem[] = [];
  const ownerMap = new Map<string, 'A' | 'B'>();

  for (const f of furniture) {
    const owner = assignPointOwner({ x: f.x, y: f.y }, roomA, roomB);
    if (owner === 'A') {
      itemsA.push(f);
      ownerMap.set(f.id, 'A');
    } else if (owner === 'B') {
      itemsB.push(f);
      ownerMap.set(f.id, 'B');
    }
  }

  const mappedAtoB = mapFurnitureBatch(itemsA, roomA, roomB, walls, openings);
  const mappedBtoA = mapFurnitureBatch(itemsB, roomB, roomA, walls, openings);

  const replacedById = new Map<string, FurnitureItem>();
  for (const item of mappedAtoB.items) replacedById.set(item.id, item);
  for (const item of mappedBtoA.items) replacedById.set(item.id, item);

  const nextFurniture = furniture.map((f) => replacedById.get(f.id) ?? f);

  // 3. Swap MEP items strictly owned by each room
  const boxA = getRoomInnerBounds(roomA, walls);
  const boxB = getRoomInnerBounds(roomB, walls);

  const nextMepItems = mepItems.map((m) => {
    const owner = assignPointOwner({ x: m.x, y: m.y }, roomA, roomB);
    if (owner === 'A') {
      const pt = mapPointBetweenRooms(
        { x: m.x, y: m.y },
        boxA,
        boxB,
        roomB.polygon,
        mappedAtoB.deltaRotDeg
      );
      return {
        ...m,
        x: pt.x,
        y: pt.y,
        rotationDeg:
          m.rotationDeg !== undefined
            ? normalizeDeg(m.rotationDeg + mappedAtoB.deltaRotDeg)
            : undefined,
      };
    }
    if (owner === 'B') {
      const pt = mapPointBetweenRooms(
        { x: m.x, y: m.y },
        boxB,
        boxA,
        roomA.polygon,
        mappedBtoA.deltaRotDeg
      );
      return {
        ...m,
        x: pt.x,
        y: pt.y,
        rotationDeg:
          m.rotationDeg !== undefined
            ? normalizeDeg(m.rotationDeg + mappedBtoA.deltaRotDeg)
            : undefined,
      };
    }
    return m;
  });

  // 4. Swap internal MEP runs whose endpoints & midpoint sit strictly inside one of the swapped rooms
  const nextMepRuns = mepRuns.map((run) => {
    const mid = midpoint(run.start, run.end);
    const oS = assignPointOwner(run.start, roomA, roomB);
    const oE = assignPointOwner(run.end, roomA, roomB);
    const oM = assignPointOwner(mid, roomA, roomB);
    if (oS && oS === oE && oS === oM) {
      if (oS === 'A') {
        return {
          ...run,
          start: mapPointBetweenRooms(
            run.start,
            boxA,
            boxB,
            roomB.polygon,
            mappedAtoB.deltaRotDeg
          ),
          end: mapPointBetweenRooms(
            run.end,
            boxA,
            boxB,
            roomB.polygon,
            mappedAtoB.deltaRotDeg
          ),
        };
      }
      return {
        ...run,
        start: mapPointBetweenRooms(
          run.start,
          boxB,
          boxA,
          roomA.polygon,
          mappedBtoA.deltaRotDeg
        ),
        end: mapPointBetweenRooms(
          run.end,
          boxB,
          boxA,
          roomA.polygon,
          mappedBtoA.deltaRotDeg
        ),
      };
    }
    return run;
  });

  return {
    swapped: true,
    rooms: nextRooms,
    furniture: nextFurniture,
    mepItems: nextMepItems,
    mepRuns: nextMepRuns,
    movedToTargetFurnitureIds: mappedAtoB.items.map((f) => f.id),
    movedToSourceFurnitureIds: mappedBtoA.items.map((f) => f.id),
  };
}

/**
 * Computes a lightweight live preview of where furniture from both rooms will land
 * when `sourceRoom` and `targetRoom` are swapped.
 */
export function previewSwapRoomsFurniture(
  input: Omit<SwapRoomsInput, 'mepItems' | 'mepRuns'>
): {
  toTarget: FurnitureItem[];
  toSource: FurnitureItem[];
} {
  const res = swapRoomsInFloor({ ...input, mepItems: [], mepRuns: [] });
  if (!res.swapped) return { toTarget: [], toSource: [] };
  const toTargetSet = new Set(res.movedToTargetFurnitureIds);
  const toSourceSet = new Set(res.movedToSourceFurnitureIds);
  return {
    toTarget: res.furniture.filter((f) => toTargetSet.has(f.id)),
    toSource: res.furniture.filter((f) => toSourceSet.has(f.id)),
  };
}

/**
 * Rotates (90° CW) or flips (horizontal / vertical) all furniture & MEP items
 * inside a single room in place while keeping everything strictly within its walls.
 */
export function transformRoomContentsInPlace(params: {
  room: RoomZone;
  walls: WallSegment[];
  openings: Opening[];
  furniture: FurnitureItem[];
  mepItems?: MepItem[];
  mepRuns?: MepRun[];
  mode: RoomContentTransformMode;
}): {
  changed: boolean;
  furniture: FurnitureItem[];
  mepItems: MepItem[];
  mepRuns: MepRun[];
} {
  const {
    room,
    walls,
    openings,
    furniture,
    mepItems = [],
    mepRuns = [],
    mode,
  } = params;

  const ownedFurn = furniture.filter((f) =>
    pointInPolygon({ x: f.x, y: f.y }, room.polygon)
  );
  const ownedMep = mepItems.filter((m) =>
    pointInPolygon({ x: m.x, y: m.y }, room.polygon)
  );
  const ownedRuns = mepRuns.filter((r) => {
    const mid = midpoint(r.start, r.end);
    return (
      pointInPolygon(r.start, room.polygon) &&
      pointInPolygon(r.end, room.polygon) &&
      pointInPolygon(mid, room.polygon)
    );
  });

  if (ownedFurn.length === 0 && ownedMep.length === 0 && ownedRuns.length === 0) {
    return { changed: false, furniture, mepItems, mepRuns };
  }

  const fixedDeltaRotDeg = mode === 'rotate90' ? 90 : 0;
  const flip = mode === 'flipH' ? 'flipH' : mode === 'flipV' ? 'flipV' : undefined;

  const mapped = mapFurnitureBatch(ownedFurn, room, room, walls, openings, {
    fixedDeltaRotDeg,
    flip,
  });
  const furnById = new Map(mapped.items.map((f) => [f.id, f]));
  const nextFurniture = furniture.map((f) => furnById.get(f.id) ?? f);

  const box = getRoomInnerBounds(room, walls);
  const ownedMepIds = new Set(ownedMep.map((m) => m.id));
  const nextMepItems = mepItems.map((m) => {
    if (!ownedMepIds.has(m.id)) return m;
    const pt = mapPointBetweenRooms(
      { x: m.x, y: m.y },
      box,
      box,
      room.polygon,
      fixedDeltaRotDeg,
      flip
    );
    return {
      ...m,
      x: pt.x,
      y: pt.y,
      rotationDeg:
        m.rotationDeg !== undefined
          ? flip === 'flipH'
            ? normalizeDeg(360 - m.rotationDeg)
            : flip === 'flipV'
              ? normalizeDeg(180 - m.rotationDeg)
              : normalizeDeg(m.rotationDeg + fixedDeltaRotDeg)
          : undefined,
    };
  });

  const ownedRunIds = new Set(ownedRuns.map((r) => r.id));
  const nextMepRuns = mepRuns.map((r) => {
    if (!ownedRunIds.has(r.id)) return r;
    return {
      ...r,
      start: mapPointBetweenRooms(
        r.start,
        box,
        box,
        room.polygon,
        fixedDeltaRotDeg,
        flip
      ),
      end: mapPointBetweenRooms(
        r.end,
        box,
        box,
        room.polygon,
        fixedDeltaRotDeg,
        flip
      ),
    };
  });

  return {
    changed: true,
    furniture: nextFurniture,
    mepItems: nextMepItems,
    mepRuns: nextMepRuns,
  };
}
