import type {
  LShapeCorner,
  Point2D,
  WallAlignment,
  WallRole,
  WallSegment,
} from '../types/floorplan.ts';

let shapeWallCounter = 0;
export function createWallId(prefix = 'wall'): string {
  shapeWallCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${shapeWallCounter}`;
}

export interface CreateShapeOptions {
  origin: Point2D; // top-left corner in mm
  widthMm: number;
  depthMm: number;
  thicknessMm: number;
  heightMm: number;
  role?: WallRole;
  alignment?: WallAlignment;
}

export function createRectangleWalls(opts: CreateShapeOptions): WallSegment[] {
  const {
    origin,
    widthMm,
    depthMm,
    thicknessMm,
    heightMm,
    role = 'interior',
    alignment = 'center',
  } = opts;
  const x0 = origin.x;
  const y0 = origin.y;
  const x1 = x0 + Math.max(200, widthMm);
  const y1 = y0 + Math.max(200, depthMm);

  const pts: Point2D[] = [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ];

  return pts.map((start, i) => ({
    id: createWallId('rect'),
    start,
    end: { ...pts[(i + 1) % pts.length] },
    thicknessMm,
    heightMm,
    role,
    alignment,
  }));
}

export function createSquareWalls(
  opts: Omit<CreateShapeOptions, 'depthMm'>
): WallSegment[] {
  return createRectangleWalls({ ...opts, depthMm: opts.widthMm });
}

export interface CreateLShapeOptions extends CreateShapeOptions {
  cutoutWidthMm: number;
  cutoutDepthMm: number;
  corner: LShapeCorner;
}

export function createLShapeWalls(opts: CreateLShapeOptions): WallSegment[] {
  const {
    origin,
    widthMm,
    depthMm,
    cutoutWidthMm,
    cutoutDepthMm,
    corner,
    thicknessMm,
    heightMm,
    role = 'interior',
    alignment = 'center',
  } = opts;

  const W = Math.max(600, widthMm);
  const H = Math.max(600, depthMm);
  const cw = Math.max(250, Math.min(cutoutWidthMm, W - 250));
  const cd = Math.max(250, Math.min(cutoutDepthMm, H - 250));
  const x0 = origin.x;
  const y0 = origin.y;

  let pts: Point2D[];
  switch (corner) {
    case 'tl':
      pts = [
        { x: x0 + cw, y: y0 },
        { x: x0 + W, y: y0 },
        { x: x0 + W, y: y0 + H },
        { x: x0, y: y0 + H },
        { x: x0, y: y0 + cd },
        { x: x0 + cw, y: y0 + cd },
      ];
      break;
    case 'br':
      pts = [
        { x: x0, y: y0 },
        { x: x0 + W, y: y0 },
        { x: x0 + W, y: y0 + H - cd },
        { x: x0 + W - cw, y: y0 + H - cd },
        { x: x0 + W - cw, y: y0 + H },
        { x: x0, y: y0 + H },
      ];
      break;
    case 'bl':
      pts = [
        { x: x0, y: y0 },
        { x: x0 + W, y: y0 },
        { x: x0 + W, y: y0 + H },
        { x: x0 + cw, y: y0 + H },
        { x: x0 + cw, y: y0 + H - cd },
        { x: x0, y: y0 + H - cd },
      ];
      break;
    case 'tr':
    default:
      pts = [
        { x: x0, y: y0 },
        { x: x0 + W - cw, y: y0 },
        { x: x0 + W - cw, y: y0 + cd },
        { x: x0 + W, y: y0 + cd },
        { x: x0 + W, y: y0 + H },
        { x: x0, y: y0 + H },
      ];
      break;
  }

  return pts.map((start, i) => ({
    id: createWallId('lshape'),
    start,
    end: { ...pts[(i + 1) % pts.length] },
    thicknessMm,
    heightMm,
    role,
    alignment,
  }));
}

export function createUShapeWalls(
  opts: CreateShapeOptions & { openSide?: 'top' | 'bottom' | 'left' | 'right' }
): WallSegment[] {
  const {
    origin,
    widthMm,
    depthMm,
    thicknessMm,
    heightMm,
    role = 'interior',
    alignment = 'center',
    openSide = 'bottom',
  } = opts;
  const x0 = origin.x;
  const y0 = origin.y;
  const x1 = x0 + Math.max(400, widthMm);
  const y1 = y0 + Math.max(400, depthMm);

  let segs: Array<[Point2D, Point2D]>;
  switch (openSide) {
    case 'top':
      segs = [
        [{ x: x0, y: y0 }, { x: x0, y: y1 }],
        [{ x: x0, y: y1 }, { x: x1, y: y1 }],
        [{ x: x1, y: y1 }, { x: x1, y: y0 }],
      ];
      break;
    case 'left':
      segs = [
        [{ x: x0, y: y0 }, { x: x1, y: y0 }],
        [{ x: x1, y: y0 }, { x: x1, y: y1 }],
        [{ x: x1, y: y1 }, { x: x0, y: y1 }],
      ];
      break;
    case 'right':
      segs = [
        [{ x: x1, y: y0 }, { x: x0, y: y0 }],
        [{ x: x0, y: y0 }, { x: x0, y: y1 }],
        [{ x: x0, y: y1 }, { x: x1, y: y1 }],
      ];
      break;
    case 'bottom':
    default:
      segs = [
        [{ x: x0, y: y1 }, { x: x0, y: y0 }],
        [{ x: x0, y: y0 }, { x: x1, y: y0 }],
        [{ x: x1, y: y0 }, { x: x1, y: y1 }],
      ];
      break;
  }

  return segs.map(([start, end]) => ({
    id: createWallId('ushape'),
    start,
    end,
    thicknessMm,
    heightMm,
    role,
    alignment,
  }));
}
