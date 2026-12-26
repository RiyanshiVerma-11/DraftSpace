import type { FurnitureItem, Point2D } from '../types/floorplan.ts';

export type KitchenCabinetKind =
  | 'straight'
  | 'double-sink'
  | 'l-shape'
  | 'u-shape'
  | 'open-slab'
  | 'island';

export interface CabinetStoolSpec {
  cx: number;
  cy: number;
  radiusMm: number;
}

export type KitchenSinkType = 'none' | 'single' | 'double';
export type KitchenSinkSide = 'left' | 'center' | 'right';

export interface CabinetArmSpec {
  id: 'main' | 'wing1' | 'wing2';
  /** Center in item-local coordinates (mm), after applying cabinetMirror. */
  cx: number;
  cy: number;
  /** Full extents along item-local X and Y (mm). */
  sizeX: number;
  sizeY: number;
  /** Unit vector in item-local space pointing toward the wall back edge. */
  wallBackDir: Point2D;
  /** Unit vector in item-local space pointing toward the open room working side. */
  frontFaceDir: Point2D;
  /** Unit vector along the run length of this arm. */
  alongDir: Point2D;
  /** Total run length along alongDir (mm). */
  runLen: number;
  /** Counter depth perpendicular to run (mm). */
  counterDepth: number;
  /** Exposed front span offsets relative to (cx, cy) along alongDir (mm). */
  exposedStartOffset: number;
  exposedEndOffset: number;
  /** Whether start/end of this arm meets a perpendicular arm at a corner. */
  cornerAtStart: boolean;
  cornerAtEnd: boolean;
}

export interface CabinetSinkSpec {
  type: 'single' | 'double';
  armId: 'main' | 'wing1' | 'wing2';
  cx: number;
  cy: number;
  widthMm: number;
  depthMm: number;
  /** Rotation in degrees relative to item-local space (0° = wall back at -Y). */
  rotDeg: number;
  /** +1 or -1 in fixture-local X indicating drainboard / secondary bowl side. */
  drainboardSide: 1 | -1;
}

export interface CabinetHobSpec {
  armId: 'main' | 'wing1' | 'wing2';
  cx: number;
  cy: number;
  widthMm: number;
  depthMm: number;
  /** Rotation in degrees relative to item-local space (0° = wall back at -Y). */
  rotDeg: number;
  /** Unit vector in item-local space facing toward the wall while cooking. */
  cookFaceDirLocal: Point2D;
}

export interface CabinetWallEdge {
  a: Point2D;
  b: Point2D;
  /** Unit vector pointing inward from wall into the countertop. */
  inwardDir: Point2D;
}

export interface ResolvedKitchenCabinetSpec {
  kind: KitchenCabinetKind;
  widthMm: number;
  depthMm: number;
  heightMm: number;
  counterDepthMm: number;
  wing2LengthMm: number;
  mirrored: boolean;
  mirrorSign: 1 | -1;
  arms: CabinetArmSpec[];
  outlineLocal: Point2D[];
  backWallEdges: CabinetWallEdge[];
  sinkType: KitchenSinkType;
  sinkSide: KitchenSinkSide;
  showHob: boolean;
  upperCabinets: boolean;
  sink: CabinetSinkSpec | null;
  hob: CabinetHobSpec | null;
  isOpenSlab: boolean;
  overhangDepthMm: number;
  raisedLedge: boolean;
  stoolCount: number;
  stools: CabinetStoolSpec[];
}

export const KITCHEN_CABINET_IDS = new Set([
  'kitchen-counter',
  'kitchen-cabinet-l',
  'kitchen-cabinet-u',
  'kitchen-double-sink',
  'kitchen-open-slab',
  'kitchen-island',
]);

export function isKitchenCabinetItem(
  item: Pick<FurnitureItem, 'catalogId'>
): boolean {
  return KITCHEN_CABINET_IDS.has(item.catalogId);
}

export function isOpenKitchenSlabItem(
  item: Pick<FurnitureItem, 'catalogId'>
): boolean {
  return (
    item.catalogId === 'kitchen-open-slab' ||
    item.catalogId === 'kitchen-island'
  );
}

export function getKitchenCabinetKind(catalogId: string): KitchenCabinetKind {
  if (catalogId === 'kitchen-cabinet-l') return 'l-shape';
  if (catalogId === 'kitchen-cabinet-u') return 'u-shape';
  if (catalogId === 'kitchen-double-sink') return 'double-sink';
  if (catalogId === 'kitchen-open-slab') return 'open-slab';
  if (catalogId === 'kitchen-island') return 'island';
  return 'straight';
}

function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

function dirToRotDeg(wallBackDir: Point2D): number {
  return normalizeDeg(
    (Math.atan2(wallBackDir.x, -wallBackDir.y) * 180) / Math.PI
  );
}

export function getMinDimensionsForCabinet(catalogId: string): {
  minWidthMm: number;
  minDepthMm: number;
} {
  const kind = getKitchenCabinetKind(catalogId);
  if (kind === 'l-shape') return { minWidthMm: 900, minDepthMm: 900 };
  if (kind === 'u-shape') return { minWidthMm: 1400, minDepthMm: 1000 };
  if (kind === 'open-slab' || kind === 'island') {
    return { minWidthMm: 600, minDepthMm: 450 };
  }
  return { minWidthMm: 600, minDepthMm: 400 };
}

export function clampCabinetCounterDepth(
  item: Pick<
    FurnitureItem,
    'catalogId' | 'widthMm' | 'depthMm' | 'cabinetCounterDepthMm'
  >
): number {
  const kind = getKitchenCabinetKind(item.catalogId);
  const { minWidthMm, minDepthMm } = getMinDimensionsForCabinet(item.catalogId);
  const W = Math.max(minWidthMm, item.widthMm);
  const D = Math.max(minDepthMm, item.depthMm);

  if (
    kind === 'straight' ||
    kind === 'double-sink' ||
    kind === 'open-slab' ||
    kind === 'island'
  ) {
    return D;
  }

  const maxAllowed =
    kind === 'u-shape'
      ? Math.max(350, Math.min((W - 300) / 2, D * 0.6))
      : Math.max(350, Math.min(W, D) * 0.65);

  const raw = item.cabinetCounterDepthMm ?? 610;
  return Math.max(350, Math.min(maxAllowed, raw));
}

export function clampCabinetWingLength(
  item: Pick<
    FurnitureItem,
    'catalogId' | 'widthMm' | 'depthMm' | 'cabinetCounterDepthMm' | 'cabinetWingLengthMm'
  >,
  counterDepthMm?: number
): number {
  const c = counterDepthMm ?? clampCabinetCounterDepth(item);
  const D = Math.max(1000, item.depthMm);
  const minLen = Math.min(D, c + 120);
  const raw = item.cabinetWingLengthMm ?? D;
  return Math.max(minLen, Math.min(D, raw));
}

export function getDefaultSinkType(catalogId: string): KitchenSinkType {
  if (catalogId === 'kitchen-double-sink') return 'double';
  if (catalogId === 'kitchen-open-slab' || catalogId === 'kitchen-island') {
    return 'none';
  }
  return 'single';
}

export function getDefaultSinkSide(catalogId: string): KitchenSinkSide {
  if (
    catalogId === 'kitchen-double-sink' ||
    catalogId === 'kitchen-open-slab' ||
    catalogId === 'kitchen-island'
  ) {
    return 'center';
  }
  return 'left';
}

export function getDefaultShowHob(catalogId: string): boolean {
  const kind = getKitchenCabinetKind(catalogId);
  return kind === 'l-shape' || kind === 'u-shape';
}

export function getDefaultStoolCount(
  catalogId: string,
  widthMm: number
): number {
  const kind = getKitchenCabinetKind(catalogId);
  if (kind !== 'open-slab' && kind !== 'island') return 0;
  return Math.max(2, Math.min(4, Math.floor(Math.max(600, widthMm) / 560)));
}

export function getDefaultRaisedLedge(catalogId: string): boolean {
  return catalogId === 'kitchen-open-slab';
}

/**
 * World-space horizontal reflection (Left <-> Right on 2D floor plan).
 * Flips chirality (seedha L <-> ulta L, swaps U wings & sink/drainboard side)
 * cleanly regardless of the item's current rotation angle.
 */
export function flipKitchenCabinetH(
  item: Pick<FurnitureItem, 'rotationDeg' | 'cabinetMirror'>
): Pick<FurnitureItem, 'rotationDeg' | 'cabinetMirror'> {
  return {
    cabinetMirror: !item.cabinetMirror,
    rotationDeg: normalizeDeg(360 - item.rotationDeg),
  };
}

/**
 * World-space vertical reflection (Top <-> Bottom on 2D floor plan).
 */
export function flipKitchenCabinetV(
  item: Pick<FurnitureItem, 'rotationDeg' | 'cabinetMirror'>
): Pick<FurnitureItem, 'rotationDeg' | 'cabinetMirror'> {
  return {
    cabinetMirror: !item.cabinetMirror,
    rotationDeg: normalizeDeg(180 - item.rotationDeg),
  };
}

/**
 * Resolves full parametric geometry (arms, polygon outline, wall edges, sink, cooktop)
 * for any kitchen cabinet in item-local coordinates (mm).
 */
export function buildKitchenCabinetSpec(
  item: Pick<
    FurnitureItem,
    | 'catalogId'
    | 'widthMm'
    | 'depthMm'
    | 'heightMm'
    | 'cabinetMirror'
    | 'cabinetCounterDepthMm'
    | 'cabinetWingLengthMm'
    | 'cabinetSinkType'
    | 'cabinetSinkSide'
    | 'cabinetShowHob'
    | 'cabinetUpperCabinets'
    | 'cabinetStoolCount'
    | 'cabinetRaisedLedge'
  >
): ResolvedKitchenCabinetSpec {
  const kind = getKitchenCabinetKind(item.catalogId);
  const { minWidthMm, minDepthMm } = getMinDimensionsForCabinet(item.catalogId);
  const W = Math.max(minWidthMm, item.widthMm);
  const D = Math.max(minDepthMm, item.depthMm);
  const H = Math.max(450, item.heightMm);
  const c = clampCabinetCounterDepth(item);
  const wing2Len = kind === 'u-shape' ? clampCabinetWingLength(item, c) : D;
  const mirrored = Boolean(item.cabinetMirror);
  const sx: 1 | -1 = mirrored ? -1 : 1;

  const isOpenSlab = kind === 'open-slab' || kind === 'island';
  const raisedLedge = isOpenSlab
    ? (item.cabinetRaisedLedge ?? getDefaultRaisedLedge(item.catalogId))
    : false;
  const stoolCount = isOpenSlab
    ? item.cabinetStoolCount !== undefined
      ? Math.max(0, Math.min(6, Math.round(item.cabinetStoolCount)))
      : getDefaultStoolCount(item.catalogId, W)
    : 0;
  const overhangDepthMm =
    isOpenSlab && (stoolCount > 0 || raisedLedge)
      ? Math.min(280, Math.round(D * 0.34))
      : 0;

  const sinkType: KitchenSinkType =
    item.cabinetSinkType ?? getDefaultSinkType(item.catalogId);
  const sinkSide: KitchenSinkSide =
    item.cabinetSinkSide ?? getDefaultSinkSide(item.catalogId);
  const showHob = item.cabinetShowHob ?? getDefaultShowHob(item.catalogId);
  const upperCabinets = isOpenSlab ? false : Boolean(item.cabinetUpperCabinets);

  const arms: CabinetArmSpec[] = [];
  let outlineLocal: Point2D[] = [];
  const backWallEdges: CabinetWallEdge[] = [];
  const stools: CabinetStoolSpec[] = [];

  if (isOpenSlab) {
    // Open kitchen slab / island: kitchen cabinet doors face -Y, seating overhang & stools face +Y.
    arms.push({
      id: 'main',
      cx: 0,
      cy: 0,
      sizeX: W,
      sizeY: D,
      wallBackDir: { x: 0, y: 1 },
      frontFaceDir: { x: 0, y: -1 },
      alongDir: { x: 1, y: 0 },
      runLen: W,
      counterDepth: D,
      exposedStartOffset: -W / 2,
      exposedEndOffset: W / 2,
      cornerAtStart: false,
      cornerAtEnd: false,
    });
    outlineLocal = [
      { x: -W / 2, y: -D / 2 },
      { x: W / 2, y: -D / 2 },
      { x: W / 2, y: D / 2 },
      { x: -W / 2, y: D / 2 },
    ];
    if (stoolCount > 0) {
      const stoolR = Math.min(
        165,
        Math.max(115, Math.round((W - 120) / (stoolCount * 2.5)))
      );
      const span = Math.max(0, W - stoolR * 2 - 180);
      for (let i = 0; i < stoolCount; i++) {
        const cx =
          stoolCount === 1 ? 0 : -span / 2 + (span * i) / (stoolCount - 1);
        stools.push({
          cx,
          cy: D / 2 + 55,
          radiusMm: stoolR,
        });
      }
    }
  } else if (kind === 'straight' || kind === 'double-sink') {
    arms.push({
      id: 'main',
      cx: 0,
      cy: 0,
      sizeX: W,
      sizeY: D,
      wallBackDir: { x: 0, y: -1 },
      frontFaceDir: { x: 0, y: 1 },
      alongDir: { x: 1, y: 0 },
      runLen: W,
      counterDepth: D,
      exposedStartOffset: -W / 2,
      exposedEndOffset: W / 2,
      cornerAtStart: false,
      cornerAtEnd: false,
    });
    outlineLocal = [
      { x: -W / 2, y: -D / 2 },
      { x: W / 2, y: -D / 2 },
      { x: W / 2, y: D / 2 },
      { x: -W / 2, y: D / 2 },
    ];
    backWallEdges.push({
      a: { x: -W / 2, y: -D / 2 },
      b: { x: W / 2, y: -D / 2 },
      inwardDir: { x: 0, y: 1 },
    });
  } else if (kind === 'l-shape') {
    // Unmirrored (sx = +1): upright 'L' with bottom horizontal main run & left vertical wing1.
    const mainExposedStart = sx === 1 ? -W / 2 + c : -W / 2;
    const mainExposedEnd = sx === 1 ? W / 2 : W / 2 - c;

    arms.push({
      id: 'main',
      cx: 0,
      cy: D / 2 - c / 2,
      sizeX: W,
      sizeY: c,
      wallBackDir: { x: 0, y: 1 },
      frontFaceDir: { x: 0, y: -1 },
      alongDir: { x: 1, y: 0 },
      runLen: W,
      counterDepth: c,
      exposedStartOffset: mainExposedStart,
      exposedEndOffset: mainExposedEnd,
      cornerAtStart: sx === 1,
      cornerAtEnd: sx === -1,
    });

    const wing1Span = Math.max(120, D - c);
    arms.push({
      id: 'wing1',
      cx: sx * (-W / 2 + c / 2),
      cy: -c / 2,
      sizeX: c,
      sizeY: wing1Span,
      wallBackDir: { x: -sx, y: 0 },
      frontFaceDir: { x: sx, y: 0 },
      alongDir: { x: 0, y: 1 },
      runLen: wing1Span,
      counterDepth: c,
      exposedStartOffset: -wing1Span / 2,
      exposedEndOffset: wing1Span / 2,
      cornerAtStart: false,
      cornerAtEnd: true,
    });

    const rawOutline: Point2D[] = [
      { x: -W / 2, y: -D / 2 },
      { x: -W / 2 + c, y: -D / 2 },
      { x: -W / 2 + c, y: D / 2 - c },
      { x: W / 2, y: D / 2 - c },
      { x: W / 2, y: D / 2 },
      { x: -W / 2, y: D / 2 },
    ];
    outlineLocal =
      sx === 1
        ? rawOutline
        : rawOutline.map((p) => ({ x: -p.x, y: p.y })).reverse();

    backWallEdges.push(
      {
        a: { x: -W / 2, y: D / 2 },
        b: { x: W / 2, y: D / 2 },
        inwardDir: { x: 0, y: -1 },
      },
      {
        a: { x: sx * (-W / 2), y: -D / 2 },
        b: { x: sx * (-W / 2), y: D / 2 },
        inwardDir: { x: sx, y: 0 },
      }
    );
  } else {
    // U-Shape: unmirrored opens UP (-Y), back run along +D/2, wing1 on left (-W/2), wing2 on right (+W/2).
    const wing1Span = Math.max(120, D - c);
    const wing2Span = Math.max(120, wing2Len - c);

    arms.push({
      id: 'main',
      cx: 0,
      cy: D / 2 - c / 2,
      sizeX: W,
      sizeY: c,
      wallBackDir: { x: 0, y: 1 },
      frontFaceDir: { x: 0, y: -1 },
      alongDir: { x: 1, y: 0 },
      runLen: W,
      counterDepth: c,
      exposedStartOffset: -W / 2 + c,
      exposedEndOffset: W / 2 - c,
      cornerAtStart: true,
      cornerAtEnd: true,
    });

    arms.push({
      id: 'wing1',
      cx: sx * (-W / 2 + c / 2),
      cy: -c / 2,
      sizeX: c,
      sizeY: wing1Span,
      wallBackDir: { x: -sx, y: 0 },
      frontFaceDir: { x: sx, y: 0 },
      alongDir: { x: 0, y: 1 },
      runLen: wing1Span,
      counterDepth: c,
      exposedStartOffset: -wing1Span / 2,
      exposedEndOffset: wing1Span / 2,
      cornerAtStart: false,
      cornerAtEnd: true,
    });

    arms.push({
      id: 'wing2',
      cx: sx * (W / 2 - c / 2),
      cy: D / 2 - c - wing2Span / 2,
      sizeX: c,
      sizeY: wing2Span,
      wallBackDir: { x: sx, y: 0 },
      frontFaceDir: { x: -sx, y: 0 },
      alongDir: { x: 0, y: 1 },
      runLen: wing2Span,
      counterDepth: c,
      exposedStartOffset: -wing2Span / 2,
      exposedEndOffset: wing2Span / 2,
      cornerAtStart: false,
      cornerAtEnd: true,
    });

    const rawOutline: Point2D[] = [
      { x: -W / 2, y: -D / 2 },
      { x: -W / 2 + c, y: -D / 2 },
      { x: -W / 2 + c, y: D / 2 - c },
      { x: W / 2 - c, y: D / 2 - c },
      { x: W / 2 - c, y: D / 2 - wing2Len },
      { x: W / 2, y: D / 2 - wing2Len },
      { x: W / 2, y: D / 2 },
      { x: -W / 2, y: D / 2 },
    ];
    outlineLocal =
      sx === 1
        ? rawOutline
        : rawOutline.map((p) => ({ x: -p.x, y: p.y })).reverse();

    backWallEdges.push(
      {
        a: { x: -W / 2, y: D / 2 },
        b: { x: W / 2, y: D / 2 },
        inwardDir: { x: 0, y: -1 },
      },
      {
        a: { x: sx * (-W / 2), y: -D / 2 },
        b: { x: sx * (-W / 2), y: D / 2 },
        inwardDir: { x: sx, y: 0 },
      },
      {
        a: { x: sx * (W / 2), y: D / 2 - wing2Len },
        b: { x: sx * (W / 2), y: D / 2 },
        inwardDir: { x: -sx, y: 0 },
      }
    );
  }

  const placeSinkOnArm = (
    arm: CabinetArmSpec,
    type: 'single' | 'double',
    alongOffset: number
  ): CabinetSinkSpec | null => {
    const exposedLen = arm.exposedEndOffset - arm.exposedStartOffset;
    const baseD = isOpenSlab ? Math.max(260, arm.counterDepth - overhangDepthMm) : arm.counterDepth;
    if (exposedLen < 360 || baseD < 300) return null;

    const targetW =
      type === 'double'
        ? Math.min(1060, Math.max(480, exposedLen * 0.68))
        : Math.min(620, Math.max(360, exposedLen * 0.52));
    const finalW = Math.min(targetW, exposedLen - 80);
    if (finalW < 300) return null;

    const finalD = Math.min(460, baseD * 0.74);
    const clampedAlong = Math.max(
      arm.exposedStartOffset + finalW / 2 + 40,
      Math.min(arm.exposedEndOffset - finalW / 2 - 40, alongOffset)
    );
    const baseShiftY = isOpenSlab ? -overhangDepthMm / 2 : 0;

    return {
      type,
      armId: arm.id,
      cx: arm.cx + arm.alongDir.x * clampedAlong,
      cy: arm.cy + arm.alongDir.y * clampedAlong + baseShiftY,
      widthMm: finalW,
      depthMm: finalD,
      rotDeg: dirToRotDeg(arm.wallBackDir),
      drainboardSide: sx,
    };
  };

  const placeHobOnArm = (
    arm: CabinetArmSpec,
    alongOffset: number
  ): CabinetHobSpec | null => {
    const exposedLen = arm.exposedEndOffset - arm.exposedStartOffset;
    const baseD = isOpenSlab ? Math.max(280, arm.counterDepth - overhangDepthMm) : arm.counterDepth;
    if (exposedLen < 420 || baseD < 320) return null;

    const finalW = Math.min(720, exposedLen - 80);
    if (finalW < 340) return null;
    const finalD = Math.min(500, baseD * 0.78);
    const clampedAlong = Math.max(
      arm.exposedStartOffset + finalW / 2 + 40,
      Math.min(arm.exposedEndOffset - finalW / 2 - 40, alongOffset)
    );
    const baseShiftY = isOpenSlab ? -overhangDepthMm / 2 : 0;

    return {
      armId: arm.id,
      cx: arm.cx + arm.alongDir.x * clampedAlong,
      cy: arm.cy + arm.alongDir.y * clampedAlong + baseShiftY,
      widthMm: finalW,
      depthMm: finalD,
      rotDeg: dirToRotDeg(arm.wallBackDir),
      cookFaceDirLocal: { ...arm.wallBackDir },
    };
  };

  let sink: CabinetSinkSpec | null = null;
  let hob: CabinetHobSpec | null = null;

  if (kind === 'straight' || kind === 'double-sink' || isOpenSlab) {
    const main = arms[0];
    if (sinkType !== 'none') {
      if (showHob) {
        const sinkOnRight = sinkSide === 'right';
        const sinkOff = sx * (sinkOnRight ? W * 0.24 : -W * 0.24);
        const hobOff = sx * (sinkOnRight ? -W * 0.24 : W * 0.24);
        sink = placeSinkOnArm(main, sinkType, sinkOff);
        hob = placeHobOnArm(main, hobOff);
      } else {
        const sinkOff =
          sinkSide === 'center'
            ? 0
            : sx * (sinkSide === 'right' ? W * 0.24 : -W * 0.24);
        sink = placeSinkOnArm(main, sinkType, sinkOff);
      }
    } else if (showHob) {
      hob = placeHobOnArm(main, 0);
    }
  } else if (kind === 'l-shape') {
    const main = arms[0];
    const wing1 = arms[1];
    const mainMid = (main.exposedStartOffset + main.exposedEndOffset) / 2;

    if (sinkSide === 'right') {
      // Sink on wing1, Hob on main run
      if (sinkType !== 'none') sink = placeSinkOnArm(wing1, sinkType, 0);
      if (showHob) hob = placeHobOnArm(main, mainMid);
    } else {
      // Sink on main run, Hob on wing1
      if (sinkType !== 'none') sink = placeSinkOnArm(main, sinkType, mainMid);
      if (showHob) hob = placeHobOnArm(wing1, 0);
    }
  } else {
    // U-Shape
    const main = arms[0];
    const wing1 = arms[1];
    const wing2 = arms[2];

    if (sinkSide === 'center') {
      if (sinkType !== 'none') sink = placeSinkOnArm(main, sinkType, 0);
      if (showHob) hob = placeHobOnArm(wing1, 0);
    } else if (sinkSide === 'right') {
      if (sinkType !== 'none') sink = placeSinkOnArm(wing2, sinkType, 0);
      if (showHob) hob = placeHobOnArm(main, 0);
    } else {
      if (sinkType !== 'none') sink = placeSinkOnArm(wing1, sinkType, 0);
      if (showHob) hob = placeHobOnArm(main, 0);
    }
  }

  return {
    kind,
    widthMm: W,
    depthMm: D,
    heightMm: H,
    counterDepthMm: c,
    wing2LengthMm: wing2Len,
    mirrored,
    mirrorSign: sx,
    arms,
    outlineLocal,
    backWallEdges,
    sinkType,
    sinkSide,
    showHob,
    upperCabinets,
    sink,
    hob,
    isOpenSlab,
    overhangDepthMm,
    raisedLedge,
    stoolCount,
    stools,
  };
}

function toItemLocalPoint(pt: Point2D, item: Pick<FurnitureItem, 'x' | 'y' | 'rotationDeg'>): Point2D {
  const rad = (-item.rotationDeg * Math.PI) / 180;
  const dx = pt.x - item.x;
  const dy = pt.y - item.y;
  return {
    x: dx * Math.cos(rad) - dy * Math.sin(rad),
    y: dx * Math.sin(rad) + dy * Math.cos(rad),
  };
}

/**
 * Accurately hit-tests straight, L-shaped, U-shaped, and double-sink cabinets
 * without matching the open floor courtyard inside L or U cabinets.
 */
export function hitTestKitchenCabinetItem(
  pt: Point2D,
  item: FurnitureItem,
  padMm = 40
): boolean {
  const local = toItemLocalPoint(pt, item);
  const spec = buildKitchenCabinetSpec(item);
  for (const arm of spec.arms) {
    if (
      Math.abs(local.x - arm.cx) <= arm.sizeX / 2 + padMm &&
      Math.abs(local.y - arm.cy) <= arm.sizeY / 2 + padMm
    ) {
      return true;
    }
  }
  for (const stool of spec.stools) {
    if (
      Math.hypot(local.x - stool.cx, local.y - stool.cy) <=
      stool.radiusMm + padMm
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Shortest Euclidean distance from a world point to any solid arm of a kitchen cabinet.
 */
export function distPointToKitchenCabinet(
  pt: Point2D,
  item: FurnitureItem
): number {
  const local = toItemLocalPoint(pt, item);
  const spec = buildKitchenCabinetSpec(item);
  let best = Infinity;
  for (const arm of spec.arms) {
    const ox = Math.max(0, Math.abs(local.x - arm.cx) - arm.sizeX / 2);
    const oy = Math.max(0, Math.abs(local.y - arm.cy) - arm.sizeY / 2);
    best = Math.min(best, Math.hypot(ox, oy));
  }
  for (const stool of spec.stools) {
    const d = Math.max(
      0,
      Math.hypot(local.x - stool.cx, local.y - stool.cy) - stool.radiusMm
    );
    best = Math.min(best, d);
  }
  return best;
}

/**
 * Computes world-space oriented bounding boxes for each arm (for SVG/OBJ export).
 */
export function getKitchenCabinetWorldArms(item: FurnitureItem): Array<{
  cx: number;
  cy: number;
  sizeX: number;
  sizeY: number;
  rotationDeg: number;
}> {
  const spec = buildKitchenCabinetSpec(item);
  const rad = (item.rotationDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return spec.arms.map((arm) => ({
    cx: item.x + arm.cx * c - arm.cy * s,
    cy: item.y + arm.cx * s + arm.cy * c,
    sizeX: arm.sizeX,
    sizeY: arm.sizeY,
    rotationDeg: item.rotationDeg,
  }));
}
