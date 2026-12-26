import type {
  Point2D,
  RoomType,
  RoomZone,
  WallSegment,
} from '../types/floorplan.ts';
import {
  closestPointOnSegment,
  dist,
  pointInPolygon,
  polygonAreaSqMm,
  polygonCentroid,
  segmentIntersection,
} from './geometry.ts';

const ROOM_FILLS: Record<RoomType, string> = {
  living: 'rgba(219, 234, 254, 0.35)',
  bedroom: 'rgba(254, 243, 199, 0.38)',
  kitchen: 'rgba(220, 252, 231, 0.38)',
  bathroom: 'rgba(207, 250, 254, 0.42)',
  dining: 'rgba(255, 237, 213, 0.38)',
  balcony: 'rgba(226, 232, 240, 0.42)',
  hallway: 'rgba(241, 245, 249, 0.45)',
  study: 'rgba(237, 233, 254, 0.35)',
  garage: 'rgba(226, 232, 240, 0.55)',
  custom: 'rgba(248, 250, 252, 0.45)',
};

export function getRoomFill(type: RoomType): string {
  return ROOM_FILLS[type] ?? ROOM_FILLS.custom;
}

interface GraphNode {
  id: number;
  x: number;
  y: number;
}

interface HalfEdge {
  id: number;
  from: number;
  to: number;
  angle: number;
  twin: number;
  wallThicknessMm: number;
}

/**
 * Extracts enclosed room polygons from an arbitrary set of wall segments
 * using planar graph splitting and minimal clockwise cycle traversal.
 */
export function detectRooms(
  walls: WallSegment[],
  previousRooms: RoomZone[] = []
): RoomZone[] {
  const validWalls = walls.filter((w) => dist(w.start, w.end) > 20);
  if (validWalls.length < 3) return [];

  // 1. Collect split parameters t in [0, 1] along each wall
  const splitParams = new Map<string, number[]>();
  for (const w of validWalls) {
    splitParams.set(w.id, [0, 1]);
  }

  for (let i = 0; i < validWalls.length; i++) {
    const a = validWalls[i];
    for (let j = i + 1; j < validWalls.length; j++) {
      const b = validWalls[j];
      const hit = segmentIntersection(a.start, a.end, b.start, b.end, true);
      if (hit) {
        splitParams.get(a.id)!.push(hit.tA);
        splitParams.get(b.id)!.push(hit.tB);
      } else {
        // Also check T-junction endpoint closeness (<= 4mm)
        for (const pt of [b.start, b.end]) {
          const cp = closestPointOnSegment(pt, a.start, a.end);
          if (cp.distance <= 4) splitParams.get(a.id)!.push(cp.t);
        }
        for (const pt of [a.start, a.end]) {
          const cp = closestPointOnSegment(pt, b.start, b.end);
          if (cp.distance <= 4) splitParams.get(b.id)!.push(cp.t);
        }
      }
    }
  }

  // 2. Build merged nodes (tolerance 5mm)
  const nodes: GraphNode[] = [];
  const getOrCreateNode = (pt: Point2D): number => {
    for (const n of nodes) {
      if (Math.hypot(n.x - pt.x, n.y - pt.y) <= 5) {
        return n.id;
      }
    }
    const id = nodes.length;
    nodes.push({ id, x: pt.x, y: pt.y });
    return id;
  };

  // 3. Build unique undirected edges
  const edgeMap = new Map<
    string,
    { u: number; v: number; thicknessMm: number }
  >();

  for (const w of validWalls) {
    const ts = [...new Set(splitParams.get(w.id)!.map((t) => Math.round(t * 10000) / 10000))].sort(
      (x, y) => x - y
    );
    for (let k = 0; k < ts.length - 1; k++) {
      const t0 = ts[k];
      const t1 = ts[k + 1];
      if (t1 - t0 < 1e-4) continue;
      const p0 = {
        x: w.start.x + (w.end.x - w.start.x) * t0,
        y: w.start.y + (w.end.y - w.start.y) * t0,
      };
      const p1 = {
        x: w.start.x + (w.end.x - w.start.x) * t1,
        y: w.start.y + (w.end.y - w.start.y) * t1,
      };
      if (dist(p0, p1) < 20) continue;

      const u = getOrCreateNode(p0);
      const v = getOrCreateNode(p1);
      if (u === v) continue;
      const key = u < v ? `${u}-${v}` : `${v}-${u}`;
      if (!edgeMap.has(key)) {
        edgeMap.set(key, { u, v, thicknessMm: w.thicknessMm });
      }
    }
  }

  // 4. Iteratively prune degree-1 dangling edges
  let activeEdges = Array.from(edgeMap.values());
  let changed = true;
  while (changed) {
    changed = false;
    const deg = new Map<number, number>();
    for (const e of activeEdges) {
      deg.set(e.u, (deg.get(e.u) ?? 0) + 1);
      deg.set(e.v, (deg.get(e.v) ?? 0) + 1);
    }
    const next = activeEdges.filter(
      (e) => (deg.get(e.u) ?? 0) >= 2 && (deg.get(e.v) ?? 0) >= 2
    );
    if (next.length !== activeEdges.length) {
      activeEdges = next;
      changed = true;
    }
  }

  if (activeEdges.length < 3) return [];

  // 5. Construct directed half-edges sorted at each node
  const halfEdges: HalfEdge[] = [];
  const outgoing = new Map<number, number[]>();

  for (const e of activeEdges) {
    const nu = nodes[e.u];
    const nv = nodes[e.v];
    const idA = halfEdges.length;
    const idB = idA + 1;

    halfEdges.push({
      id: idA,
      from: e.u,
      to: e.v,
      angle: Math.atan2(nv.y - nu.y, nv.x - nu.x),
      twin: idB,
      wallThicknessMm: e.thicknessMm,
    });
    halfEdges.push({
      id: idB,
      from: e.v,
      to: e.u,
      angle: Math.atan2(nu.y - nv.y, nu.x - nv.x),
      twin: idA,
      wallThicknessMm: e.thicknessMm,
    });

    outgoing.set(e.u, [...(outgoing.get(e.u) ?? []), idA]);
    outgoing.set(e.v, [...(outgoing.get(e.v) ?? []), idB]);
  }

  for (const [nodeId, list] of outgoing.entries()) {
    list.sort((a, b) => halfEdges[a].angle - halfEdges[b].angle);
    outgoing.set(nodeId, list);
  }

  // 6. Trace minimal clockwise faces (signedArea > 0 in +X right, +Y down screen space)
  const visited = new Set<number>();
  interface RawCandidate {
    poly: Point2D[];
    netAreaSqMm: number;
    center: Point2D;
    innerW: number;
    innerH: number;
  }
  const candidates: RawCandidate[] = [];

  for (const he of halfEdges) {
    if (visited.has(he.id)) continue;

    const cycleEdges: HalfEdge[] = [];
    let curr: HalfEdge | undefined = he;
    let safety = 0;

    while (curr && !visited.has(curr.id) && safety < 500) {
      visited.add(curr.id);
      cycleEdges.push(curr);
      safety += 1;

      const list = outgoing.get(curr.to);
      if (!list || list.length === 0) break;
      const twinIdx = list.indexOf(curr.twin);
      if (twinIdx === -1) break;
      // Step backward in increasing atan2 order to trace minimal CW interior loops
      const nextIdx = (twinIdx - 1 + list.length) % list.length;
      curr = halfEdges[list[nextIdx]];
      if (curr.id === he.id) break;
    }

    if (cycleEdges.length < 3 || !curr || curr.id !== he.id) continue;

    const poly: Point2D[] = cycleEdges.map((edge) => ({
      x: nodes[edge.from].x,
      y: nodes[edge.from].y,
    }));

    // Signed shoelace area (positive = CW in screen coords = interior room face)
    let signed2 = 0;
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      const q = poly[(i + 1) % poly.length];
      signed2 += p.x * q.y - q.x * p.y;
    }

    if (signed2 <= 0) continue;

    const rawAreaSqMm = signed2 / 2;
    // Ignore tiny slivers < 0.25 sq m (250,000 sq mm)
    if (rawAreaSqMm < 250_000) continue;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of poly) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }

    // Approximate net interior dimensions by subtracting average wall thickness
    const avgWall =
      cycleEdges.reduce((sum, e) => sum + e.wallThicknessMm, 0) /
      cycleEdges.length;
    const rawW = maxX - minX;
    const rawH = maxY - minY;
    const innerW = Math.max(100, rawW - avgWall);
    const innerH = Math.max(100, rawH - avgWall);

    // Compute perimeter * half-wall inset estimate for net carpet area
    let perim = 0;
    for (let i = 0; i < poly.length; i++) {
      perim += dist(poly[i], poly[(i + 1) % poly.length]);
    }
    const netAreaSqMm = Math.max(
      polygonAreaSqMm(poly) * 0.65,
      rawAreaSqMm - perim * (avgWall * 0.5)
    );

    const center = polygonCentroid(poly);
    candidates.push({ poly, netAreaSqMm, center, innerW, innerH });
  }

  // Sort top-to-bottom, left-to-right for stable auto-numbering
  candidates.sort((a, b) =>
    Math.abs(a.center.y - b.center.y) > 400
      ? a.center.y - b.center.y
      : a.center.x - b.center.x
  );

  // 1-to-1 greedy matching against previousRooms so splitting Room 1 never duplicates "Room 1"
  const pairs: Array<{ ci: number; pi: number; score: number }> = [];
  for (let ci = 0; ci < candidates.length; ci++) {
    const c = candidates[ci];
    for (let pi = 0; pi < previousRooms.length; pi++) {
      const prev = previousRooms[pi];
      if (!pointInPolygon(c.center, prev.polygon)) continue;
      const areaRatioDiff =
        Math.abs(c.netAreaSqMm - prev.areaSqMm) /
        Math.max(1, c.netAreaSqMm, prev.areaSqMm);
      const centerDist = dist(c.center, prev.center) / 10000;
      pairs.push({ ci, pi, score: areaRatioDiff * 10 + centerDist });
    }
  }
  pairs.sort((a, b) => a.score - b.score);

  const matchedPrevForCand = new Map<number, RoomZone>();
  const usedPrevIdx = new Set<number>();
  for (const p of pairs) {
    if (matchedPrevForCand.has(p.ci) || usedPrevIdx.has(p.pi)) continue;
    matchedPrevForCand.set(p.ci, previousRooms[p.pi]);
    usedPrevIdx.add(p.pi);
  }

  const usedNames = new Set<string>();
  const detected: RoomZone[] = [];

  for (let ci = 0; ci < candidates.length; ci++) {
    const c = candidates[ci];
    const prev = matchedPrevForCand.get(ci);

    const type: RoomType = prev?.type ?? 'custom';
    let name = prev?.name ?? '';
    if (!name || usedNames.has(name)) {
      let n = 1;
      while (usedNames.has(`Room ${n}`)) n += 1;
      name = `Room ${n}`;
    }
    usedNames.add(name);

    const fill = prev?.fill ?? getRoomFill(type);
    const materialId = prev?.materialId;

    detected.push({
      id:
        prev?.id ??
        `room-${ci + 1}-${Math.round(c.center.x)}-${Math.round(c.center.y)}`,
      name,
      type,
      polygon: c.poly,
      innerPolygon: c.poly,
      areaSqMm: c.netAreaSqMm,
      center: c.center,
      widthMm: c.innerW,
      heightMm: c.innerH,
      fill,
      materialId,
    });
  }

  return detected;
}
