import type { Point2D, UnitType, WallSegment } from '../types/floorplan.ts';
import {
  add,
  closestPointOnSegment,
  cross,
  dist,
  dot,
  lineLineIntersection,
  midpoint,
  normalize,
  scale,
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
  strictOrtho?: boolean;
  anchorStart?: Point2D | null;
}

export function findSnapPoint(
  pointerMm: Point2D,
  opts: FindSnapOptions
): SnapResult {
  const snapTolMm = Math.max(40, 12 / Math.max(opts.zoomPxPerMm, 0.005));
  const candidate = { ...pointerMm };
  const guides: Array<{ from: Point2D; to: Point2D }> = [];

  // Smart Polar 90° Wall Snap (default when orthoEnabled = true):
  // - Within ±14° (or tiny perpendicular drift) of 0°/90°/180°/270°, locks cleanly to exact H/V 90°.
  // - Moving noticeably above/below diagonally releases smoothly into free-angle tilted drawing.
  if (opts.orthoEnabled && opts.anchorStart) {
    const ax = opts.anchorStart.x;
    const ay = opts.anchorStart.y;
    const dx = candidate.x - ax;
    const dy = candidate.y - ay;

    if (Math.hypot(dx, dy) <= 10) {
      return { point: { x: ax, y: ay }, type: 'none', guides };
    }

    const absDx = Math.abs(dx);
    const absDy = Math.abs(dy);
    const minPerpFreeMm = Math.max(160, 12 / Math.max(opts.zoomPxPerMm, 0.005));
    const maxSlopeFor90 = Math.tan((14 * Math.PI) / 180); // ~0.2493 (±14° magnetic capture band)

    const lockHoriz =
      absDx >= absDy &&
      (Boolean(opts.strictOrtho) ||
        absDy <= minPerpFreeMm ||
        absDy <= absDx * maxSlopeFor90);
    const lockVert =
      !lockHoriz &&
      absDy > absDx &&
      (Boolean(opts.strictOrtho) ||
        absDx <= minPerpFreeMm ||
        absDx <= absDy * maxSlopeFor90);

    if (lockHoriz || lockVert) {
      const isHoriz = lockHoriz;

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

        // Vertex X alignment along y = ay (closest vertex)
        const align = findClosestAlignedAxisCoord(opts.walls, candidate, 'x', ay, snapTolMm * 0.75);
        if (align) {
          const finalPt = { x: align.coord, y: ay };
          guides.push({ from: align.source, to: finalPt });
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

        // Vertex Y alignment along x = ax (closest vertex)
        const align = findClosestAlignedAxisCoord(opts.walls, candidate, 'y', ax, snapTolMm * 0.75);
        if (align) {
          const finalPt = { x: ax, y: align.coord };
          guides.push({ from: align.source, to: finalPt });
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

  // 4. Horizontal / Vertical alignment inference with existing vertices (closest vertex)
  const alignTol = snapTolMm * 0.75;
  const alignX = findClosestAlignedAxisCoord(opts.walls, candidate, 'x', candidate.y, alignTol);
  const alignY = findClosestAlignedAxisCoord(opts.walls, candidate, 'y', candidate.x, alignTol);

  if (alignX !== null || alignY !== null) {
    const finalPt = {
      x: alignX?.coord ?? candidate.x,
      y: alignY?.coord ?? candidate.y,
    };
    if (alignX) {
      guides.push({ from: alignX.source, to: finalPt });
    }
    if (alignY) {
      guides.push({ from: alignY.source, to: finalPt });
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

function findClosestAlignedAxisCoord(
  walls: WallSegment[],
  candidate: Point2D,
  axis: 'x' | 'y',
  fixedOtherCoord: number,
  tolMm: number
): { coord: number; source: Point2D } | null {
  let bestCoord: number | null = null;
  let bestSource: Point2D | null = null;
  let bestPrimary = tolMm;
  let bestSecondary = Infinity;

  for (const w of walls) {
    for (const pt of [w.start, w.end]) {
      const primary =
        axis === 'x' ? Math.abs(candidate.x - pt.x) : Math.abs(candidate.y - pt.y);
      if (primary > tolMm) continue;
      const secondary =
        axis === 'x'
          ? Math.abs(fixedOtherCoord - pt.y)
          : Math.abs(fixedOtherCoord - pt.x);

      if (
        bestCoord === null ||
        primary < bestPrimary - 0.5 ||
        (Math.abs(primary - bestPrimary) <= 0.5 && secondary < bestSecondary)
      ) {
        bestPrimary = primary;
        bestSecondary = secondary;
        bestCoord = axis === 'x' ? pt.x : pt.y;
        bestSource = pt;
      }
    }
  }

  return bestCoord !== null && bestSource
    ? { coord: bestCoord, source: bestSource }
    : null;
}

interface IncidentWall {
  wall: WallSegment;
  end: 'start' | 'end';
  otherPt: Point2D;
  outVec: Point2D;
}

interface WallEndpointEdits {
  start?: Point2D;
  end?: Point2D;
}

function setEndpointEdit(
  edits: Map<string, WallEndpointEdits>,
  wallId: string,
  end: 'start' | 'end',
  pt: Point2D
): void {
  const prev = edits.get(wallId) ?? {};
  edits.set(wallId, {
    ...prev,
    [end]: { x: pt.x, y: pt.y },
  });
}

function collectIncidentNeighbors(
  walls: WallSegment[],
  excludeWallId: string,
  pt: Point2D,
  tolMm = 5
): IncidentWall[] {
  const out: IncidentWall[] = [];
  for (const w of walls) {
    if (w.id === excludeWallId) continue;
    if (dist(w.start, w.end) < 20) continue;
    const dStart = dist(w.start, pt);
    const dEnd = dist(w.end, pt);
    if (dStart > tolMm && dEnd > tolMm) continue;
    const end: 'start' | 'end' = dStart <= dEnd ? 'start' : 'end';
    const otherPt = end === 'start' ? w.end : w.start;
    out.push({
      wall: w,
      end,
      otherPt,
      outVec: normalize(sub(otherPt, pt)),
    });
  }
  return out;
}

function intersectNeighborAlongAxisWithSeg(
  neighbor: IncidentWall,
  oldPt: Point2D,
  segStart: Point2D,
  segEnd: Point2D,
  maxSlideMm = 350
): Point2D | null {
  const segVec = sub(segEnd, segStart);
  if (Math.hypot(segVec.x, segVec.y) < 1) return null;
  const lineDir = sub(oldPt, neighbor.otherPt);
  const hit = lineLineIntersection(neighbor.otherPt, lineDir, segStart, segVec);
  if (!hit) return null;
  const cp = closestPointOnSegment(hit, segStart, segEnd);
  if (cp.distance > 2) return null;
  if (dist(hit, oldPt) > maxSlideMm) return null;
  if (dist(neighbor.otherPt, hit) < 25) return null;
  if (dot(sub(hit, neighbor.otherPt), lineDir) <= 0) return null;
  return hit;
}

function applyJunctionEndpointUpdates(
  initialWalls: WallSegment[],
  origW: WallSegment,
  oldPt: Point2D,
  nextPt: Point2D,
  origWNewSeg: { start: Point2D; end: Point2D },
  edits: Map<string, WallEndpointEdits>
): void {
  if (dist(oldPt, nextPt) < 0.5) return;

  const neighbors = collectIncidentNeighbors(initialWalls, origW.id, oldPt);
  if (neighbors.length === 0) return;

  const wOther =
    dist(origW.start, oldPt) <= dist(origW.end, oldPt) ? origW.end : origW.start;
  const outW = normalize(sub(wOther, oldPt));
  const moveVec = sub(nextPt, oldPt);
  const moveDir = normalize(moveVec);

  const boundaryNeighbors =
    origW.role !== 'boundary'
      ? neighbors.filter((n) => n.wall.role === 'boundary')
      : [];
  const editableNeighbors =
    origW.role !== 'boundary'
      ? neighbors.filter((n) => n.wall.role !== 'boundary' && !n.wall.locked)
      : neighbors.filter((n) => !n.wall.locked);

  let boundarySlidAlongLine = false;
  if (
    boundaryNeighbors.length === 2 &&
    !boundaryNeighbors[0].wall.locked &&
    !boundaryNeighbors[1].wall.locked
  ) {
    const [b0, b1] = boundaryNeighbors;
    const isCollinearBoundary =
      Math.abs(cross(b0.outVec, b1.outVec)) < 0.05 &&
      dot(b0.outVec, b1.outVec) < -0.9;
    if (isCollinearBoundary) {
      const cp = closestPointOnSegment(nextPt, b0.otherPt, b1.otherPt);
      if (
        cp.distance <= 4 &&
        dist(cp.point, b0.otherPt) >= 25 &&
        dist(cp.point, b1.otherPt) >= 25
      ) {
        setEndpointEdit(edits, b0.wall.id, b0.end, cp.point);
        setEndpointEdit(edits, b1.wall.id, b1.end, cp.point);
        boundarySlidAlongLine = true;
      }
    }
  }

  // Simple 2-wall corner: keep connected
  if (neighbors.length === 1 && editableNeighbors.length === 1) {
    const only = editableNeighbors[0];
    setEndpointEdit(edits, only.wall.id, only.end, nextPt);
    return;
  }

  if (editableNeighbors.length === 0) return;

  // Multi-wall junction (T-junction / cross-junction):
  // Extend/slide walls aligned with the move direction and keep side/collinear walls un-tilted.
  const axialCandidates: IncidentWall[] = [];
  const stayEditable: IncidentWall[] = [];

  for (const n of editableNeighbors) {
    const alignMove = Math.abs(dot(n.outVec, moveDir));
    const collinearWithW =
      Math.abs(cross(outW, n.outVec)) < 0.35 && dot(outW, n.outVec) < -0.7;
    const perpDistToLine = Math.abs(cross(moveVec, n.outVec));

    const isAxial = collinearWithW
      ? alignMove >= 0.9 && perpDistToLine <= 40
      : alignMove >= 0.5;

    if (isAxial) axialCandidates.push(n);
    else stayEditable.push(n);
  }

  // If moving diagonally off all axes at a 3-way junction where stay walls do not
  // already connect collinearly across oldPt, stretch the most-aligned transverse wall
  // so the room corner does not tear open while keeping collinear side walls un-tilted.
  if (axialCandidates.length === 0 && stayEditable.length >= 2) {
    const staysAreCollinearPair =
      stayEditable.length === 2 &&
      Math.abs(cross(stayEditable[0].outVec, stayEditable[1].outVec)) < 0.35 &&
      dot(stayEditable[0].outVec, stayEditable[1].outVec) < -0.7;

    if (!staysAreCollinearPair) {
      let bestTransverse: IncidentWall | null = null;
      let bestAlign = -1;
      for (const n of stayEditable) {
        const collinearWithW =
          Math.abs(cross(outW, n.outVec)) < 0.35 && dot(outW, n.outVec) < -0.7;
        if (collinearWithW) continue;
        const align = Math.abs(dot(n.outVec, moveDir));
        if (align > bestAlign) {
          bestAlign = align;
          bestTransverse = n;
        }
      }
      if (bestTransverse) {
        axialCandidates.push(bestTransverse);
        const idx = stayEditable.indexOf(bestTransverse);
        if (idx !== -1) stayEditable.splice(idx, 1);
      }
    }
  }

  const extending: IncidentWall[] = [];
  const shrinking: IncidentWall[] = [];
  for (const n of axialCandidates) {
    if (dot(n.outVec, moveDir) <= 0) extending.push(n);
    else shrinking.push(n);
  }

  const movedSegments: Array<{ start: Point2D; end: Point2D }> = [];
  for (const n of extending) {
    setEndpointEdit(edits, n.wall.id, n.end, nextPt);
    movedSegments.push({ start: nextPt, end: n.otherPt });
  }

  const stayWallsCount =
    stayEditable.length +
    neighbors.filter(
      (n) =>
        (origW.role !== 'boundary' && n.wall.role === 'boundary') ||
        n.wall.locked
    ).length;

  const isOldPtCoveredByMovedOrOrig = (): boolean => {
    if (
      closestPointOnSegment(oldPt, origWNewSeg.start, origWNewSeg.end)
        .distance <= 4
    ) {
      return true;
    }
    if (boundarySlidAlongLine) return true;
    return movedSegments.some(
      (seg) => closestPointOnSegment(oldPt, seg.start, seg.end).distance <= 4
    );
  };

  const keptUnshrunk: IncidentWall[] = [];
  for (const n of shrinking) {
    let canShrink =
      stayWallsCount === 0 ||
      stayWallsCount >= 2 ||
      isOldPtCoveredByMovedOrOrig();

    if (!canShrink && stayEditable.length === 1) {
      const soloStay = stayEditable[0];
      const candidates = [origWNewSeg, ...movedSegments];
      for (const seg of candidates) {
        const hit = intersectNeighborAlongAxisWithSeg(
          soloStay,
          oldPt,
          seg.start,
          seg.end
        );
        if (hit) {
          setEndpointEdit(edits, soloStay.wall.id, soloStay.end, hit);
          canShrink = true;
          break;
        }
      }
    }

    if (canShrink) {
      setEndpointEdit(edits, n.wall.id, n.end, nextPt);
      movedSegments.push({ start: nextPt, end: n.otherPt });
    } else {
      keptUnshrunk.push(n);
    }
  }

  // Ensure any non-moving side wall stays 0mm watertight if an extending wall
  // shifted slightly off oldPt (without tilting the side wall itself).
  const activeHolders = [
    origWNewSeg,
    ...movedSegments,
    ...keptUnshrunk.map((k) => ({ start: oldPt, end: k.otherPt })),
  ];
  for (const s of stayEditable) {
    if (edits.has(s.wall.id)) continue;
    const alreadyTouching =
      boundarySlidAlongLine ||
      activeHolders.some(
        (seg) => closestPointOnSegment(oldPt, seg.start, seg.end).distance <= 4
      );
    if (alreadyTouching) continue;

    for (const seg of movedSegments) {
      const hit = intersectNeighborAlongAxisWithSeg(
        s,
        oldPt,
        seg.start,
        seg.end
      );
      if (hit) {
        setEndpointEdit(edits, s.wall.id, s.end, hit);
        break;
      }
    }
  }
}

function applyEndpointEdits(
  walls: WallSegment[],
  edits: Map<string, WallEndpointEdits>
): WallSegment[] {
  if (edits.size === 0) return walls;
  return walls.map((w) => {
    const e = edits.get(w.id);
    if (!e) return w;
    return {
      ...w,
      start: e.start ?? w.start,
      end: e.end ?? w.end,
    };
  });
}

/**
 * Moves a single wall endpoint while preserving T-junction side walls without tilting
 * and extending/sliding perpendicular walls cleanly along their own direction.
 */
export function moveWallEndpoint(
  initialWalls: WallSegment[],
  wallId: string,
  endWhich: 'start' | 'end',
  nextPt: Point2D
): WallSegment[] {
  const origW = initialWalls.find((w) => w.id === wallId);
  if (!origW || origW.locked) return initialWalls;

  const oldPt = endWhich === 'start' ? origW.start : origW.end;
  if (dist(oldPt, nextPt) < 0.5) return initialWalls;

  const origWNewSeg =
    endWhich === 'start'
      ? { start: { ...nextPt }, end: origW.end }
      : { start: origW.start, end: { ...nextPt } };

  const edits = new Map<string, WallEndpointEdits>();
  setEndpointEdit(edits, wallId, endWhich, nextPt);
  applyJunctionEndpointUpdates(
    initialWalls,
    origW,
    oldPt,
    nextPt,
    origWNewSeg,
    edits
  );

  return applyEndpointEdits(initialWalls, edits);
}

function findSlideEndpointForWholeMove(
  initialWalls: WallSegment[],
  origW: WallSegment,
  oldPt: Point2D,
  candidatePt: Point2D,
  wallDir: Point2D,
  wallPerp: Point2D,
  projLenMm: number
): Point2D {
  const neighbors = collectIncidentNeighbors(initialWalls, origW.id, oldPt);
  if (neighbors.length === 0) return candidatePt;

  let bestDir: Point2D | null = null;
  let bestScore = -1;

  for (const n of neighbors) {
    if (Math.abs(cross(wallDir, n.outVec)) < 0.35) continue;
    const isBoundaryGuide = origW.role !== 'boundary' && n.wall.role === 'boundary';
    const alignPerp = Math.abs(dot(n.outVec, wallPerp));
    if (!isBoundaryGuide && alignPerp < 0.75) continue;
    const score = (isBoundaryGuide ? 10 : 0) + alignPerp;
    if (score > bestScore) {
      bestScore = score;
      bestDir = n.outVec;
    }
  }

  if (!bestDir) return candidatePt;
  const hit = lineLineIntersection(candidatePt, wallDir, oldPt, bestDir);
  if (!hit) return candidatePt;
  if (dist(hit, candidatePt) > Math.abs(projLenMm) * 2 + 50) return candidatePt;
  return hit;
}

/**
 * Translates a wall perpendicular to itself while sliding endpoints along connected
 * boundary/transverse walls and leaving collinear side walls un-tilted at T-junctions.
 */
export function moveWallWhole(
  initialWalls: WallSegment[],
  wallId: string,
  deltaMm: Point2D
): WallSegment[] {
  const origW = initialWalls.find((w) => w.id === wallId);
  if (!origW || origW.locked) return initialWalls;

  const origVec = sub(origW.end, origW.start);
  const dir = normalize(origVec);
  const perp = { x: -dir.y, y: dir.x };
  const proj = dot(deltaMm, perp);
  if (Math.abs(proj) < 0.5) return initialWalls;

  const offset = scale(perp, proj);
  const candStart = add(origW.start, offset);
  const candEnd = add(origW.end, offset);

  let newStart = findSlideEndpointForWholeMove(
    initialWalls,
    origW,
    origW.start,
    candStart,
    dir,
    perp,
    proj
  );
  let newEnd = findSlideEndpointForWholeMove(
    initialWalls,
    origW,
    origW.end,
    candEnd,
    dir,
    perp,
    proj
  );

  if (
    dist(newStart, newEnd) < 25 ||
    dot(sub(newEnd, newStart), origVec) <= 0
  ) {
    newStart = candStart;
    newEnd = candEnd;
  }

  const origWNewSeg = { start: newStart, end: newEnd };
  const edits = new Map<string, WallEndpointEdits>();
  edits.set(wallId, { start: newStart, end: newEnd });

  applyJunctionEndpointUpdates(
    initialWalls,
    origW,
    origW.start,
    newStart,
    origWNewSeg,
    edits
  );
  applyJunctionEndpointUpdates(
    initialWalls,
    origW,
    origW.end,
    newEnd,
    origWNewSeg,
    edits
  );

  return applyEndpointEdits(initialWalls, edits);
}
