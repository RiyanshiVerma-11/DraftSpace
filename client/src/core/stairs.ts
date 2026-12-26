import type {
  FurnitureItem,
  FurnitureMaterialId,
  Point2D,
} from '../types/floorplan.ts';
import {
  add,
  cross,
  dist,
  dot,
  lineLineIntersection,
  normalize,
  scale,
  sub,
} from './geometry.ts';

export interface StairFlightSpec {
  center: Point2D;
  widthMm: number;
  runLengthMm: number;
  climbDir: Point2D;
  rotationDeg: number;
  baseElevMm: number;
  topElevMm: number;
  stepCount: number;
}

export interface StairLandingSpec {
  center: Point2D;
  widthMm: number;
  depthMm: number;
  rotationDeg: number;
  elevMm: number;
}

export interface ResolvedStairAssembly {
  sourceIds: string[];
  kind: 'straight' | 'l-shape' | 'u-shape' | 'joined';
  flights: StairFlightSpec[];
  landings: StairLandingSpec[];
  walkPath: Point2D[];
  materialId?: FurnitureMaterialId;
}

export interface StairSnapResult {
  x: number;
  y: number;
  snappedToId: string;
  kind: 'l-turn' | 'u-turn' | 'inline';
  guidePt: Point2D;
}

export type AdjacentStairMatch =
  | {
      status: 'joined';
      partner: FurnitureItem;
      kind: 'l-shape' | 'u-shape' | 'inline';
      canMergeToCompound: boolean;
    }
  | {
      status: 'nearby';
      partner: FurnitureItem;
      suggestedKind: 'l-shape' | 'u-shape' | 'inline';
    };

export function isStairItem(item: Pick<FurnitureItem, 'catalogId'>): boolean {
  return item.catalogId.startsWith('stairs');
}

export function clampStairFlightWidth(item: FurnitureItem): number {
  const maxAllowed =
    item.catalogId === 'stairs-u'
      ? Math.max(400, item.widthMm * 0.48)
      : Math.max(450, Math.min(item.widthMm, item.depthMm) * 0.65);
  const raw = item.stairFlightWidthMm ?? (item.catalogId === 'stairs-u' ? Math.min(1000, item.widthMm * 0.45) : Math.min(1067, Math.min(item.widthMm, item.depthMm) * 0.45));
  return Math.max(400, Math.min(maxAllowed, raw));
}

export function getStairFrame(item: Pick<FurnitureItem, 'x' | 'y' | 'widthMm' | 'depthMm' | 'rotationDeg'>) {
  const rad = (item.rotationDeg * Math.PI) / 180;
  // Local (0, -1) climbs UP in 2D screen space; rotated CW by rad:
  const climb: Point2D = { x: Math.sin(rad), y: -Math.cos(rad) };
  // Local (+1, 0) rotated CW by rad:
  const right: Point2D = { x: Math.cos(rad), y: Math.sin(rad) };
  const center: Point2D = { x: item.x, y: item.y };
  const entry = sub(center, scale(climb, item.depthMm / 2));
  const exit = add(center, scale(climb, item.depthMm / 2));
  return { center, climb, right, entry, exit };
}

function degFromClimbDir(climb: Point2D): number {
  const deg = (Math.atan2(climb.x, -climb.y) * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}

function localToWorld(
  item: Pick<FurnitureItem, 'x' | 'y' | 'rotationDeg'>,
  localPt: Point2D
): Point2D {
  const rad = (item.rotationDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return {
    x: item.x + localPt.x * c - localPt.y * s,
    y: item.y + localPt.x * s + localPt.y * c,
  };
}

function localDirToWorld(rotationDeg: number, localDir: Point2D): Point2D {
  const rad = (rotationDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return normalize({
    x: localDir.x * c - localDir.y * s,
    y: localDir.x * s + localDir.y * c,
  });
}

function computeStepCount(runLengthMm: number): number {
  return Math.max(2, Math.round(runLengthMm / 260));
}

/**
 * Builds world-space flights, landings, and walk path for a single stair item
 * (`stairs-straight`, `stairs-l`, or `stairs-u`).
 */
export function buildCompoundStairAssembly(
  item: FurnitureItem
): ResolvedStairAssembly {
  const totalH = Math.max(400, item.heightMm);
  const rot = item.rotationDeg;

  if (item.catalogId === 'stairs-l') {
    const W = Math.max(900, item.widthMm);
    const D = Math.max(900, item.depthMm);
    const fw = clampStairFlightWidth(item);
    const turn = item.stairTurn ?? 'right';
    const signX = turn === 'right' ? 1 : -1;

    const run1 = Math.max(250, D - fw);
    const run2 = Math.max(250, W - fw);
    const ratio1 = run1 / (run1 + run2);
    const midElev = totalH * ratio1;

    // Local coordinates before rotation (for turn === 'right': leg 1 on left climbing -Y, turn +X)
    const landLocal: Point2D = {
      x: signX * (-W / 2 + fw / 2),
      y: -D / 2 + fw / 2,
    };
    const f1Local: Point2D = {
      x: signX * (-W / 2 + fw / 2),
      y: fw / 2,
    };
    const f2Local: Point2D = {
      x: signX * (fw / 2),
      y: -D / 2 + fw / 2,
    };

    const dir1 = localDirToWorld(rot, { x: 0, y: -1 });
    const dir2 = localDirToWorld(rot, { x: signX, y: 0 });
    const c1 = localToWorld(item, f1Local);
    const c2 = localToWorld(item, f2Local);
    const cLand = localToWorld(item, landLocal);

    const pEntry1 = sub(c1, scale(dir1, run1 / 2));
    const pExit2 = add(c2, scale(dir2, run2 / 2));

    if (item.stairReverse) {
      const ratioRev = run2 / (run1 + run2);
      const midRev = totalH * ratioRev;
      const revDir2 = scale(dir2, -1);
      const revDir1 = scale(dir1, -1);
      return {
        sourceIds: [item.id],
        kind: 'l-shape',
        flights: [
          {
            center: c2,
            widthMm: fw,
            runLengthMm: run2,
            climbDir: revDir2,
            rotationDeg: degFromClimbDir(revDir2),
            baseElevMm: 0,
            topElevMm: midRev,
            stepCount: computeStepCount(run2),
          },
          {
            center: c1,
            widthMm: fw,
            runLengthMm: run1,
            climbDir: revDir1,
            rotationDeg: degFromClimbDir(revDir1),
            baseElevMm: midRev,
            topElevMm: totalH,
            stepCount: computeStepCount(run1),
          },
        ],
        landings: [
          {
            center: cLand,
            widthMm: fw,
            depthMm: fw,
            rotationDeg: rot,
            elevMm: midRev,
          },
        ],
        walkPath: [pExit2, cLand, pEntry1],
        materialId: item.materialId,
      };
    }

    return {
      sourceIds: [item.id],
      kind: 'l-shape',
      flights: [
        {
          center: c1,
          widthMm: fw,
          runLengthMm: run1,
          climbDir: dir1,
          rotationDeg: degFromClimbDir(dir1),
          baseElevMm: 0,
          topElevMm: midElev,
          stepCount: computeStepCount(run1),
        },
        {
          center: c2,
          widthMm: fw,
          runLengthMm: run2,
          climbDir: dir2,
          rotationDeg: degFromClimbDir(dir2),
          baseElevMm: midElev,
          topElevMm: totalH,
          stepCount: computeStepCount(run2),
        },
      ],
      landings: [
        {
          center: cLand,
          widthMm: fw,
          depthMm: fw,
          rotationDeg: rot,
          elevMm: midElev,
        },
      ],
      walkPath: [pEntry1, cLand, pExit2],
      materialId: item.materialId,
    };
  }

  if (item.catalogId === 'stairs-u') {
    const W = Math.max(1000, item.widthMm);
    const D = Math.max(1200, item.depthMm);
    const fw = clampStairFlightWidth(item);
    const landingD = Math.max(450, Math.min(fw, D * 0.45));
    const runLen = Math.max(300, D - landingD);
    const turn = item.stairTurn ?? 'right';
    const signX = turn === 'right' ? 1 : -1;

    const landLocal: Point2D = { x: 0, y: -D / 2 + landingD / 2 };
    const f1Local: Point2D = { x: signX * (-W / 2 + fw / 2), y: landingD / 2 };
    const f2Local: Point2D = { x: signX * (W / 2 - fw / 2), y: landingD / 2 };

    const dirUp = localDirToWorld(rot, { x: 0, y: -1 });
    const dirDown = localDirToWorld(rot, { x: 0, y: 1 });
    const c1 = localToWorld(item, f1Local);
    const c2 = localToWorld(item, f2Local);
    const cLand = localToWorld(item, landLocal);

    const pEntry1 = sub(c1, scale(dirUp, runLen / 2));
    const pTurn1 = add(c1, scale(dirUp, runLen / 2 + landingD / 2));
    const pTurn2 = sub(c2, scale(dirDown, runLen / 2 + landingD / 2));
    const pExit2 = add(c2, scale(dirDown, runLen / 2));

    const midElev = totalH * 0.5;

    if (item.stairReverse) {
      return {
        sourceIds: [item.id],
        kind: 'u-shape',
        flights: [
          {
            center: c2,
            widthMm: fw,
            runLengthMm: runLen,
            climbDir: dirUp,
            rotationDeg: degFromClimbDir(dirUp),
            baseElevMm: 0,
            topElevMm: midElev,
            stepCount: computeStepCount(runLen),
          },
          {
            center: c1,
            widthMm: fw,
            runLengthMm: runLen,
            climbDir: dirDown,
            rotationDeg: degFromClimbDir(dirDown),
            baseElevMm: midElev,
            topElevMm: totalH,
            stepCount: computeStepCount(runLen),
          },
        ],
        landings: [
          {
            center: cLand,
            widthMm: W,
            depthMm: landingD,
            rotationDeg: rot,
            elevMm: midElev,
          },
        ],
        walkPath: [pExit2, pTurn2, pTurn1, pEntry1],
        materialId: item.materialId,
      };
    }

    return {
      sourceIds: [item.id],
      kind: 'u-shape',
      flights: [
        {
          center: c1,
          widthMm: fw,
          runLengthMm: runLen,
          climbDir: dirUp,
          rotationDeg: degFromClimbDir(dirUp),
          baseElevMm: 0,
          topElevMm: midElev,
          stepCount: computeStepCount(runLen),
        },
        {
          center: c2,
          widthMm: fw,
          runLengthMm: runLen,
          climbDir: dirDown,
          rotationDeg: degFromClimbDir(dirDown),
          baseElevMm: midElev,
          topElevMm: totalH,
          stepCount: computeStepCount(runLen),
        },
      ],
      landings: [
        {
          center: cLand,
          widthMm: W,
          depthMm: landingD,
          rotationDeg: rot,
          elevMm: midElev,
        },
      ],
      walkPath: [pEntry1, pTurn1, pTurn2, pExit2],
      materialId: item.materialId,
    };
  }

  // Default: stairs-straight
  const frame = getStairFrame(item);
  const climbDir = item.stairReverse ? scale(frame.climb, -1) : frame.climb;
  const startPt = sub(frame.center, scale(climbDir, item.depthMm / 2));
  const endPt = add(frame.center, scale(climbDir, item.depthMm / 2));

  return {
    sourceIds: [item.id],
    kind: 'straight',
    flights: [
      {
        center: frame.center,
        widthMm: item.widthMm,
        runLengthMm: item.depthMm,
        climbDir,
        rotationDeg: degFromClimbDir(climbDir),
        baseElevMm: 0,
        topElevMm: totalH,
        stepCount: computeStepCount(item.depthMm),
      },
    ],
    landings: [],
    walkPath: [startPt, endPt],
    materialId: item.materialId,
  };
}

interface PairJoinSolution {
  kind: 'l-shape' | 'u-shape' | 'inline';
  aTrimStartT: number; // along a.climb relative to a.center (usually -a.depthMm/2)
  aTrimEndT: number;   // along a.climb relative to a.center
  bTrimStartS: number; // along b.climb relative to b.center
  bTrimEndS: number;   // along b.climb relative to b.center (usually +b.depthMm/2)
  landing: Omit<StairLandingSpec, 'elevMm'> | null;
  score: number;
}

function getEffectiveClimbFrame(item: FurnitureItem) {
  const f = getStairFrame(item);
  if (!item.stairReverse) return f;
  return {
    center: f.center,
    climb: scale(f.climb, -1),
    right: scale(f.right, -1),
    entry: f.exit,
    exit: f.entry,
  };
}

/**
 * Checks whether straight flight `a` cleanly feeds into straight flight `b` (`a -> b`)
 * via a 90° L-turn, 180° U-turn, or 0° inline continuation.
 */
function detectDirectedStraightJoin(
  a: FurnitureItem,
  b: FurnitureItem
): PairJoinSolution | null {
  const fa = getEffectiveClimbFrame(a);
  const fb = getEffectiveClimbFrame(b);
  const alignDot = dot(fa.climb, fb.climb);

  // 1. 90° L-turn connection
  if (Math.abs(alignDot) < 0.25) {
    const lCenter = lineLineIntersection(fa.center, fa.climb, fb.center, fb.climb);
    if (!lCenter) return null;

    const sinAng = Math.max(0.7, Math.abs(cross(fa.climb, fb.climb)));
    const halfAlongA = b.widthMm / 2 / sinAng;
    const halfAlongB = a.widthMm / 2 / sinAng;

    const tCenter = dot(sub(lCenter, fa.center), fa.climb);
    const tLStart = tCenter - halfAlongA;
    const tLEnd = tCenter + halfAlongA;

    const sCenter = dot(sub(lCenter, fb.center), fb.climb);
    const sLStart = sCenter - halfAlongB;
    const sLEnd = sCenter + halfAlongB;

    const aEntryT = -a.depthMm / 2;
    const aExitT = a.depthMm / 2;
    const bEntryS = -b.depthMm / 2;
    const bExitS = b.depthMm / 2;

    if (tLStart - aEntryT < 200) return null;
    if (bExitS - sLEnd < 200) return null;
    if (aExitT < tLStart - 350 || aExitT > tLEnd + 350) return null;
    if (bEntryS > sLEnd + 350 || bEntryS < sLStart - 350) return null;

    const score =
      Math.min(Math.abs(aExitT - tLStart), Math.abs(aExitT - tLEnd)) +
      Math.min(Math.abs(bEntryS - sLEnd), Math.abs(bEntryS - sLStart));

    return {
      kind: 'l-shape',
      aTrimStartT: aEntryT,
      aTrimEndT: tLStart,
      bTrimStartS: sLEnd,
      bTrimEndS: bExitS,
      landing: {
        center: lCenter,
        widthMm: b.widthMm,
        depthMm: a.widthMm,
        rotationDeg: degFromClimbDir(fb.climb),
      },
      score,
    };
  }

  // 2. 180° Dog-leg / U-turn connection (parallel side-by-side flights going opposite ways)
  if (alignDot < -0.85) {
    const latOffsetSigned = dot(sub(fb.center, fa.center), fa.right);
    const latGap = Math.abs(latOffsetSigned) - (a.widthMm + b.widthMm) / 2;
    if (latGap < -200 || latGap > 600) return null;

    const bEntryProjOnA = dot(sub(fb.entry, fa.center), fa.climb);
    const aExitProjOnA = a.depthMm / 2;
    const axialDiff = Math.abs(bEntryProjOnA - aExitProjOnA);
    if (axialDiff > 450) return null;

    const peakT = Math.max(aExitProjOnA, bEntryProjOnA);
    const landDepth = Math.max(
      450,
      Math.min(a.widthMm, b.widthMm, a.depthMm * 0.45, b.depthMm * 0.45)
    );
    const aEndT = peakT - landDepth;
    if (aEndT - -a.depthMm / 2 < 250) return null;

    const aEndWorld = add(fa.center, scale(fa.climb, aEndT));
    const bStartS = dot(sub(aEndWorld, fb.center), fb.climb);
    if (b.depthMm / 2 - bStartS < 250) return null;

    const dirRightSign = latOffsetSigned >= 0 ? 1 : -1;
    const leftEdgeA = -a.widthMm / 2;
    const rightEdgeA = a.widthMm / 2;
    const bCenterLat = latOffsetSigned;
    const minLat = Math.min(leftEdgeA, bCenterLat - b.widthMm / 2);
    const maxLat = Math.max(rightEdgeA, bCenterLat + b.widthMm / 2);
    const landWidth = maxLat - minLat;
    const landLatCenter = (minLat + maxLat) / 2;
    const landCenter = add(
      add(fa.center, scale(fa.right, landLatCenter)),
      scale(fa.climb, peakT - landDepth / 2)
    );
    void dirRightSign;

    return {
      kind: 'u-shape',
      aTrimStartT: -a.depthMm / 2,
      aTrimEndT: aEndT,
      bTrimStartS: bStartS,
      bTrimEndS: b.depthMm / 2,
      landing: {
        center: landCenter,
        widthMm: landWidth,
        depthMm: landDepth,
        rotationDeg: degFromClimbDir(fa.climb),
      },
      score: Math.max(0, latGap) + axialDiff,
    };
  }

  // 3. 0° Inline straight continuation (with or without intermediate landing)
  if (alignDot > 0.85) {
    const latOffset = Math.abs(dot(sub(fb.center, fa.center), fa.right));
    if (latOffset > Math.min(a.widthMm, b.widthMm) * 0.45) return null;

    const gap = dot(sub(fb.entry, fa.exit), fa.climb);
    if (gap < -300 || gap > 1500) return null;

    if (gap >= 80) {
      const landCenter = scale(add(fa.exit, fb.entry), 0.5);
      return {
        kind: 'inline',
        aTrimStartT: -a.depthMm / 2,
        aTrimEndT: a.depthMm / 2,
        bTrimStartS: -b.depthMm / 2,
        bTrimEndS: b.depthMm / 2,
        landing: {
          center: landCenter,
          widthMm: (a.widthMm + b.widthMm) / 2,
          depthMm: gap,
          rotationDeg: degFromClimbDir(fa.climb),
        },
        score: latOffset + gap * 0.25,
      };
    }

    // Touching or slightly overlapping inline flights -> trim smoothly at midpoint
    const midOverlap = gap / 2;
    return {
      kind: 'inline',
      aTrimStartT: -a.depthMm / 2,
      aTrimEndT: a.depthMm / 2 + midOverlap,
      bTrimStartS: -b.depthMm / 2 - midOverlap,
      bTrimEndS: b.depthMm / 2,
      landing: null,
      score: latOffset + Math.abs(gap),
    };
  }

  return null;
}

/**
 * Resolves all staircase items on a floor into unified staircase assemblies.
 * Automatically joins adjacent/overlapping `stairs-straight` flights into continuous
 * L-turn, U-turn, or inline multi-flight assemblies with shared landings and elevation chaining.
 */
export function resolveFloorStairAssemblies(
  furniture: FurnitureItem[]
): {
  assemblies: ResolvedStairAssembly[];
  consumedIds: Set<string>;
} {
  const stairs = furniture.filter(isStairItem);
  const consumedIds = new Set<string>(stairs.map((s) => s.id));
  const assemblies: ResolvedStairAssembly[] = [];

  const straight = stairs.filter((s) => s.catalogId === 'stairs-straight');
  const compound = stairs.filter((s) => s.catalogId !== 'stairs-straight');

  for (const item of compound) {
    assemblies.push(buildCompoundStairAssembly(item));
  }

  // Build directed connection graph among straight flights (best outgoing & best incoming)
  const outEdge = new Map<string, { target: FurnitureItem; sol: PairJoinSolution }>();
  const inEdge = new Map<string, { source: FurnitureItem; sol: PairJoinSolution }>();

  const candidates: Array<{
    from: FurnitureItem;
    to: FurnitureItem;
    sol: PairJoinSolution;
  }> = [];

  for (let i = 0; i < straight.length; i++) {
    for (let j = 0; j < straight.length; j++) {
      if (i === j) continue;
      const sol = detectDirectedStraightJoin(straight[i], straight[j]);
      if (sol) {
        candidates.push({ from: straight[i], to: straight[j], sol });
      }
    }
  }

  candidates.sort((x, y) => x.sol.score - y.sol.score);
  for (const c of candidates) {
    if (outEdge.has(c.from.id) || inEdge.has(c.to.id)) continue;
    // Prevent cycle A -> B -> A
    let cur: FurnitureItem | undefined = c.to;
    let cycles = false;
    const seen = new Set<string>([c.from.id]);
    while (cur && outEdge.has(cur.id)) {
      if (seen.has(cur.id)) {
        cycles = true;
        break;
      }
      seen.add(cur.id);
      cur = outEdge.get(cur.id)?.target;
    }
    if (cur && seen.has(cur.id)) cycles = true;
    if (cycles) continue;

    outEdge.set(c.from.id, { target: c.to, sol: c.sol });
    inEdge.set(c.to.id, { source: c.from, sol: c.sol });
  }

  const visited = new Set<string>();

  for (const s of straight) {
    if (visited.has(s.id)) continue;
    if (inEdge.has(s.id)) continue; // Start from chain heads

    const chain: FurnitureItem[] = [];
    const joins: PairJoinSolution[] = [];
    let cur: FurnitureItem | undefined = s;
    while (cur && !visited.has(cur.id)) {
      visited.add(cur.id);
      chain.push(cur);
      const next = outEdge.get(cur.id);
      if (next && !visited.has(next.target.id)) {
        joins.push(next.sol);
        cur = next.target;
      } else {
        cur = undefined;
      }
    }

    if (chain.length === 1) {
      assemblies.push(buildCompoundStairAssembly(chain[0]));
      continue;
    }

    // Build unified multi-flight assembly for the joined chain
    const totalHeightMm = Math.max(...chain.map((c) => c.heightMm), 400);
    const trimmedRanges: Array<{
      item: FurnitureItem;
      startT: number;
      endT: number;
    }> = chain.map((item) => ({
      item,
      startT: -item.depthMm / 2,
      endT: item.depthMm / 2,
    }));

    for (let k = 0; k < joins.length; k++) {
      const sol = joins[k];
      trimmedRanges[k].endT = sol.aTrimEndT;
      trimmedRanges[k + 1].startT = sol.bTrimStartS;
    }

    const totalRun = trimmedRanges.reduce(
      (sum, r) => sum + Math.max(200, r.endT - r.startT),
      0
    );

    const flights: StairFlightSpec[] = [];
    const landings: StairLandingSpec[] = [];
    const walkPath: Point2D[] = [];
    let accRun = 0;

    for (let k = 0; k < trimmedRanges.length; k++) {
      const { item, startT, endT } = trimmedRanges[k];
      const f = getEffectiveClimbFrame(item);
      const runLen = Math.max(200, endT - startT);
      const midT = (startT + endT) / 2;
      const center = add(f.center, scale(f.climb, midT));
      const baseElevMm = (accRun / totalRun) * totalHeightMm;
      accRun += runLen;
      const topElevMm = (accRun / totalRun) * totalHeightMm;

      flights.push({
        center,
        widthMm: item.widthMm,
        runLengthMm: runLen,
        climbDir: f.climb,
        rotationDeg: degFromClimbDir(f.climb),
        baseElevMm,
        topElevMm,
        stepCount: computeStepCount(runLen),
      });

      const fEntry = add(f.center, scale(f.climb, startT));
      const fExit = add(f.center, scale(f.climb, endT));
      if (k === 0) walkPath.push(fEntry);
      else if (walkPath.length === 0) walkPath.push(fEntry);

      if (k < joins.length) {
        const land = joins[k].landing;
        if (land) {
          landings.push({ ...land, elevMm: topElevMm });
          if (joins[k].kind === 'u-shape') {
            const nextF = getEffectiveClimbFrame(trimmedRanges[k + 1].item);
            const nextEntry = add(
              nextF.center,
              scale(nextF.climb, trimmedRanges[k + 1].startT)
            );
            const landMidA = add(fExit, scale(f.climb, land.depthMm / 2));
            const landMidB = sub(nextEntry, scale(nextF.climb, land.depthMm / 2));
            walkPath.push(landMidA, landMidB);
          } else {
            walkPath.push(land.center);
          }
        }
      } else {
        walkPath.push(fExit);
      }
    }

    const primaryKind: ResolvedStairAssembly['kind'] =
      joins.length === 1 && joins[0].kind !== 'inline'
        ? joins[0].kind
        : 'joined';

    assemblies.push({
      sourceIds: chain.map((c) => c.id),
      kind: primaryKind,
      flights,
      landings,
      walkPath,
      materialId: chain[0].materialId,
    });
  }

  // Fallback for any unvisited cycle nodes
  for (const s of straight) {
    if (!visited.has(s.id)) {
      assemblies.push(buildCompoundStairAssembly(s));
    }
  }

  return { assemblies, consumedIds };
}

function pointInOrientedBox(
  pt: Point2D,
  center: Point2D,
  widthMm: number,
  depthMm: number,
  rotationDeg: number,
  padMm = 40
): boolean {
  const rad = (-rotationDeg * Math.PI) / 180;
  const dx = pt.x - center.x;
  const dy = pt.y - center.y;
  const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
  const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
  return (
    Math.abs(lx) <= widthMm / 2 + padMm &&
    Math.abs(ly) <= depthMm / 2 + padMm
  );
}

/**
 * Accurately hit-tests single, L-shaped, and U-shaped staircases without matching
 * the empty interior cutout area of compound staircases.
 */
export function hitTestStairItem(pt: Point2D, item: FurnitureItem): boolean {
  if (item.catalogId === 'stairs-straight') {
    return pointInOrientedBox(
      pt,
      { x: item.x, y: item.y },
      item.widthMm,
      item.depthMm,
      item.rotationDeg,
      40
    );
  }
  const asm = buildCompoundStairAssembly(item);
  for (const f of asm.flights) {
    if (
      pointInOrientedBox(
        pt,
        f.center,
        f.widthMm,
        f.runLengthMm,
        f.rotationDeg,
        40
      )
    ) {
      return true;
    }
  }
  for (const l of asm.landings) {
    if (
      pointInOrientedBox(
        pt,
        l.center,
        l.widthMm,
        l.depthMm,
        l.rotationDeg,
        40
      )
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Snaps a straight staircase being dragged near another straight staircase
 * cleanly into L-turn, U-turn, or inline alignment.
 */
export function snapStaircaseDuringDrag(
  movingItem: FurnitureItem,
  otherFurniture: FurnitureItem[],
  snapTolMm = 260
): StairSnapResult | null {
  if (movingItem.catalogId !== 'stairs-straight') return null;

  const mf = getEffectiveClimbFrame(movingItem);
  let best: (StairSnapResult & { distMm: number }) | null = null;

  for (const other of otherFurniture) {
    if (other.id === movingItem.id || other.catalogId !== 'stairs-straight') {
      continue;
    }
    const of = getEffectiveClimbFrame(other);
    const alignDot = dot(mf.climb, of.climb);

    // 1. L-turn snap (90°)
    if (Math.abs(alignDot) < 0.25) {
      // Candidate A: other -> moving (landing outside other.exit, OR shared inside other.exit corner)
      for (const offsetSign of [1, -1] as const) {
        const landAfter = add(
          of.exit,
          scale(of.climb, (offsetSign * movingItem.widthMm) / 2)
        );
        const targetCenterAfter = add(
          landAfter,
          scale(mf.climb, other.widthMm / 2 + movingItem.depthMm / 2)
        );
        const dAfter = dist({ x: movingItem.x, y: movingItem.y }, targetCenterAfter);
        if (dAfter <= snapTolMm && (!best || dAfter < best.distMm)) {
          best = {
            x: targetCenterAfter.x,
            y: targetCenterAfter.y,
            snappedToId: other.id,
            kind: 'l-turn',
            guidePt: landAfter,
            distMm: dAfter,
          };
        }

        // Candidate B: moving -> other (landing before other.entry, OR shared inside other.entry corner)
        const landBefore = add(
          of.entry,
          scale(of.climb, (offsetSign * movingItem.widthMm) / 2)
        );
        const targetCenterBefore = sub(
          landBefore,
          scale(mf.climb, other.widthMm / 2 + movingItem.depthMm / 2)
        );
        const dBefore = dist(
          { x: movingItem.x, y: movingItem.y },
          targetCenterBefore
        );
        if (dBefore <= snapTolMm && (!best || dBefore < best.distMm)) {
          best = {
            x: targetCenterBefore.x,
            y: targetCenterBefore.y,
            snappedToId: other.id,
            kind: 'l-turn',
            guidePt: landBefore,
            distMm: dBefore,
          };
        }
      }
    }

    // 2. U-turn snap (180° side-by-side)
    if (alignDot < -0.85) {
      for (const side of [1, -1] as const) {
        const latShift = side * ((other.widthMm + movingItem.widthMm) / 2);
        const targetEntry = add(of.exit, scale(of.right, latShift));
        const targetCenter = add(
          targetEntry,
          scale(mf.climb, movingItem.depthMm / 2)
        );
        const d = dist({ x: movingItem.x, y: movingItem.y }, targetCenter);
        if (d <= snapTolMm && (!best || d < best.distMm)) {
          best = {
            x: targetCenter.x,
            y: targetCenter.y,
            snappedToId: other.id,
            kind: 'u-turn',
            guidePt: targetEntry,
            distMm: d,
          };
        }
      }
    }

    // 3. Inline snap (0° end-to-end)
    if (alignDot > 0.85) {
      const targetAfter = add(of.exit, scale(mf.climb, movingItem.depthMm / 2));
      const dAfter = dist({ x: movingItem.x, y: movingItem.y }, targetAfter);
      if (dAfter <= snapTolMm && (!best || dAfter < best.distMm)) {
        best = {
          x: targetAfter.x,
          y: targetAfter.y,
          snappedToId: other.id,
          kind: 'inline',
          guidePt: of.exit,
          distMm: dAfter,
        };
      }

      const targetBefore = sub(of.entry, scale(mf.climb, movingItem.depthMm / 2));
      const dBefore = dist({ x: movingItem.x, y: movingItem.y }, targetBefore);
      if (dBefore <= snapTolMm && (!best || dBefore < best.distMm)) {
        best = {
          x: targetBefore.x,
          y: targetBefore.y,
          snappedToId: other.id,
          kind: 'inline',
          guidePt: of.entry,
          distMm: dBefore,
        };
      }
    }
  }

  return best
    ? {
        x: best.x,
        y: best.y,
        snappedToId: best.snappedToId,
        kind: best.kind,
        guidePt: best.guidePt,
      }
    : null;
}

/**
 * Finds whether `selected` is already joined with another flight or sitting near
 * another straight flight so the Inspector can offer Join / Merge actions.
 */
export function findAdjacentStairMatch(
  selected: FurnitureItem,
  allFurniture: FurnitureItem[]
): AdjacentStairMatch | null {
  if (selected.catalogId !== 'stairs-straight') return null;

  const { assemblies } = resolveFloorStairAssemblies(allFurniture);
  const myAsm = assemblies.find(
    (a) => a.sourceIds.includes(selected.id) && a.sourceIds.length >= 2
  );
  if (myAsm) {
    const idx = myAsm.sourceIds.indexOf(selected.id);
    const partnerId =
      idx > 0 ? myAsm.sourceIds[idx - 1] : myAsm.sourceIds[idx + 1];
    const partner = allFurniture.find((f) => f.id === partnerId);
    if (partner) {
      const a = idx > 0 ? partner : selected;
      const b = idx > 0 ? selected : partner;
      const fa = getEffectiveClimbFrame(a);
      const fb = getEffectiveClimbFrame(b);
      const d = dot(fa.climb, fb.climb);
      const kind: 'l-shape' | 'u-shape' | 'inline' =
        Math.abs(d) < 0.25 ? 'l-shape' : d < -0.85 ? 'u-shape' : 'inline';
      return {
        status: 'joined',
        partner,
        kind,
        canMergeToCompound:
          myAsm.sourceIds.length === 2 &&
          (kind === 'l-shape' || kind === 'u-shape'),
      };
    }
  }

  // Not yet joined: check for any nearby stairs-straight within 850mm center-edge gap
  let bestPartner: { item: FurnitureItem; d: number; kind: 'l-shape' | 'u-shape' | 'inline' } | null = null;
  const sf = getEffectiveClimbFrame(selected);
  for (const other of allFurniture) {
    if (other.id === selected.id || other.catalogId !== 'stairs-straight') {
      continue;
    }
    const of = getEffectiveClimbFrame(other);
    const centerDist = dist({ x: selected.x, y: selected.y }, { x: other.x, y: other.y });
    const reachLimit =
      (selected.depthMm + other.depthMm) / 2 +
      Math.max(selected.widthMm, other.widthMm) +
      700;
    if (centerDist > reachLimit) continue;

    const ad = dot(sf.climb, of.climb);
    const kind: 'l-shape' | 'u-shape' | 'inline' =
      Math.abs(ad) < 0.35 ? 'l-shape' : ad < -0.75 ? 'u-shape' : 'inline';
    if (!bestPartner || centerDist < bestPartner.d) {
      bestPartner = { item: other, d: centerDist, kind };
    }
  }

  if (!bestPartner) return null;
  return {
    status: 'nearby',
    partner: bestPartner.item,
    suggestedKind: bestPartner.kind,
  };
}

/**
 * Merges two connected straight staircases (`a`, `b`) into a single compound `stairs-l` or `stairs-u` item.
 */
export function buildMergedCompoundStairItem(
  aInput: FurnitureItem,
  bInput: FurnitureItem
): Omit<FurnitureItem, 'id'> | null {
  // Determine directed order (a -> b) or (b -> a)
  const ab = detectDirectedStraightJoin(aInput, bInput);
  const ba = !ab ? detectDirectedStraightJoin(bInput, aInput) : null;
  const sol = ab ?? ba;
  if (!sol || (sol.kind !== 'l-shape' && sol.kind !== 'u-shape')) {
    return null;
  }

  const first = ab ? aInput : bInput;
  const second = ab ? bInput : aInput;
  const f1 = getEffectiveClimbFrame(first);
  const f2 = getEffectiveClimbFrame(second);

  const fw = Math.round((first.widthMm + second.widthMm) / 2);
  const heightMm = Math.max(first.heightMm, second.heightMm);

  if (sol.kind === 'l-shape') {
    const landing = sol.landing!;
    const rot = degFromClimbDir(f1.climb);
    // Turn sign relative to f1: cross(f1.climb, f2.climb) > 0 means right turn (+90° CW in +X right, +Y down)
    const turn: 'left' | 'right' =
      cross(f1.climb, f2.climb) >= 0 ? 'right' : 'left';

    const f1Start = add(f1.center, scale(f1.climb, sol.aTrimStartT));
    const f2End = add(f2.center, scale(f2.climb, sol.bTrimEndS));

    const run1 = Math.max(300, dot(sub(landing.center, f1Start), f1.climb) - fw / 2);
    const run2 = Math.max(300, dot(sub(f2End, landing.center), f2.climb) - fw / 2);

    const W = Math.round(fw + run2);
    const D = Math.round(fw + run1);

    // Local landing center for rotation `rot` is (signX * (-W/2 + fw/2), -D/2 + fw/2)
    const signX = turn === 'right' ? 1 : -1;
    const rad = (rot * Math.PI) / 180;
    const lx = signX * (-W / 2 + fw / 2);
    const ly = -D / 2 + fw / 2;
    const dxLand = lx * Math.cos(rad) - ly * Math.sin(rad);
    const dyLand = lx * Math.sin(rad) + ly * Math.cos(rad);

    return {
      catalogId: 'stairs-l',
      name: 'L-Shaped Staircase',
      category: 'circulation',
      x: landing.center.x - dxLand,
      y: landing.center.y - dyLand,
      widthMm: W,
      depthMm: D,
      heightMm,
      rotationDeg: rot,
      materialId: first.materialId ?? second.materialId,
      stairTurn: turn,
      stairFlightWidthMm: fw,
      stairReverse: false,
    };
  }

  // U-shape merge
  const landing = sol.landing!;
  const rot = degFromClimbDir(f1.climb);
  const turn: 'left' | 'right' =
    dot(sub(f2.center, f1.center), f1.right) >= 0 ? 'right' : 'left';
  const f1Start = add(f1.center, scale(f1.climb, sol.aTrimStartT));
  const f2End = add(f2.center, scale(f2.climb, sol.bTrimEndS));
  const runLen = Math.max(
    400,
    Math.round(
      Math.max(
        dot(sub(landing.center, f1Start), f1.climb),
        dot(sub(landing.center, f2End), f1.climb)
      ) -
        landing.depthMm / 2
    )
  );
  const W = Math.max(fw * 2, Math.round(landing.widthMm));
  const D = Math.round(landing.depthMm + runLen);

  // Local landing center is (0, -D/2 + landing.depthMm/2)
  const rad = (rot * Math.PI) / 180;
  const ly = -D / 2 + landing.depthMm / 2;
  const dxLand = -ly * Math.sin(rad);
  const dyLand = ly * Math.cos(rad);

  return {
    catalogId: 'stairs-u',
    name: 'U-Shaped (Dog-Leg)',
    category: 'circulation',
    x: landing.center.x - dxLand,
    y: landing.center.y - dyLand,
    widthMm: W,
    depthMm: D,
    heightMm,
    rotationDeg: rot,
    materialId: first.materialId ?? second.materialId,
    stairTurn: turn,
    stairFlightWidthMm: fw,
    stairReverse: false,
  };
}

/**
 * Splits a compound `stairs-l` or `stairs-u` staircase into two separate `stairs-straight` flights.
 */
export function splitCompoundStairToFlights(
  item: FurnitureItem
): Array<Omit<FurnitureItem, 'id'>> | null {
  if (item.catalogId !== 'stairs-l' && item.catalogId !== 'stairs-u') {
    return null;
  }
  const asm = buildCompoundStairAssembly(item);
  if (asm.flights.length < 2) return null;

  return asm.flights.map((f, idx) => ({
    catalogId: 'stairs-straight',
    name: `Staircase Flight ${idx + 1}`,
    category: 'circulation',
    x: f.center.x,
    y: f.center.y,
    widthMm: Math.round(f.widthMm),
    depthMm: Math.round(f.runLengthMm),
    heightMm: item.heightMm,
    rotationDeg: Math.round(f.rotationDeg),
    materialId: item.materialId,
    stairReverse: false,
  }));
}

/**
 * Snaps & aligns `moving` to join `anchor` cleanly (aligning rotation if needed)
 * when the user clicks "Join with Nearby Staircase" in the Inspector.
 */
export function computeJoinedPoseWithPartner(
  moving: FurnitureItem,
  anchor: FurnitureItem
): { x: number; y: number; rotationDeg: number; stairReverse: boolean } {
  const af = getEffectiveClimbFrame(anchor);
  const mf = getEffectiveClimbFrame(moving);
  const ad = dot(af.climb, mf.climb);

  // Align rotation cleanly to nearest 90° L-turn, 180° U-turn, or 0° inline relative to anchor
  if (Math.abs(ad) < 0.45) {
    // 90° L-turn: place moving starting right at corner landing after anchor.exit
    const turnSign = cross(af.climb, mf.climb) >= 0 ? 1 : -1;
    const targetClimb =
      turnSign > 0
        ? { x: -af.climb.y, y: af.climb.x }
        : { x: af.climb.y, y: -af.climb.x };
    const landCenter = add(af.exit, scale(af.climb, moving.widthMm / 2));
    const targetCenter = add(
      landCenter,
      scale(targetClimb, anchor.widthMm / 2 + moving.depthMm / 2)
    );
    return {
      x: targetCenter.x,
      y: targetCenter.y,
      rotationDeg: degFromClimbDir(targetClimb),
      stairReverse: false,
    };
  }

  if (ad < -0.45) {
    // 180° U-turn: parallel side-by-side going opposite direction
    const side = dot(sub(mf.center, af.center), af.right) >= 0 ? 1 : -1;
    const targetClimb = scale(af.climb, -1);
    const targetEntry = add(
      af.exit,
      scale(af.right, side * ((anchor.widthMm + moving.widthMm) / 2))
    );
    const targetCenter = add(
      targetEntry,
      scale(targetClimb, moving.depthMm / 2)
    );
    return {
      x: targetCenter.x,
      y: targetCenter.y,
      rotationDeg: degFromClimbDir(targetClimb),
      stairReverse: false,
    };
  }

  // 0° Inline continuation: end-to-end
  const ahead = dot(sub(mf.center, af.center), af.climb) >= 0;
  const targetCenter = ahead
    ? add(af.exit, scale(af.climb, moving.depthMm / 2))
    : sub(af.entry, scale(af.climb, moving.depthMm / 2));
  return {
    x: targetCenter.x,
    y: targetCenter.y,
    rotationDeg: degFromClimbDir(af.climb),
    stairReverse: false,
  };
}
