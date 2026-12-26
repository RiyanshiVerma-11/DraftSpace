import type {
  FacingDirection,
  OrientationMode,
  Point2D,
  WallAlignment,
  WallSegment,
} from '../types/floorplan.ts';

export const EPSILON = 1e-4;

export function add(a: Point2D, b: Point2D): Point2D {
  return { x: a.x + b.x, y: a.y + b.y };
}

export function sub(a: Point2D, b: Point2D): Point2D {
  return { x: a.x - b.x, y: a.y - b.y };
}

export function scale(v: Point2D, s: number): Point2D {
  return { x: v.x * s, y: v.y * s };
}

export function dot(a: Point2D, b: Point2D): number {
  return a.x * b.x + a.y * b.y;
}

export function cross(a: Point2D, b: Point2D): number {
  return a.x * b.y - a.y * b.x;
}

export function dist(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function midpoint(a: Point2D, b: Point2D): Point2D {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export function lerp(a: Point2D, b: Point2D, t: number): Point2D {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

export function normalize(v: Point2D): Point2D {
  const len = Math.hypot(v.x, v.y);
  if (len < EPSILON) return { x: 1, y: 0 };
  return { x: v.x / len, y: v.y / len };
}

export function angleDeg(a: Point2D, b: Point2D): number {
  const deg = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  return (deg + 360) % 360;
}

export function pointsEqual(a: Point2D, b: Point2D, tol = 1): boolean {
  return Math.hypot(a.x - b.x, a.y - b.y) <= tol;
}

/**
 * Clockwise perpendicular unit vector in screen/canvas space (+X right, +Y down).
 * For a clockwise closed polygon, this vector always points strictly INWARD.
 */
export function perpCW(unitVec: Point2D): Point2D {
  return { x: -unitVec.y, y: unitVec.x };
}

export function closestPointOnSegment(
  p: Point2D,
  a: Point2D,
  b: Point2D
): { point: Point2D; t: number; distance: number } {
  const ab = sub(b, a);
  const lenSq = ab.x * ab.x + ab.y * ab.y;
  if (lenSq < EPSILON) {
    return { point: { ...a }, t: 0, distance: dist(p, a) };
  }
  const tRaw = dot(sub(p, a), ab) / lenSq;
  const t = Math.max(0, Math.min(1, tRaw));
  const point = { x: a.x + ab.x * t, y: a.y + ab.y * t };
  return { point, t, distance: dist(p, point) };
}

export function lineLineIntersection(
  p1: Point2D,
  d1: Point2D,
  p2: Point2D,
  d2: Point2D
): Point2D | null {
  const denom = cross(d1, d2);
  if (Math.abs(denom) < 1e-6) return null;
  const t = cross(sub(p2, p1), d2) / denom;
  return { x: p1.x + d1.x * t, y: p1.y + d1.y * t };
}

export function segmentIntersection(
  a1: Point2D,
  a2: Point2D,
  b1: Point2D,
  b2: Point2D,
  includeEndpoints = true
): { point: Point2D; tA: number; tB: number } | null {
  const da = sub(a2, a1);
  const db = sub(b2, b1);
  const denom = cross(da, db);
  if (Math.abs(denom) < 1e-6) return null;

  const diff = sub(b1, a1);
  const tA = cross(diff, db) / denom;
  const tB = cross(diff, da) / denom;

  const minT = includeEndpoints ? -1e-4 : 1e-4;
  const maxT = includeEndpoints ? 1 + 1e-4 : 1 - 1e-4;

  if (tA >= minT && tA <= maxT && tB >= minT && tB <= maxT) {
    return {
      point: { x: a1.x + da.x * tA, y: a1.y + da.y * tA },
      tA: Math.max(0, Math.min(1, tA)),
      tB: Math.max(0, Math.min(1, tB)),
    };
  }
  return null;
}

export function getWallOffsets(
  thicknessMm: number,
  alignment: WallAlignment
): { leftOffset: number; rightOffset: number } {
  // Offsets measured along perpCW = (-uy, ux).
  // Negative = left/outer of CW polygon, Positive = right/inner of CW polygon.
  switch (alignment) {
    case 'right':
      return { leftOffset: 0, rightOffset: thicknessMm };
    case 'left':
      return { leftOffset: -thicknessMm, rightOffset: 0 };
    case 'center':
    default:
      return { leftOffset: -thicknessMm / 2, rightOffset: thicknessMm / 2 };
  }
}

export function wallToPolygon(
  wall: Pick<WallSegment, 'start' | 'end' | 'thicknessMm' | 'alignment'>
): [Point2D, Point2D, Point2D, Point2D] {
  const dir = normalize(sub(wall.end, wall.start));
  const n = perpCW(dir);
  const { leftOffset, rightOffset } = getWallOffsets(
    wall.thicknessMm,
    wall.alignment
  );

  const p0 = add(wall.start, scale(n, leftOffset));
  const p1 = add(wall.end, scale(n, leftOffset));
  const p2 = add(wall.end, scale(n, rightOffset));
  const p3 = add(wall.start, scale(n, rightOffset));
  return [p0, p1, p2, p3];
}

/**
 * Computes clean mitered polygons for connected walls so L-corners and boundary corners
 * meet cleanly without awkward gaps or overhanging corners.
 */
export function getMiteredWallPolygons(
  walls: WallSegment[]
): Map<string, Point2D[]> {
  const result = new Map<string, Point2D[]>();
  const basePolys = new Map<string, [Point2D, Point2D, Point2D, Point2D]>();

  const solidWalls = walls.filter((w) => w.role !== 'divider');
  for (const w of solidWalls) {
    if (dist(w.start, w.end) < EPSILON) continue;
    basePolys.set(w.id, wallToPolygon(w));
  }

  // Build endpoint incidence list (quantized to 0.5mm to match shared vertices)
  const keyOf = (p: Point2D) =>
    `${Math.round(p.x * 2) / 2},${Math.round(p.y * 2) / 2}`;

  interface Incident {
    wall: WallSegment;
    isStart: boolean;
  }

  const nodeMap = new Map<string, Incident[]>();
  for (const w of solidWalls) {
    if (!basePolys.has(w.id)) continue;
    const sk = keyOf(w.start);
    const ek = keyOf(w.end);
    nodeMap.set(sk, [...(nodeMap.get(sk) ?? []), { wall: w, isStart: true }]);
    nodeMap.set(ek, [...(nodeMap.get(ek) ?? []), { wall: w, isStart: false }]);
  }

  const miterCorner = (
    poly: [Point2D, Point2D, Point2D, Point2D],
    inc: Incident
  ) => {
    const pt = inc.isStart ? inc.wall.start : inc.wall.end;
    const others = (nodeMap.get(keyOf(pt)) ?? []).filter(
      (o) => o.wall.id !== inc.wall.id
    );
    if (others.length !== 1) return;

    const other = others[0];
    const dirA = normalize(sub(inc.wall.end, inc.wall.start));
    const dirB = normalize(sub(other.wall.end, other.wall.start));

    // Skip nearly collinear walls
    if (Math.abs(cross(dirA, dirB)) < 0.05) return;

    const nA = perpCW(dirA);
    const nB = perpCW(dirB);
    const offA = getWallOffsets(inc.wall.thicknessMm, inc.wall.alignment);
    const offB = getWallOffsets(other.wall.thicknessMm, other.wall.alignment);

    // Orient both vectors away from the shared junction to identify matching left/right edges
    const outA = inc.isStart ? dirA : scale(dirA, -1);
    const outB = other.isStart ? dirB : scale(dirB, -1);
    // For wall A oriented outward from P, if inc.isStart: leftOffset is on perpCW(dirA)*leftOffset, rightOffset is on perpCW(dirA)*rightOffset.
    // Match corresponding faces between A and B based on whether both walls continue smoothly (same winding) or reverse winding.
    const sameWinding = inc.isStart !== other.isStart;

    const aLeftOrigin = add(inc.wall.start, scale(nA, offA.leftOffset));
    const aRightOrigin = add(inc.wall.start, scale(nA, offA.rightOffset));

    const bLeftOrigin = add(other.wall.start, scale(nB, offB.leftOffset));
    const bRightOrigin = add(other.wall.start, scale(nB, offB.rightOffset));

    const targetLeftB = sameWinding ? bLeftOrigin : bRightOrigin;
    const targetRightB = sameWinding ? bRightOrigin : bLeftOrigin;

    const intLeft = lineLineIntersection(aLeftOrigin, dirA, targetLeftB, dirB);
    const intRight = lineLineIntersection(aRightOrigin, dirA, targetRightB, dirB);

    const maxMiter = Math.max(inc.wall.thicknessMm, other.wall.thicknessMm) * 3.5;

    // Unused outA/outB keep orientation clear for potential bevel cap extensions
    void outA;
    void outB;

    if (intLeft && dist(pt, intLeft) <= maxMiter) {
      if (inc.isStart) poly[0] = intLeft;
      else poly[1] = intLeft;
    }
    if (intRight && dist(pt, intRight) <= maxMiter) {
      if (inc.isStart) poly[3] = intRight;
      else poly[2] = intRight;
    }
  };

  for (const w of walls) {
    const poly = basePolys.get(w.id);
    if (!poly) continue;
    const cloned: [Point2D, Point2D, Point2D, Point2D] = [
      { ...poly[0] },
      { ...poly[1] },
      { ...poly[2] },
      { ...poly[3] },
    ];
    miterCorner(cloned, { wall: w, isStart: true });
    miterCorner(cloned, { wall: w, isStart: false });
    result.set(w.id, cloned);
  }

  return result;
}

export function polygonAreaSqMm(pts: Point2D[]): number {
  if (pts.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

export function polygonCentroid(pts: Point2D[]): Point2D {
  if (pts.length === 0) return { x: 0, y: 0 };
  let area2 = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const f = a.x * b.y - b.x * a.y;
    area2 += f;
    cx += (a.x + b.x) * f;
    cy += (a.y + b.y) * f;
  }
  if (Math.abs(area2) < EPSILON) {
    const sum = pts.reduce((acc, p) => ({ x: acc.x + p.x, y: acc.y + p.y }), {
      x: 0,
      y: 0,
    });
    return { x: sum.x / pts.length, y: sum.y / pts.length };
  }
  return { x: cx / (3 * area2), y: cy / (3 * area2) };
}

export function pointInPolygon(p: Point2D, poly: Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;

    const intersect =
      yi > p.y !== yj > p.y &&
      p.x < ((xj - xi) * (p.y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export interface CompassMapping {
  edges: {
    top: FacingDirection;
    right: FacingDirection;
    bottom: FacingDirection;
    left: FacingDirection;
  };
  frontEdge: 'top' | 'right' | 'bottom' | 'left';
  /** Degrees clockwise from screen-UP (0 = North Up, 90 = North Right, 180 = North Down, 270 = North Left) */
  northAngleDeg: number;
  directionVectors: Record<FacingDirection, Point2D>;
}

const DIR_UNIT_VEC: Record<'top' | 'right' | 'bottom' | 'left', Point2D> = {
  top: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  bottom: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
};

/**
 * Computes screen edge compass directions & North rotation angle.
 * In 'front-bottom' mode (default), the user's selected facing side sits at the Bottom edge
 * (where the front road & main entrance sit), and N/E/S/W rotate clockwise accurately.
 * In 'north-up' mode, North always stays at Top and the front edge moves accordingly.
 */
export function getCompassMapping(
  facing: FacingDirection,
  orientationMode: OrientationMode
): CompassMapping {
  if (orientationMode === 'north-up') {
    const frontEdge: 'top' | 'right' | 'bottom' | 'left' =
      facing === 'north'
        ? 'top'
        : facing === 'east'
          ? 'right'
          : facing === 'south'
            ? 'bottom'
            : 'left';
    return {
      edges: {
        top: 'north',
        right: 'east',
        bottom: 'south',
        left: 'west',
      },
      frontEdge,
      northAngleDeg: 0,
      directionVectors: {
        north: DIR_UNIT_VEC.top,
        east: DIR_UNIT_VEC.right,
        south: DIR_UNIT_VEC.bottom,
        west: DIR_UNIT_VEC.left,
      },
    };
  }

  // front-bottom mode: Bottom edge = facing
  const table: Record<
    FacingDirection,
    {
      edges: {
        top: FacingDirection;
        right: FacingDirection;
        bottom: FacingDirection;
        left: FacingDirection;
      };
      northAngleDeg: number;
    }
  > = {
    south: {
      edges: { top: 'north', right: 'east', bottom: 'south', left: 'west' },
      northAngleDeg: 0,
    },
    east: {
      edges: { top: 'west', right: 'north', bottom: 'east', left: 'south' },
      northAngleDeg: 90,
    },
    north: {
      edges: { top: 'south', right: 'west', bottom: 'north', left: 'east' },
      northAngleDeg: 180,
    },
    west: {
      edges: { top: 'east', right: 'south', bottom: 'west', left: 'north' },
      northAngleDeg: 270,
    },
  };

  const entry = table[facing];
  const directionVectors = {} as Record<FacingDirection, Point2D>;
  (Object.keys(entry.edges) as Array<'top' | 'right' | 'bottom' | 'left'>).forEach(
    (edge) => {
      directionVectors[entry.edges[edge]] = DIR_UNIT_VEC[edge];
    }
  );

  return {
    edges: entry.edges,
    frontEdge: 'bottom',
    northAngleDeg: entry.northAngleDeg,
    directionVectors,
  };
}
