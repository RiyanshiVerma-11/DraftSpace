import {
  closestPointOnSegment,
  dist,
  getCompassMapping,
  pointInPolygon,
} from './geometry.ts';
import type {
  FloorPlanProject,
  FurnitureItem,
  MepItem,
  MepRun,
  MepRunType,
  Point2D,
  RoomZone,
  WallSegment,
} from '../types/floorplan.ts';

export interface MepAutoRouteResult {
  mepItems: MepItem[];
  mepRuns: MepRun[];
  stats: {
    switchboardsConnected: number;
    roomsWired: number;
    fixturesConnected: number;
    dbCreated: boolean;
    shaftsPlaced: number;
    wetRoomsRouted: number;
    totalAddedLengthMm: number;
    internalWetRooms: string[];
  };
  warnings: string[];
}

function makeMepId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

function findEnclosingRoom(pt: Point2D, rooms: RoomZone[]): RoomZone | null {
  for (const r of rooms) {
    if (r.polygon.length >= 3 && pointInPolygon(pt, r.polygon)) {
      return r;
    }
  }
  return null;
}

function getPlotOuterBox(project: FloorPlanProject): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  let minX = 0;
  let minY = 0;
  let maxX = Math.max(2000, project.config.breadthMm);
  let maxY = Math.max(2000, project.config.lengthMm);

  for (const w of project.walls) {
    if (w.role === 'boundary') {
      minX = Math.min(minX, w.start.x, w.end.x);
      minY = Math.min(minY, w.start.y, w.end.y);
      maxX = Math.max(maxX, w.start.x, w.end.x);
      maxY = Math.max(maxY, w.start.y, w.end.y);
    }
  }
  return { minX, minY, maxX, maxY };
}

function minDistToSolidWall(pt: Point2D, walls: WallSegment[]): number {
  let best = Infinity;
  for (const w of walls) {
    if (w.role === 'divider') continue;
    const d = closestPointOnSegment(pt, w.start, w.end).distance;
    if (d < best) best = d;
  }
  return best;
}

/**
 * Simplifies strictly collinear orthogonal waypoints into minimal straight segments.
 */
function simplifyOrthogonalPath(pts: Point2D[]): Point2D[] {
  if (pts.length <= 2) return pts;
  const out: Point2D[] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = out[out.length - 1];
    const b = pts[i];
    const c = pts[i + 1];
    const sameX = Math.abs(a.x - b.x) < 1 && Math.abs(b.x - c.x) < 1;
    const sameY = Math.abs(a.y - b.y) < 1 && Math.abs(b.y - c.y) < 1;
    if (!sameX && !sameY) {
      out.push(b);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/**
 * Forces every consecutive pair in a polyline to be strictly horizontal or vertical
 * by inserting a clean 90-degree corner elbow where both X and Y differ.
 */
function orthogonalizeWaypoints(
  pts: Point2D[],
  walls: WallSegment[]
): Point2D[] {
  if (pts.length === 0) return [];
  const raw: Point2D[] = [
    { x: Math.round(pts[0].x), y: Math.round(pts[0].y) },
  ];
  for (let i = 1; i < pts.length; i++) {
    const prev = raw[raw.length - 1];
    const cur: Point2D = { x: Math.round(pts[i].x), y: Math.round(pts[i].y) };
    if (prev.x === cur.x && prev.y === cur.y) continue;
    const dx = Math.abs(cur.x - prev.x);
    const dy = Math.abs(cur.y - prev.y);
    if (dx > 0 && dy > 0) {
      // Pick the L-corner closer to a wall for realistic concealed routing
      const cornerA: Point2D = { x: cur.x, y: prev.y };
      const cornerB: Point2D = { x: prev.x, y: cur.y };
      const dA = minDistToSolidWall(cornerA, walls);
      const dB = minDistToSolidWall(cornerB, walls);
      raw.push(dA <= dB ? cornerA : cornerB);
    }
    raw.push(cur);
  }
  return simplifyOrthogonalPath(raw);
}

/**
 * Routes an orthogonal path between `start` and `end` on a lightweight A* grid
 * that strongly prefers hugging walls / corridors (electrical) or exterior perimeter
 * paths (plumbing), avoiding cutting diagonally through rooms.
 */
export function routeOrthogonalWallHugging(
  start: Point2D,
  end: Point2D,
  project: FloorPlanProject,
  options?: {
    allowExteriorPerimeter?: boolean;
    avoidRoomIds?: Set<string>;
  }
): Point2D[] {
  if (dist(start, end) < 35) return [start, end];

  const box = getPlotOuterBox(project);
  const pad = 700;
  const gMinX = box.minX - pad;
  const gMinY = box.minY - pad;
  const gMaxX = box.maxX + pad;
  const gMaxY = box.maxY + pad;

  const span = Math.max(gMaxX - gMinX, gMaxY - gMinY);
  const step = Math.max(380, Math.ceil(span / 36));
  const cols = Math.max(4, Math.min(44, Math.ceil((gMaxX - gMinX) / step) + 1));
  const rows = Math.max(4, Math.min(44, Math.ceil((gMaxY - gMinY) / step) + 1));

  const toCell = (p: Point2D): [number, number] => [
    Math.max(0, Math.min(cols - 1, Math.round((p.x - gMinX) / step))),
    Math.max(0, Math.min(rows - 1, Math.round((p.y - gMinY) / step))),
  ];
  const toWorld = (cx: number, cy: number): Point2D => ({
    x: gMinX + cx * step,
    y: gMinY + cy * step,
  });

  const [sx, sy] = toCell(start);
  const [ex, ey] = toCell(end);

  if (sx === ex && sy === ey) {
    return orthogonalizeWaypoints([start, end], project.walls);
  }

  const avoidIds = options?.avoidRoomIds;
  const allowExt = Boolean(options?.allowExteriorPerimeter);

  // Precompute cell traversal weights
  const cellCost = new Float32Array(cols * rows);
  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      const idx = cy * cols + cx;
      const wp = toWorld(cx, cy);
      const outsidePlot =
        wp.x < box.minX - 60 ||
        wp.x > box.maxX + 60 ||
        wp.y < box.minY - 60 ||
        wp.y > box.maxY + 60;

      if (outsidePlot) {
        const distOut = Math.max(
          box.minX - wp.x,
          wp.x - box.maxX,
          box.minY - wp.y,
          wp.y - box.maxY,
          0
        );
        if (allowExt && distOut <= 650) {
          cellCost[idx] = 1.15;
        } else {
          cellCost[idx] = 28;
        }
        continue;
      }

      const dWall = minDistToSolidWall(wp, project.walls);
      let cost = dWall <= step * 0.85 ? 1.0 : 3.1;

      if (avoidIds && avoidIds.size > 0) {
        const rm = findEnclosingRoom(wp, project.rooms);
        if (rm && avoidIds.has(rm.id) && dWall > step * 0.7) {
          cost = 14.0;
        }
      }
      cellCost[idx] = cost;
    }
  }

  // Always allow start & end cells cleanly
  cellCost[sy * cols + sx] = 1;
  cellCost[ey * cols + ex] = 1;

  const total = cols * rows;
  const gScore = new Float32Array(total).fill(Infinity);
  const cameFrom = new Int32Array(total).fill(-1);
  const cameDir = new Int8Array(total).fill(-1);
  const closed = new Uint8Array(total);

  const startIdx = sy * cols + sx;
  const endIdx = ey * cols + ex;
  gScore[startIdx] = 0;

  const open: number[] = [startIdx];
  const dirs: Array<[number, number]> = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  while (open.length > 0) {
    let bestPos = 0;
    let bestF = Infinity;
    for (let i = 0; i < open.length; i++) {
      const idx = open[i];
      const cx = idx % cols;
      const cy = Math.floor(idx / cols);
      const h = Math.abs(cx - ex) + Math.abs(cy - ey);
      const f = gScore[idx] + h;
      if (f < bestF) {
        bestF = f;
        bestPos = i;
      }
    }

    const cur = open[bestPos];
    open.splice(bestPos, 1);
    if (cur === endIdx) break;
    if (closed[cur]) continue;
    closed[cur] = 1;

    const cx = cur % cols;
    const cy = Math.floor(cur / cols);
    const prevD = cameDir[cur];

    for (let d = 0; d < 4; d++) {
      const nx = cx + dirs[d][0];
      const ny = cy + dirs[d][1];
      if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
      const nIdx = ny * cols + nx;
      if (closed[nIdx]) continue;

      const turnPenalty = prevD !== -1 && prevD !== d ? 0.35 : 0;
      const tentativeG = gScore[cur] + cellCost[nIdx] + turnPenalty;
      if (tentativeG < gScore[nIdx]) {
        gScore[nIdx] = tentativeG;
        cameFrom[nIdx] = cur;
        cameDir[nIdx] = d;
        if (!open.includes(nIdx)) open.push(nIdx);
      }
    }
  }

  if (cameFrom[endIdx] === -1) {
    return orthogonalizeWaypoints([start, end], project.walls);
  }

  const gridPts: Point2D[] = [];
  let trace = endIdx;
  while (trace !== -1) {
    const cx = trace % cols;
    const cy = Math.floor(trace / cols);
    gridPts.push(toWorld(cx, cy));
    if (trace === startIdx) break;
    trace = cameFrom[trace];
  }
  gridPts.reverse();

  const stitched: Point2D[] = [start, ...gridPts.slice(1, -1), end];
  return orthogonalizeWaypoints(stitched, project.walls);
}

/**
 * Offsets an orthogonal polyline perpendicular to each segment while keeping
 * every 90-degree corner mitered and connected without gaps.
 */
function offsetOrthogonalPolyline(pts: Point2D[], offsetMm: number): Point2D[] {
  if (pts.length < 2 || offsetMm === 0) return pts;
  const out: Point2D[] = [];
  for (let i = 0; i < pts.length; i++) {
    const prev = i > 0 ? pts[i - 1] : null;
    const cur = pts[i];
    const next = i < pts.length - 1 ? pts[i + 1] : null;

    let ox = 0;
    let oy = 0;
    if (prev && next) {
      const len1 = Math.max(1, dist(prev, cur));
      const len2 = Math.max(1, dist(cur, next));
      const n1x = -(cur.y - prev.y) / len1;
      const n1y = (cur.x - prev.x) / len1;
      const n2x = -(next.y - cur.y) / len2;
      const n2y = (next.x - cur.x) / len2;
      ox = Math.abs(n1x) > 0.5 ? n1x * offsetMm : n2x * offsetMm;
      oy = Math.abs(n1y) > 0.5 ? n1y * offsetMm : n2y * offsetMm;
    } else if (next) {
      const len = Math.max(1, dist(cur, next));
      ox = (-(next.y - cur.y) / len) * offsetMm;
      oy = ((next.x - cur.x) / len) * offsetMm;
    } else if (prev) {
      const len = Math.max(1, dist(prev, cur));
      ox = (-(cur.y - prev.y) / len) * offsetMm;
      oy = ((cur.x - prev.x) / len) * offsetMm;
    }
    out.push({ x: Math.round(cur.x + ox), y: Math.round(cur.y + oy) });
  }
  return out;
}

function appendPolylineAsRuns(
  pts: Point2D[],
  type: MepRunType,
  runs: MepRun[],
  seenKeys: Set<string>,
  offsetMm = 0
): number {
  const routed = offsetMm !== 0 ? offsetOrthogonalPolyline(pts, offsetMm) : pts;
  let addedLen = 0;
  for (let i = 0; i < routed.length - 1; i++) {
    const a = { x: Math.round(routed[i].x), y: Math.round(routed[i].y) };
    const b = { x: Math.round(routed[i + 1].x), y: Math.round(routed[i + 1].y) };
    if (dist(a, b) < 30) continue;

    const k1 = `${type}:${Math.round(a.x / 20)},${Math.round(a.y / 20)}-${Math.round(b.x / 20)},${Math.round(b.y / 20)}`;
    const k2 = `${type}:${Math.round(b.x / 20)},${Math.round(b.y / 20)}-${Math.round(a.x / 20)},${Math.round(a.y / 20)}`;
    if (seenKeys.has(k1) || seenKeys.has(k2)) continue;
    seenKeys.add(k1);

    runs.push({
      id: makeMepId('meprun'),
      type,
      start: a,
      end: b,
      autoGenerated: true,
    });
    addedLen += dist(a, b);
  }
  return addedLen;
}

function findAutoDbPlacement(project: FloorPlanProject): Point2D {
  const box = getPlotOuterBox(project);
  const mainDoor =
    project.openings.find((o) => o.type === 'door-main') ??
    project.openings.find((o) => !o.type.startsWith('window'));

  if (mainDoor) {
    const wall = project.walls.find((w) => w.id === mainDoor.wallId);
    if (wall) {
      const wallLen = Math.max(1, dist(wall.start, wall.end));
      const ux = (wall.end.x - wall.start.x) / wallLen;
      const uy = (wall.end.y - wall.start.y) / wallLen;
      const cx = wall.start.x + ux * wallLen * mainDoor.offsetRatio;
      const cy = wall.start.y + uy * wallLen * mainDoor.offsetRatio;
      // Offset sideways along the entrance wall clear of the door leaf, then inward
      const sideShift = mainDoor.widthMm / 2 + 320;
      const sideCandA = { x: cx + ux * sideShift, y: cy + uy * sideShift };
      const sideCandB = { x: cx - ux * sideShift, y: cy - uy * sideShift };
      const plotCenter = {
        x: (box.minX + box.maxX) / 2,
        y: (box.minY + box.maxY) / 2,
      };
      const anchor =
        dist(sideCandA, plotCenter) <= dist(sideCandB, plotCenter)
          ? sideCandA
          : sideCandB;
      const dirToCenter = {
        x: plotCenter.x - anchor.x,
        y: plotCenter.y - anchor.y,
      };
      const len = Math.max(1, Math.hypot(dirToCenter.x, dirToCenter.y));
      return {
        x: Math.round(anchor.x + (dirToCenter.x / len) * 320),
        y: Math.round(anchor.y + (dirToCenter.y / len) * 320),
      };
    }
  }

  return {
    x: Math.round(box.minX + 650),
    y: Math.round(box.minY + 650),
  };
}

/**
 * Automatically wires all user-placed switchboards (including multiple switchboards
 * in the same room) to a Main Distribution Board (DB/MCB) and connects room
 * ceiling lights, AC units, and 16A sockets via wall-hugging orthogonal conduits.
 */
export function autoRouteElectrical(
  project: FloorPlanProject
): MepAutoRouteResult {
  const existingItems = project.mepItems ?? [];
  const existingRuns = project.mepRuns ?? [];
  const warnings: string[] = [];

  // Preserve all non-DB items, manual DBs, and manual/plumbing runs
  const keptItems = existingItems.filter(
    (m) => !(m.autoGenerated && m.type === 'distribution-board')
  );
  const keptRuns = existingRuns.filter(
    (r) => !(r.autoGenerated && r.type === 'electrical-conduit')
  );

  const switchboards = keptItems.filter((m) => m.type === 'switchboard');
  const loads = keptItems.filter(
    (m) =>
      m.type === 'ceiling-light' ||
      m.type === 'ac-unit' ||
      m.type === 'power-socket'
  );

  if (switchboards.length === 0 && loads.length === 0) {
    return {
      mepItems: keptItems,
      mepRuns: keptRuns,
      stats: {
        switchboardsConnected: 0,
        roomsWired: 0,
        fixturesConnected: 0,
        dbCreated: false,
        shaftsPlaced: 0,
        wetRoomsRouted: 0,
        totalAddedLengthMm: 0,
        internalWetRooms: [],
      },
      warnings: [
        'Place at least one Switchboard (SB) in any room, then run Auto-Wire.',
      ],
    };
  }

  let dbItem = keptItems.find((m) => m.type === 'distribution-board');
  let dbCreated = false;
  if (!dbItem) {
    const dbPos = findAutoDbPlacement(project);
    dbItem = {
      id: makeMepId('mep'),
      type: 'distribution-board',
      system: 'electrical',
      x: dbPos.x,
      y: dbPos.y,
      label: 'Main DB / MCB',
      autoGenerated: true,
    };
    keptItems.push(dbItem);
    dbCreated = true;
  }

  const newRuns: MepRun[] = [];
  const seenKeys = new Set<string>();
  let totalAddedLengthMm = 0;

  // Group switchboards and loads by enclosing RoomZone (or '__open__')
  const sbByRoom = new Map<string, MepItem[]>();
  const loadsByRoom = new Map<string, MepItem[]>();

  for (const sb of switchboards) {
    const rm = findEnclosingRoom({ x: sb.x, y: sb.y }, project.rooms);
    const key = rm ? rm.id : '__open__';
    const arr = sbByRoom.get(key) ?? [];
    arr.push(sb);
    sbByRoom.set(key, arr);
  }

  for (const ld of loads) {
    const rm = findEnclosingRoom({ x: ld.x, y: ld.y }, project.rooms);
    const key = rm ? rm.id : '__open__';
    const arr = loadsByRoom.get(key) ?? [];
    arr.push(ld);
    loadsByRoom.set(key, arr);
  }

  let switchboardsConnected = 0;
  let fixturesConnected = 0;
  let roomsWired = 0;

  // Wire every room that has >= 1 switchboard (supports 2+ switchboards per room cleanly)
  for (const [roomKey, roomSBs] of sbByRoom.entries()) {
    if (roomSBs.length === 0) continue;
    roomsWired += 1;

    // Pick primary switchboard closest to Main DB
    const sorted = [...roomSBs].sort(
      (a, b) =>
        dist({ x: a.x, y: a.y }, { x: dbItem!.x, y: dbItem!.y }) -
        dist({ x: b.x, y: b.y }, { x: dbItem!.x, y: dbItem!.y })
    );

    const primary = sorted[0];
    const mainPath = routeOrthogonalWallHugging(
      { x: dbItem.x, y: dbItem.y },
      { x: primary.x, y: primary.y },
      project
    );
    totalAddedLengthMm += appendPolylineAsRuns(
      mainPath,
      'electrical-conduit',
      newRuns,
      seenKeys
    );
    switchboardsConnected += 1;

    // Chain any additional switchboards in the same room via Minimum Spanning Tree
    const wired: MepItem[] = [primary];
    const remaining = sorted.slice(1);
    while (remaining.length > 0) {
      let bestPair: { from: MepItem; toIdx: number; d: number } | null = null;
      for (let i = 0; i < remaining.length; i++) {
        for (const w of wired) {
          const d = dist(
            { x: w.x, y: w.y },
            { x: remaining[i].x, y: remaining[i].y }
          );
          if (!bestPair || d < bestPair.d) {
            bestPair = { from: w, toIdx: i, d };
          }
        }
      }
      if (!bestPair) break;
      const nextSb = remaining.splice(bestPair.toIdx, 1)[0];
      const chainPath = routeOrthogonalWallHugging(
        { x: bestPair.from.x, y: bestPair.from.y },
        { x: nextSb.x, y: nextSb.y },
        project
      );
      totalAddedLengthMm += appendPolylineAsRuns(
        chainPath,
        'electrical-conduit',
        newRuns,
        seenKeys
      );
      wired.push(nextSb);
      switchboardsConnected += 1;
    }

    // Wire room lights / ACs / power sockets to their nearest switchboard in that room
    const roomLoads = loadsByRoom.get(roomKey) ?? [];
    for (const ld of roomLoads) {
      let nearestSb = wired[0];
      let bestD = Infinity;
      for (const w of wired) {
        const d = dist({ x: w.x, y: w.y }, { x: ld.x, y: ld.y });
        if (d < bestD) {
          bestD = d;
          nearestSb = w;
        }
      }
      const branchPath = routeOrthogonalWallHugging(
        { x: nearestSb.x, y: nearestSb.y },
        { x: ld.x, y: ld.y },
        project
      );
      totalAddedLengthMm += appendPolylineAsRuns(
        branchPath,
        'electrical-conduit',
        newRuns,
        seenKeys
      );
      fixturesConnected += 1;
    }
  }

  // Handle loads in rooms without any switchboard
  for (const [roomKey, roomLoads] of loadsByRoom.entries()) {
    if (sbByRoom.has(roomKey) || roomLoads.length === 0) continue;
    const roomObj = project.rooms.find((r) => r.id === roomKey);
    if (roomObj) {
      warnings.push(
        `${roomObj.name} has electrical fixtures without a Switchboard — routed from nearest feed. Place an SB inside ${roomObj.name} for dedicated switching.`
      );
    }
    const candidates = switchboards.length > 0 ? switchboards : [dbItem];
    for (const ld of roomLoads) {
      let nearest = candidates[0];
      let bestD = Infinity;
      for (const c of candidates) {
        const d = dist({ x: c.x, y: c.y }, { x: ld.x, y: ld.y });
        if (d < bestD) {
          bestD = d;
          nearest = c;
        }
      }
      const path = routeOrthogonalWallHugging(
        { x: nearest.x, y: nearest.y },
        { x: ld.x, y: ld.y },
        project
      );
      totalAddedLengthMm += appendPolylineAsRuns(
        path,
        'electrical-conduit',
        newRuns,
        seenKeys
      );
      fixturesConnected += 1;
    }
  }

  return {
    mepItems: keptItems,
    mepRuns: [...keptRuns, ...newRuns],
    stats: {
      switchboardsConnected,
      roomsWired,
      fixturesConnected,
      dbCreated,
      shaftsPlaced: 0,
      wetRoomsRouted: 0,
      totalAddedLengthMm,
      internalWetRooms: [],
    },
    warnings,
  };
}

function isWetFurnitureItem(f: FurnitureItem): boolean {
  const id = f.catalogId.toLowerCase();
  if (f.category === 'bathroom') return true;
  if (
    id.includes('toilet') ||
    id.includes('vanity') ||
    id.includes('bath') ||
    id.includes('shower') ||
    id.includes('sink')
  ) {
    return true;
  }
  if (
    id.startsWith('kitchen-cabinet') ||
    id === 'kitchen-counter' ||
    id === 'kitchen-double-sink'
  ) {
    return f.cabinetSinkType !== 'none';
  }
  if (
    (id === 'kitchen-open-slab' || id === 'kitchen-island') &&
    (f.cabinetSinkType === 'single' || f.cabinetSinkType === 'double')
  ) {
    return true;
  }
  return false;
}

/**
 * Automatically arranges plumbing water supply and exterior drainage lines:
 * snaps/places exterior drain shafts on the nearest outer boundary wall for
 * washrooms & kitchens so waste pipes exit straight outside the building envelope
 * instead of cutting beneath living/bedroom interiors.
 */
export function autoRoutePlumbing(
  project: FloorPlanProject
): MepAutoRouteResult {
  const existingItems = project.mepItems ?? [];
  const existingRuns = project.mepRuns ?? [];
  const warnings: string[] = [];

  const keptItems = existingItems.filter(
    (m) => !(m.autoGenerated && m.type === 'drain-shaft')
  );
  const keptRuns = existingRuns.filter(
    (r) =>
      !(
        r.autoGenerated &&
        (r.type === 'water-supply' || r.type === 'drainage')
      )
  );

  const box = getPlotOuterBox(project);
  const wetPoints = keptItems.filter(
    (m) => m.type === 'water-point' || m.type === 'geyser'
  );
  const wetFurniture = project.furniture.filter(isWetFurnitureItem);

  // Identify wet rooms (bathroom, kitchen, or any room with plumbing fixtures)
  const wetRoomMap = new Map<string, RoomZone>();
  for (const r of project.rooms) {
    if (r.type === 'bathroom' || r.type === 'kitchen') {
      wetRoomMap.set(r.id, r);
    }
  }
  for (const m of wetPoints) {
    const rm = findEnclosingRoom({ x: m.x, y: m.y }, project.rooms);
    if (rm) wetRoomMap.set(rm.id, rm);
  }
  for (const f of wetFurniture) {
    const rm = findEnclosingRoom({ x: f.x, y: f.y }, project.rooms);
    if (rm) wetRoomMap.set(rm.id, rm);
  }

  if (wetRoomMap.size === 0 && wetPoints.length === 0 && wetFurniture.length === 0) {
    return {
      mepItems: keptItems,
      mepRuns: keptRuns,
      stats: {
        switchboardsConnected: 0,
        roomsWired: 0,
        fixturesConnected: 0,
        dbCreated: false,
        shaftsPlaced: 0,
        wetRoomsRouted: 0,
        totalAddedLengthMm: 0,
        internalWetRooms: [],
      },
      warnings: [
        'Add a Bathroom/Kitchen room or Water/Geyser points to auto-route exterior plumbing.',
      ],
    };
  }

  // Living / sleeping rooms that drainage lines should avoid crossing if possible
  const avoidRoomIds = new Set<string>(
    project.rooms
      .filter(
        (r) =>
          r.type === 'living' ||
          r.type === 'bedroom' ||
          r.type === 'dining' ||
          r.type === 'study'
      )
      .map((r) => r.id)
  );

  const shafts: MepItem[] = keptItems.filter((m) => m.type === 'drain-shaft');
  let shaftsPlaced = 0;
  let wetRoomsRouted = 0;
  let fixturesConnected = 0;
  let totalAddedLengthMm = 0;
  const internalWetRooms: string[] = [];

  const newRuns: MepRun[] = [];
  const seenKeys = new Set<string>();

  const findOrCreateExteriorShaft = (
    anchor: Point2D,
    room: RoomZone | null
  ): { shaft: MepItem; isInternal: boolean } => {
    const checkPts = room && room.polygon.length >= 3 ? room.polygon : [anchor];
    let minDLeft = Infinity;
    let minDRight = Infinity;
    let minDTop = Infinity;
    let minDBottom = Infinity;
    for (const p of checkPts) {
      minDLeft = Math.min(minDLeft, Math.abs(p.x - box.minX));
      minDRight = Math.min(minDRight, Math.abs(box.maxX - p.x));
      minDTop = Math.min(minDTop, Math.abs(p.y - box.minY));
      minDBottom = Math.min(minDBottom, Math.abs(box.maxY - p.y));
    }

    const candidates: Array<{
      edge: 'left' | 'right' | 'top' | 'bottom';
      edgeDist: number;
      pt: Point2D;
    }> = [
      {
        edge: 'left',
        edgeDist: minDLeft,
        pt: { x: box.minX - 280, y: Math.max(box.minY + 300, Math.min(box.maxY - 300, anchor.y)) },
      },
      {
        edge: 'right',
        edgeDist: minDRight,
        pt: { x: box.maxX + 280, y: Math.max(box.minY + 300, Math.min(box.maxY - 300, anchor.y)) },
      },
      {
        edge: 'top',
        edgeDist: minDTop,
        pt: { x: Math.max(box.minX + 300, Math.min(box.maxX - 300, anchor.x)), y: box.minY - 280 },
      },
      {
        edge: 'bottom',
        edgeDist: minDBottom,
        pt: { x: Math.max(box.minX + 300, Math.min(box.maxX - 300, anchor.x)), y: box.maxY + 280 },
      },
    ];
    candidates.sort((a, b) => a.edgeDist - b.edgeDist);
    const chosen = candidates[0];
    const isInternal = chosen.edgeDist > 580;

    // Reuse an existing shaft within 2.4 m along the exterior so adjacent wet rooms share stacks
    const nearbyShaft = shafts.find(
      (s) => dist({ x: s.x, y: s.y }, chosen.pt) <= 2400
    );
    if (nearbyShaft) {
      return { shaft: nearbyShaft, isInternal };
    }

    const createdShaft: MepItem = {
      id: makeMepId('mep'),
      type: 'drain-shaft',
      system: 'plumbing',
      x: Math.round(chosen.pt.x),
      y: Math.round(chosen.pt.y),
      label: 'Exterior Drain Shaft',
      autoGenerated: true,
    };
    shafts.push(createdShaft);
    keptItems.push(createdShaft);
    shaftsPlaced += 1;
    return { shaft: createdShaft, isInternal };
  };

  // Route each wet room's fixtures straight out to its exterior shaft
  for (const room of wetRoomMap.values()) {
    wetRoomsRouted += 1;
    const roomMepPts = wetPoints.filter((m) =>
      pointInPolygon({ x: m.x, y: m.y }, room.polygon)
    );
    const roomFurnPts = wetFurniture.filter((f) =>
      pointInPolygon({ x: f.x, y: f.y }, room.polygon)
    );

    const fixtureTargets: Point2D[] = [
      ...roomMepPts.map((m) => ({ x: m.x, y: m.y })),
      ...roomFurnPts.map((f) => ({ x: f.x, y: f.y })),
    ];
    if (fixtureTargets.length === 0) {
      fixtureTargets.push(room.center);
    }

    const centroid: Point2D = {
      x:
        fixtureTargets.reduce((s, p) => s + p.x, 0) /
        Math.max(1, fixtureTargets.length),
      y:
        fixtureTargets.reduce((s, p) => s + p.y, 0) /
        Math.max(1, fixtureTargets.length),
    };

    const { shaft, isInternal } = findOrCreateExteriorShaft(centroid, room);
    if (isInternal) {
      internalWetRooms.push(room.name);
      warnings.push(
        `${room.name} does not touch an outer wall — drainage exits via nearest exterior shaft, but moving wet rooms to outer walls avoids pipes beneath living spaces.`
      );
    }

    for (const fx of fixtureTargets) {
      const drainPath = routeOrthogonalWallHugging(
        fx,
        { x: shaft.x, y: shaft.y },
        project,
        { allowExteriorPerimeter: true, avoidRoomIds }
      );
      totalAddedLengthMm += appendPolylineAsRuns(
        drainPath,
        'drainage',
        newRuns,
        seenKeys,
        0
      );

      // Parallel fresh-water supply line offset slightly so supply & drain stay readable
      const supplyPath = routeOrthogonalWallHugging(
        { x: shaft.x, y: shaft.y },
        fx,
        project,
        { allowExteriorPerimeter: true, avoidRoomIds }
      );
      totalAddedLengthMm += appendPolylineAsRuns(
        supplyPath,
        'water-supply',
        newRuns,
        seenKeys,
        110
      );
      fixturesConnected += 1;
    }
  }

  // Handle any wet points placed outside detected wet rooms
  for (const m of wetPoints) {
    const rm = findEnclosingRoom({ x: m.x, y: m.y }, project.rooms);
    if (rm && wetRoomMap.has(rm.id)) continue;

    const { shaft } = findOrCreateExteriorShaft({ x: m.x, y: m.y }, rm);
    const drainPath = routeOrthogonalWallHugging(
      { x: m.x, y: m.y },
      { x: shaft.x, y: shaft.y },
      project,
      { allowExteriorPerimeter: true, avoidRoomIds }
    );
    totalAddedLengthMm += appendPolylineAsRuns(
      drainPath,
      'drainage',
      newRuns,
      seenKeys
    );
    const supplyPath = routeOrthogonalWallHugging(
      { x: shaft.x, y: shaft.y },
      { x: m.x, y: m.y },
      project,
      { allowExteriorPerimeter: true, avoidRoomIds }
    );
    totalAddedLengthMm += appendPolylineAsRuns(
      supplyPath,
      'water-supply',
      newRuns,
      seenKeys,
      110
    );
    fixturesConnected += 1;
  }

  // Connect exterior drain shafts along the building perimeter toward the front road outlet
  if (shafts.length >= 1) {
    const compass = getCompassMapping(
      project.config.facing,
      project.config.orientationMode
    );
    const fe = compass.frontEdge;
    const roadOutlet: Point2D =
      fe === 'bottom'
        ? { x: (box.minX + box.maxX) / 2, y: box.maxY + 320 }
        : fe === 'top'
          ? { x: (box.minX + box.maxX) / 2, y: box.minY - 320 }
          : fe === 'right'
            ? { x: box.maxX + 320, y: (box.minY + box.maxY) / 2 }
            : { x: box.minX - 320, y: (box.minY + box.maxY) / 2 };

    // Chain exterior shafts in order of distance to the front road outlet
    const sortedShafts = [...shafts].sort(
      (a, b) =>
        dist({ x: a.x, y: a.y }, roadOutlet) -
        dist({ x: b.x, y: b.y }, roadOutlet)
    );

    const interiorAvoidAll = new Set<string>(project.rooms.map((r) => r.id));
    for (let i = 0; i < sortedShafts.length; i++) {
      const from = { x: sortedShafts[i].x, y: sortedShafts[i].y };
      const to =
        i === 0
          ? roadOutlet
          : { x: sortedShafts[i - 1].x, y: sortedShafts[i - 1].y };
      if (dist(from, to) >= 120) {
        const extPath = routeOrthogonalWallHugging(from, to, project, {
          allowExteriorPerimeter: true,
          avoidRoomIds: interiorAvoidAll,
        });
        totalAddedLengthMm += appendPolylineAsRuns(
          extPath,
          'drainage',
          newRuns,
          seenKeys
        );
      }
    }
  }

  return {
    mepItems: keptItems,
    mepRuns: [...keptRuns, ...newRuns],
    stats: {
      switchboardsConnected: 0,
      roomsWired: 0,
      fixturesConnected,
      dbCreated: false,
      shaftsPlaced,
      wetRoomsRouted,
      totalAddedLengthMm,
      internalWetRooms,
    },
    warnings,
  };
}
