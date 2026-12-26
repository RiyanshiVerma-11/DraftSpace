import type { Point2D, UnitType, WallSegment } from '../types/floorplan.ts';
import {
  closestPointOnSegment,
  cross,
  dist,
  dot,
  midpoint,
  normalize,
  sub,
} from './geometry.ts';
import { createWallId } from './shapes.ts';
import { getAdaptiveGridStepMm } from './units.ts';

export type SnapType =
  | 'endpoint'
  | 'midpoint'
  | 'on-wall'
  | 'alignment'
  | 'grid'
  | 'none';

export interface SnapResult {
  point: Point2D;
  type: SnapType;
  targetWallId?: string;
  guides: Array<{ from: Point2D; to: Point2D }>;
}

export interface FindSnapOptions {
  walls: WallSegment[];
  zoomPxPerMm: number;
  unit: UnitType;
  snapEnabled: boolean;
  gridEnabled: boolean;
  orthoEnabled: boolean;
  anchorStart?: Point2D | null;
}

export function findSnapPoint(
  pointerMm: Point2D,
  opts: FindSnapOptions
): SnapResult {
  const snapTolMm = Math.max(40, 12 / Math.max(opts.zoomPxPerMm, 0.005));
  const candidate = { ...pointerMm };
  const guides: Array<{ from: Point2D; to: Point2D }> = [];

  // Strict 90-degree orthogonal lock from anchorStart (H/V axis locked end-to-end
  // so downstream alignment/grid/on-wall snaps never pull the wall off 90°)
  if (opts.orthoEnabled && opts.anchorStart) {
    const ax = opts.anchorStart.x;
    const ay = opts.anchorStart.y;
    const dx = candidate.x - ax;
    const dy = candidate.y - ay;

    if (Math.hypot(dx, dy) <= 10) {
      return { point: { x: ax, y: ay }, type: 'none', guides };
    }

    const isHoriz = Math.abs(dx) >= Math.abs(dy);

    if (!opts.snapEnabled) {
      return {
        point: isHoriz ? { x: candidate.x, y: ay } : { x: ax, y: candidate.y },
        type: 'none',
        guides,
      };
    }

    if (isHoriz) {
      // Horizontal (0° / 180°): always keep y === ay
      let bestEnd: { pt: Point2D; d: number } | null = null;
      for (const w of opts.walls) {
        for (const pt of [w.start, w.end]) {
          if (Math.abs(pt.y - ay) <= 2) {
            const d = Math.abs(pt.x - candidate.x);
            if (d <= snapTolMm && (!bestEnd || d < bestEnd.d)) {
              bestEnd = { pt: { x: pt.x, y: ay }, d };
            }
          }
        }
      }
      if (bestEnd) {
        return { point: bestEnd.pt, type: 'endpoint', guides };
      }

      let bestMid: { pt: Point2D; d: number; wallId: string } | null = null;
      for (const w of opts.walls) {
        const mid = midpoint(w.start, w.end);
        if (Math.abs(mid.y - ay) <= 2) {
          const d = Math.abs(mid.x - candidate.x);
          if (d <= snapTolMm && (!bestMid || d < bestMid.d)) {
            bestMid = { pt: { x: mid.x, y: ay }, d, wallId: w.id };
          }
        }
      }
      if (bestMid) {
        return {
          point: bestMid.pt,
          type: 'midpoint',
          targetWallId: bestMid.wallId,
          guides,
        };
      }

      // Perpendicular intersection on existing walls along y = ay
      let bestWallHit: { pt: Point2D; d: number; wallId: string } | null = null;
      for (const w of opts.walls) {
        const dyW = w.end.y - w.start.y;
        if (Math.abs(dyW) <= 1) continue;
        const minY = Math.min(w.start.y, w.end.y) - 2;
        const maxY = Math.max(w.start.y, w.end.y) + 2;
        if (ay < minY || ay > maxY) continue;
        const t = (ay - w.start.y) / dyW;
        const ix = w.start.x + t * (w.end.x - w.start.x);
        const d = Math.abs(ix - candidate.x);
        if (d <= snapTolMm && (!bestWallHit || d < bestWallHit.d)) {
          bestWallHit = { pt: { x: ix, y: ay }, d, wallId: w.id };
        }
      }
      if (bestWallHit) {
        return {
          point: bestWallHit.pt,
          type: 'on-wall',
          targetWallId: bestWallHit.wallId,
          guides,
        };
      }

      // Vertex X alignment along y = ay
      const alignTol = snapTolMm * 0.75;
      let alignedX: number | null = null;
      let alignSource: Point2D | null = null;
      for (const w of opts.walls) {
        for (const pt of [w.start, w.end]) {
          if (alignedX === null && Math.abs(candidate.x - pt.x) <= alignTol) {
            alignedX = pt.x;
            alignSource = pt;
          }
        }
      }
      if (alignedX !== null && alignSource) {
        const finalPt = { x: alignedX, y: ay };
        guides.push({ from: alignSource, to: finalPt });
        return { point: finalPt, type: 'alignment', guides };
      }

      if (opts.gridEnabled) {
        const { minorMm } = getAdaptiveGridStepMm(opts.unit, opts.zoomPxPerMm);
        const gx = Math.round(candidate.x / minorMm) * minorMm;
        return { point: { x: gx, y: ay }, type: 'grid', guides };
      }

      return { point: { x: candidate.x, y: ay }, type: 'none', guides };
    } else {
      // Vertical (90° / 270°): always keep x === ax
      let bestEnd: { pt: Point2D; d: number } | null = null;
      for (const w of opts.walls) {
        for (const pt of [w.start, w.end]) {
          if (Math.abs(pt.x - ax) <= 2) {
            const d = Math.abs(pt.y - candidate.y);
            if (d <= snapTolMm && (!bestEnd || d < bestEnd.d)) {
              bestEnd = { pt: { x: ax, y: pt.y }, d };
            }
          }
        }
      }
      if (bestEnd) {
        return { point: bestEnd.pt, type: 'endpoint', guides };
      }

      let bestMid: { pt: Point2D; d: number; wallId: string } | null = null;
      for (const w of opts.walls) {
        const mid = midpoint(w.start, w.end);
        if (Math.abs(mid.x - ax) <= 2) {
          const d = Math.abs(mid.y - candidate.y);
          if (d <= snapTolMm && (!bestMid || d < bestMid.d)) {
            bestMid = { pt: { x: ax, y: mid.y }, d, wallId: w.id };
          }
        }
      }
      if (bestMid) {
        return {
          point: bestMid.pt,
          type: 'midpoint',
          targetWallId: bestMid.wallId,
          guides,
        };
      }

      // Perpendicular intersection on existing walls along x = ax
      let bestWallHit: { pt: Point2D; d: number; wallId: string } | null = null;
      for (const w of opts.walls) {
        const dxW = w.end.x - w.start.x;
        if (Math.abs(dxW) <= 1) continue;
        const minX = Math.min(w.start.x, w.end.x) - 2;
        const maxX = Math.max(w.start.x, w.end.x) + 2;
        if (ax < minX || ax > maxX) continue;
        const t = (ax - w.start.x) / dxW;
        const iy = w.start.y + t * (w.end.y - w.start.y);
        const d = Math.abs(iy - candidate.y);
        if (d <= snapTolMm && (!bestWallHit || d < bestWallHit.d)) {
          bestWallHit = { pt: { x: ax, y: iy }, d, wallId: w.id };
        }
      }
      if (bestWallHit) {
        return {
          point: bestWallHit.pt,
          type: 'on-wall',
          targetWallId: bestWallHit.wallId,
          guides,
        };
      }

      // Vertex Y alignment along x = ax
      const alignTol = snapTolMm * 0.75;
      let alignedY: number | null = null;
      let alignSource: Point2D | null = null;
      for (const w of opts.walls) {
        for (const pt of [w.start, w.end]) {
          if (alignedY === null && Math.abs(candidate.y - pt.y) <= alignTol) {
            alignedY = pt.y;
            alignSource = pt;
          }
        }
      }
      if (alignedY !== null && alignSource) {
        const finalPt = { x: ax, y: alignedY };
        guides.push({ from: alignSource, to: finalPt });
        return { point: finalPt, type: 'alignment', guides };
      }

      if (opts.gridEnabled) {
        const { minorMm } = getAdaptiveGridStepMm(opts.unit, opts.zoomPxPerMm);
        const gy = Math.round(candidate.y / minorMm) * minorMm;
        return { point: { x: ax, y: gy }, type: 'grid', guides };
      }

      return { point: { x: ax, y: candidate.y }, type: 'none', guides };
    }
  }

  if (!opts.snapEnabled) {
    return { point: candidate, type: 'none', guides };
  }

  // 1. Endpoint snap
  let bestEnd: { pt: Point2D; d: number } | null = null;
  for (const w of opts.walls) {
    for (const pt of [w.start, w.end]) {
      const d = dist(candidate, pt);
      if (d <= snapTolMm && (!bestEnd || d < bestEnd.d)) {
        bestEnd = { pt, d };
      }
    }
  }
  if (bestEnd) {
    return { point: { ...bestEnd.pt }, type: 'endpoint', guides };
  }

  // 2. Midpoint snap
  let bestMid: { pt: Point2D; d: number; wallId: string } | null = null;
  for (const w of opts.walls) {
    const mid = midpoint(w.start, w.end);
    const d = dist(candidate, mid);
    if (d <= snapTolMm && (!bestMid || d < bestMid.d)) {
      bestMid = { pt: mid, d, wallId: w.id };
    }
  }
  if (bestMid) {
    return {
      point: { ...bestMid.pt },
      type: 'midpoint',
      targetWallId: bestMid.wallId,
      guides,
    };
  }

  // 3. On-wall centerline snap (for clean T-junctions)
  let bestWallHit: { pt: Point2D; d: number; wallId: string } | null = null;
  for (const w of opts.walls) {
    const cp = closestPointOnSegment(candidate, w.start, w.end);
    if (
      cp.t > 0.01 &&
      cp.t < 0.99 &&
      cp.distance <= snapTolMm &&
      (!bestWallHit || cp.distance < bestWallHit.d)
    ) {
      bestWallHit = { pt: cp.point, d: cp.distance, wallId: w.id };
    }
  }
  if (bestWallHit) {
    return {
      point: { ...bestWallHit.pt },
      type: 'on-wall',
      targetWallId: bestWallHit.wallId,
      guides,
    };
  }

  // 4. Horizontal / Vertical alignment inference with existing vertices
  let alignedX: number | null = null;
  let alignedY: number | null = null;
  let alignSourceX: Point2D | null = null;
  let alignSourceY: Point2D | null = null;
  const alignTol = snapTolMm * 0.75;

  for (const w of opts.walls) {
    for (const pt of [w.start, w.end]) {
      if (alignedX === null && Math.abs(candidate.x - pt.x) <= alignTol) {
        alignedX = pt.x;
        alignSourceX = pt;
      }
      if (alignedY === null && Math.abs(candidate.y - pt.y) <= alignTol) {
        alignedY = pt.y;
        alignSourceY = pt;
      }
    }
  }

  if (alignedX !== null || alignedY !== null) {
    const finalPt = {
      x: alignedX ?? candidate.x,
      y: alignedY ?? candidate.y,
    };
    if (alignSourceX) {
      guides.push({ from: alignSourceX, to: finalPt });
    }
    if (alignSourceY) {
      guides.push({ from: alignSourceY, to: finalPt });
    }
    return { point: finalPt, type: 'alignment', guides };
  }

  // 5. Grid snap
  if (opts.gridEnabled) {
    const { minorMm } = getAdaptiveGridStepMm(opts.unit, opts.zoomPxPerMm);
    const gx = Math.round(candidate.x / minorMm) * minorMm;
    const gy = Math.round(candidate.y / minorMm) * minorMm;
    return { point: { x: gx, y: gy }, type: 'grid', guides };
  }

  return { point: candidate, type: 'none', guides };
}

/**
 * Splits any existing wall that contains `pt` strictly along its segment
 * so T-junctions become topologically connected nodes for room detection.
 */
export function splitWallsAtPoint(
  walls: WallSegment[],
  pt: Point2D,
  tolMm = 4
): WallSegment[] {
  const out: WallSegment[] = [];
  for (const w of walls) {
    const cp = closestPointOnSegment(pt, w.start, w.end);
    const len = dist(w.start, w.end);
    if (
      cp.distance <= tolMm &&
      cp.t * len > 25 &&
      (1 - cp.t) * len > 25
    ) {
      out.push({
        ...w,
        id: w.id,
        end: { ...cp.point },
      });
      out.push({
        ...w,
        id: createWallId('split'),
        start: { ...cp.point },
      });
    } else {
      out.push(w);
    }
  }
  return out;
}

function areCollinear(a: WallSegment, b: WallSegment, tolMm = 6): boolean {
  const da = normalize(sub(a.end, a.start));
  const db = normalize(sub(b.end, b.start));
  if (Math.abs(cross(da, db)) > 0.03) return false;
  const cp1 = closestPointOnSegment(b.start, a.start, a.end);
  const cp2 = closestPointOnSegment(b.end, a.start, a.end);
  // Check perpendicular line distance via cross product with direction vector
  const perpDist1 = Math.abs(cross(sub(b.start, a.start), da));
  const perpDist2 = Math.abs(cross(sub(b.end, a.start), da));
  void cp1;
  void cp2;
  return perpDist1 <= tolMm && perpDist2 <= tolMm;
}

/**
 * Adds a wall segment and merges/splits collinear overlaps so placing walls or shapes
 * flush against existing boundary walls never creates duplicate double-walls.
 */
export function addWallWithMerge(
  existingWalls: WallSegment[],
  incoming: WallSegment
): WallSegment[] {
  if (dist(incoming.start, incoming.end) < 25) return existingWalls;

  // Step 1: check for collinear overlap against existing walls
  const dir = normalize(sub(incoming.end, incoming.start));
  const totalLen = dist(incoming.start, incoming.end);
  const blockedIntervals: Array<[number, number]> = [];

  let updated = [...existingWalls];

  for (const w of existingWalls) {
    if (!areCollinear(w, incoming)) continue;

    const t0 = dot(sub(w.start, incoming.start), dir) / totalLen;
    const t1 = dot(sub(w.end, incoming.start), dir) / totalLen;
    const minT = Math.min(t0, t1);
    const maxT = Math.max(t0, t1);

    const ovStart = Math.max(0, minT);
    const ovEnd = Math.min(1, maxT);

    if (ovEnd - ovStart > 0.01) {
      blockedIntervals.push([ovStart, ovEnd]);
      // Split the existing wall at incoming's overlapping endpoints so nodes match
      const pA = {
        x: incoming.start.x + (incoming.end.x - incoming.start.x) * ovStart,
        y: incoming.start.y + (incoming.end.y - incoming.start.y) * ovStart,
      };
      const pB = {
        x: incoming.start.x + (incoming.end.x - incoming.start.x) * ovEnd,
        y: incoming.start.y + (incoming.end.y - incoming.start.y) * ovEnd,
      };
      updated = splitWallsAtPoint(updated, pA);
      updated = splitWallsAtPoint(updated, pB);
    }
  }

  // Compute remaining non-overlapping portions of incoming
  blockedIntervals.sort((a, b) => a[0] - b[0]);
  const mergedBlocked: Array<[number, number]> = [];
  for (const iv of blockedIntervals) {
    if (
      mergedBlocked.length === 0 ||
      iv[0] > mergedBlocked[mergedBlocked.length - 1][1] + 0.005
    ) {
      mergedBlocked.push([...iv]);
    } else {
      mergedBlocked[mergedBlocked.length - 1][1] = Math.max(
        mergedBlocked[mergedBlocked.length - 1][1],
        iv[1]
      );
    }
  }

  const remaining: Array<[number, number]> = [];
  let cursor = 0;
  for (const [b0, b1] of mergedBlocked) {
    if (b0 - cursor > 0.01) remaining.push([cursor, b0]);
    cursor = Math.max(cursor, b1);
  }
  if (1 - cursor > 0.01) remaining.push([cursor, 1]);

  for (const [t0, t1] of remaining) {
    const start = {
      x: incoming.start.x + (incoming.end.x - incoming.start.x) * t0,
      y: incoming.start.y + (incoming.end.y - incoming.start.y) * t0,
    };
    const end = {
      x: incoming.start.x + (incoming.end.x - incoming.start.x) * t1,
      y: incoming.start.y + (incoming.end.y - incoming.start.y) * t1,
    };
    if (dist(start, end) < 25) continue;

    // Split any perpendicular host walls at our start/end T-junctions
    updated = splitWallsAtPoint(updated, start);
    updated = splitWallsAtPoint(updated, end);

    updated.push({
      ...incoming,
      id: remaining.length === 1 ? incoming.id : createWallId('wall'),
      start,
      end,
    });
  }

  return updated;
}

export function addShapeWallsWithMerge(
  existingWalls: WallSegment[],
  shapeWalls: WallSegment[]
): WallSegment[] {
  let current = [...existingWalls];
  for (const w of shapeWalls) {
    current = addWallWithMerge(current, w);
  }
  return current;
}

export interface AxisClearanceHit {
  distMm: number;
  hitPt: Point2D;
}

export interface AxisWallClearances {
  up: AxisClearanceHit | null;
  down: AxisClearanceHit | null;
  left: AxisClearanceHit | null;
  right: AxisClearanceHit | null;
}

/**
 * Casts axis-aligned rays (Up, Down, Left, Right) from `pt` against all walls
 * to display live above/below/left/right clearances while drawing freely.
 */
export function findAxisWallClearances(
  pt: Point2D,
  walls: WallSegment[]
): AxisWallClearances {
  let up: AxisClearanceHit | null = null;
  let down: AxisClearanceHit | null = null;
  let left: AxisClearanceHit | null = null;
  let right: AxisClearanceHit | null = null;

  const minSkipMm = 25;

  for (const w of walls) {
    if (w.role === 'divider') continue;
    const { start: a, end: b } = w;

    // Vertical rays (x = pt.x) -> Up & Down
    const minX = Math.min(a.x, b.x);
    const maxX = Math.max(a.x, b.x);
    if (pt.x >= minX - 1 && pt.x <= maxX + 1 && Math.abs(b.x - a.x) > 1) {
      const t = Math.max(0, Math.min(1, (pt.x - a.x) / (b.x - a.x)));
      const hitY = a.y + (b.y - a.y) * t;
      if (hitY < pt.y - minSkipMm) {
        const d = pt.y - hitY;
        if (!up || d < up.distMm) up = { distMm: d, hitPt: { x: pt.x, y: hitY } };
      } else if (hitY > pt.y + minSkipMm) {
        const d = hitY - pt.y;
        if (!down || d < down.distMm) down = { distMm: d, hitPt: { x: pt.x, y: hitY } };
      }
    }

    // Horizontal rays (y = pt.y) -> Left & Right
    const minY = Math.min(a.y, b.y);
    const maxY = Math.max(a.y, b.y);
    if (pt.y >= minY - 1 && pt.y <= maxY + 1 && Math.abs(b.y - a.y) > 1) {
      const t = Math.max(0, Math.min(1, (pt.y - a.y) / (b.y - a.y)));
      const hitX = a.x + (b.x - a.x) * t;
      if (hitX < pt.x - minSkipMm) {
        const d = pt.x - hitX;
        if (!left || d < left.distMm) left = { distMm: d, hitPt: { x: hitX, y: pt.y } };
      } else if (hitX > pt.x + minSkipMm) {
        const d = hitX - pt.x;
        if (!right || d < right.distMm) right = { distMm: d, hitPt: { x: hitX, y: pt.y } };
      }
    }
  }

  return { up, down, left, right };
}
