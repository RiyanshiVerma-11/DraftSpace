import type {
  Point2D,
  ProjectConfig,
  WallSegment,
} from '../types/floorplan.ts';
import { polygonAreaSqMm } from './geometry.ts';

export interface PlotMetrics {
  outerVertices: Point2D[];
  innerVertices: Point2D[];
  effectiveBreadthMm: number;
  effectiveLengthMm: number;
  grossAreaSqMm: number;
  netInnerAreaSqMm: number;
  boundaryWallAreaSqMm: number;
}

/**
 * Generates clockwise outer plot vertices in mm starting from (0, 0) top-left.
 * Effective breadth = X span, effective length = Y span.
 */
export function getPlotOuterVertices(config: ProjectConfig): Point2D[] {
  const W = Math.max(config.breadthMm, config.boundaryWallWidthMm * 3);
  const H =
    config.plotShape === 'square'
      ? W
      : Math.max(config.lengthMm, config.boundaryWallWidthMm * 3);

  if (config.plotShape !== 'l-shape') {
    return [
      { x: 0, y: 0 },
      { x: W, y: 0 },
      { x: W, y: H },
      { x: 0, y: H },
    ];
  }

  const minWing = Math.max(config.boundaryWallWidthMm * 3, 600);
  const cw = Math.max(
    minWing,
    Math.min(config.lShapeCutout.widthMm, W - minWing)
  );
  const cd = Math.max(
    minWing,
    Math.min(config.lShapeCutout.depthMm, H - minWing)
  );

  switch (config.lShapeCutout.corner) {
    case 'tl':
      return [
        { x: cw, y: 0 },
        { x: W, y: 0 },
        { x: W, y: H },
        { x: 0, y: H },
        { x: 0, y: cd },
        { x: cw, y: cd },
      ];
    case 'br':
      return [
        { x: 0, y: 0 },
        { x: W, y: 0 },
        { x: W, y: H - cd },
        { x: W - cw, y: H - cd },
        { x: W - cw, y: H },
        { x: 0, y: H },
      ];
    case 'bl':
      return [
        { x: 0, y: 0 },
        { x: W, y: 0 },
        { x: W, y: H },
        { x: cw, y: H },
        { x: cw, y: H - cd },
        { x: 0, y: H - cd },
      ];
    case 'tr':
    default:
      return [
        { x: 0, y: 0 },
        { x: W - cw, y: 0 },
        { x: W - cw, y: cd },
        { x: W, y: cd },
        { x: W, y: H },
        { x: 0, y: H },
      ];
  }
}

/**
 * Offsets an orthogonal clockwise polygon strictly INWARD by `insetMm`
 * so outer boundary walls stay inside the exact Length x Breadth footprint.
 */
export function insetOrthogonalClockwisePolygon(
  pts: Point2D[],
  insetMm: number
): Point2D[] {
  const n = pts.length;
  if (n < 3) return [];
  const inner: Point2D[] = [];

  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];

    // Edge prev->curr inward normal
    const d1x = curr.x - prev.x;
    const d1y = curr.y - prev.y;
    const l1 = Math.hypot(d1x, d1y) || 1;
    const n1x = -d1y / l1;
    const n1y = d1x / l1;

    // Edge curr->next inward normal
    const d2x = next.x - curr.x;
    const d2y = next.y - curr.y;
    const l2 = Math.hypot(d2x, d2y) || 1;
    const n2x = -d2y / l2;
    const n2y = d2x / l2;

    // For orthogonal corners, sum of both unit inward normals gives the exact inset vertex offset
    inner.push({
      x: curr.x + (n1x + n2x) * insetMm,
      y: curr.y + (n1y + n2y) * insetMm,
    });
  }

  return inner;
}

export function computePlotMetrics(config: ProjectConfig): PlotMetrics {
  const outerVertices = getPlotOuterVertices(config);
  const bw = Math.max(10, config.boundaryWallWidthMm);
  const innerVertices = insetOrthogonalClockwisePolygon(outerVertices, bw);

  const effectiveBreadthMm = Math.max(...outerVertices.map((p) => p.x));
  const effectiveLengthMm = Math.max(...outerVertices.map((p) => p.y));
  const grossAreaSqMm = polygonAreaSqMm(outerVertices);
  const netInnerAreaSqMm = polygonAreaSqMm(innerVertices);

  return {
    outerVertices,
    innerVertices,
    effectiveBreadthMm,
    effectiveLengthMm,
    grossAreaSqMm,
    netInnerAreaSqMm,
    boundaryWallAreaSqMm: Math.max(0, grossAreaSqMm - netInnerAreaSqMm),
  };
}

/**
 * Generates boundary WallSegments along the clockwise plot perimeter.
 * Uses `alignment: 'right'` so boundary wall thickness sits strictly INWARD inside the plot.
 */
export function generateBoundaryWalls(
  config: ProjectConfig,
  idPrefix = 'boundary-wall'
): WallSegment[] {
  const outer = getPlotOuterVertices(config);
  const walls: WallSegment[] = [];

  for (let i = 0; i < outer.length; i++) {
    const start = outer[i];
    const end = outer[(i + 1) % outer.length];
    walls.push({
      id: `${idPrefix}-${i + 1}`,
      start: { ...start },
      end: { ...end },
      thicknessMm: config.boundaryWallWidthMm,
      heightMm: config.defaultWallHeightMm,
      role: 'boundary',
      alignment: 'right',
      locked: false,
    });
  }

  return walls;
}
