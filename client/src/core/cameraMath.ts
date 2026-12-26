import type { CameraState } from '../store/studioStore.ts';
import type { Point2D, WallSegment } from '../types/floorplan.ts';

export interface PlotBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
}

export interface ScrollbarMetrics {
  wsMinX: number;
  wsMinY: number;
  wsW: number;
  wsH: number;
  visW: number;
  visH: number;
  thumbSizeRatioX: number;
  thumbOffsetRatioX: number;
  thumbSizeRatioY: number;
  thumbOffsetRatioY: number;
}

export const MIN_ZOOM_PX_PER_MM = 0.006;
export const MAX_ZOOM_PX_PER_MM = 0.45;

export function getProjectPlotBounds(
  breadthMm: number,
  lengthMm: number,
  walls: WallSegment[]
): PlotBounds {
  let minX = 0;
  let minY = 0;
  let maxX = Math.max(1000, breadthMm);
  let maxY = Math.max(1000, lengthMm);

  for (const w of walls) {
    minX = Math.min(minX, w.start.x, w.end.x);
    minY = Math.min(minY, w.start.y, w.end.y);
    maxX = Math.max(maxX, w.start.x, w.end.x);
    maxY = Math.max(maxY, w.start.y, w.end.y);
  }

  const width = Math.max(1000, maxX - minX);
  const height = Math.max(1000, maxY - minY);
  return {
    minX,
    minY,
    maxX,
    maxY,
    width,
    height,
    centerX: (minX + maxX) / 2,
    centerY: (minY + maxY) / 2,
  };
}

export function computeFitZoom(
  bounds: PlotBounds,
  viewportW: number,
  viewportH: number
): number {
  const pad = 110;
  return Math.max(
    MIN_ZOOM_PX_PER_MM,
    Math.min(
      MAX_ZOOM_PX_PER_MM,
      Math.min(
        Math.max(20, viewportW - pad * 2) / bounds.width,
        Math.max(20, viewportH - pad * 2) / bounds.height
      )
    )
  );
}

export function computeCenteredCameraForViewport(
  zoomPxPerMm: number,
  bounds: PlotBounds,
  viewportW: number,
  viewportH: number
): CameraState {
  const z = Math.max(MIN_ZOOM_PX_PER_MM, Math.min(MAX_ZOOM_PX_PER_MM, zoomPxPerMm));
  return {
    zoomPxPerMm: z,
    panX: viewportW / 2 - bounds.centerX * z,
    panY: viewportH / 2 - bounds.centerY * z,
  };
}

/**
 * Prevents panning/zooming so far away that the entire house vanishes off-screen,
 * while giving ample breathing room to zoom tightly into any room or edge.
 */
export function clampCameraPanToHome(
  panX: number,
  panY: number,
  zoom: number,
  bounds: PlotBounds,
  viewportW: number,
  viewportH: number
): { panX: number; panY: number } {
  if (viewportW < 40 || viewportH < 40) return { panX, panY };

  const visibleAnchorPxX = Math.max(110, Math.min(viewportW * 0.28, 220));
  const visibleAnchorPxY = Math.max(110, Math.min(viewportH * 0.28, 220));

  const minPanX = visibleAnchorPxX - bounds.maxX * zoom;
  const maxPanX = viewportW - visibleAnchorPxX - bounds.minX * zoom;
  const minPanY = visibleAnchorPxY - bounds.maxY * zoom;
  const maxPanY = viewportH - visibleAnchorPxY - bounds.minY * zoom;

  const clampedX =
    minPanX <= maxPanX
      ? Math.max(minPanX, Math.min(maxPanX, panX))
      : (minPanX + maxPanX) / 2;
  const clampedY =
    minPanY <= maxPanY
      ? Math.max(minPanY, Math.min(maxPanY, panY))
      : (minPanY + maxPanY) / 2;

  return { panX: clampedX, panY: clampedY };
}

/**
 * Zooms smoothly around `pivotPx` (or home center when zoomed out / hovering blank canvas),
 * keeping the user's house reliably centered rather than drifting left or right.
 */
export function computeAnchoredZoomCamera(opts: {
  camera: CameraState;
  nextZoom: number;
  pivotPx: Point2D;
  viewportW: number;
  viewportH: number;
  bounds: PlotBounds;
  anchorToCenterIfOutsideHome?: boolean;
}): CameraState {
  const { camera, viewportW, viewportH, bounds } = opts;
  const nextZoom = Math.max(
    MIN_ZOOM_PX_PER_MM,
    Math.min(MAX_ZOOM_PX_PER_MM, opts.nextZoom)
  );
  const fitZ = computeFitZoom(bounds, viewportW, viewportH);

  // When zooming back out to fit/overview, lock the house center back cleanly on mid-center
  if (nextZoom <= fitZ * 1.06) {
    return computeCenteredCameraForViewport(nextZoom, bounds, viewportW, viewportH);
  }

  let pivotX = opts.pivotPx.x;
  let pivotY = opts.pivotPx.y;

  if (opts.anchorToCenterIfOutsideHome) {
    const worldX = (pivotX - camera.panX) / camera.zoomPxPerMm;
    const worldY = (pivotY - camera.panY) / camera.zoomPxPerMm;
    const marginX = Math.max(bounds.width * 0.28, 1800);
    const marginY = Math.max(bounds.height * 0.28, 1800);
    const insideHomeNeighborhood =
      worldX >= bounds.minX - marginX &&
      worldX <= bounds.maxX + marginX &&
      worldY >= bounds.minY - marginY &&
      worldY <= bounds.maxY + marginY;
    if (!insideHomeNeighborhood) {
      pivotX = viewportW / 2;
      pivotY = viewportH / 2;
    }
  }

  const scaleRatio = nextZoom / camera.zoomPxPerMm;
  const rawPanX = pivotX - (pivotX - camera.panX) * scaleRatio;
  const rawPanY = pivotY - (pivotY - camera.panY) * scaleRatio;

  const clamped = clampCameraPanToHome(
    rawPanX,
    rawPanY,
    nextZoom,
    bounds,
    viewportW,
    viewportH
  );

  return {
    zoomPxPerMm: nextZoom,
    panX: clamped.panX,
    panY: clamped.panY,
  };
}

export function getWorkspaceScrollBounds(
  bounds: PlotBounds,
  camera: CameraState,
  viewportW: number,
  viewportH: number
): ScrollbarMetrics {
  const z = Math.max(MIN_ZOOM_PX_PER_MM, camera.zoomPxPerMm);
  const padX = Math.max(bounds.width * 0.75, 4500);
  const padY = Math.max(bounds.height * 0.75, 4500);

  const visW = Math.max(100, viewportW / z);
  const visH = Math.max(100, viewportH / z);
  const visLeft = -camera.panX / z;
  const visTop = -camera.panY / z;

  const wsMinX = Math.min(bounds.minX - padX, visLeft);
  const wsMaxX = Math.max(bounds.maxX + padX, visLeft + visW);
  const wsMinY = Math.min(bounds.minY - padY, visTop);
  const wsMaxY = Math.max(bounds.maxY + padY, visTop + visH);

  const wsW = Math.max(visW + 1, wsMaxX - wsMinX);
  const wsH = Math.max(visH + 1, wsMaxY - wsMinY);

  const thumbSizeRatioX = Math.max(0.14, Math.min(0.92, visW / wsW));
  const thumbSizeRatioY = Math.max(0.14, Math.min(0.92, visH / wsH));
  const thumbOffsetRatioX = Math.max(
    0,
    Math.min(1, (visLeft - wsMinX) / Math.max(1, wsW - visW))
  );
  const thumbOffsetRatioY = Math.max(
    0,
    Math.min(1, (visTop - wsMinY) / Math.max(1, wsH - visH))
  );

  return {
    wsMinX,
    wsMinY,
    wsW,
    wsH,
    visW,
    visH,
    thumbSizeRatioX,
    thumbOffsetRatioX,
    thumbSizeRatioY,
    thumbOffsetRatioY,
  };
}

export const ORBIT_CAMERA_FOV_DEG = 48;
export const DEFAULT_WALK_FOV_DEG = 80;

/**
 * Computes an aspect-aware vertical FOV for first-person Walk mode so the room
 * never feels zoomed-in or tunnel-visioned, especially in narrower Split view panes.
 */
export function computeEffectiveWalkFovDeg(
  baseWalkFovDeg: number,
  aspect: number
): number {
  const safeBase = Math.max(55, Math.min(102, baseWalkFovDeg));
  const safeAspect = Math.max(0.45, aspect || 1);
  if (safeAspect >= 1.25) return safeBase;

  const boost = Math.min(1.45, 1.25 / safeAspect);
  const rad = 2 * Math.atan(Math.tan((safeBase * Math.PI) / 360) * boost);
  return Math.max(safeBase, Math.min(106, (rad * 180) / Math.PI));
}

export function computeHorizontalFovDeg(
  verticalFovDeg: number,
  aspect: number
): number {
  const vRad = (verticalFovDeg * Math.PI) / 180;
  const hRad = 2 * Math.atan(Math.tan(vRad / 2) * Math.max(0.3, aspect || 1));
  return (hRad * 180) / Math.PI;
}

/**
 * Picks the best open starting room & yaw direction for 3D Walk mode
 * so the camera looks into the spacious center rather than a close wall.
 */
export function computeDefaultWalkPose(
  rooms: Array<{
    type: string;
    areaSqMm: number;
    center: Point2D;
  }>,
  plotCenterX: number,
  plotCenterZ: number
): { x: number; y: number; z: number; yaw: number; pitch: number } {
  if (!rooms || rooms.length === 0) {
    return { x: plotCenterX, y: 1.65, z: plotCenterZ, yaw: 0, pitch: -0.04 };
  }

  const preferred = rooms.filter(
    (r) => r.type === 'living' || r.type === 'dining' || r.type === 'hallway'
  );
  const pool = preferred.length > 0 ? preferred : rooms;
  const best = pool.reduce((a, b) => (b.areaSqMm > a.areaSqMm ? b : a), pool[0]);

  const x = best.center.x * 0.001;
  const z = best.center.y * 0.001;
  const dx = plotCenterX - x;
  const dz = plotCenterZ - z;

  // Three.js camera forward vector at yaw is (-sin(yaw), 0, -cos(yaw))
  const yaw =
    Math.hypot(dx, dz) >= 0.45 ? Math.atan2(-dx, -dz) : 0;

  return { x, y: 1.65, z, yaw, pitch: -0.04 };
}
