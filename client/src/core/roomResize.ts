import type { Point2D, RoomZone, WallSegment } from '../types/floorplan.ts';
import { detectRooms } from './roomDetector.ts';

export interface RoomResizeCapability {
  canResizeWidth: boolean;
  canResizeHeight: boolean;
  widthEdgeSide: 'right' | 'left' | null;
  heightEdgeSide: 'bottom' | 'top' | null;
}

function getPolygonBBox(poly: Point2D[]) {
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
  return { minX, minY, maxX, maxY };
}

function intervalOverlap(a0: number, a1: number, b0: number, b1: number): number {
  return Math.min(Math.max(a0, a1), Math.max(b0, b1)) - Math.max(Math.min(a0, a1), Math.min(b0, b1));
}

function getWallsAlongSide(
  walls: WallSegment[],
  axis: 'v' | 'h',
  coord: number,
  spanMin: number,
  spanMax: number
): WallSegment[] {
  return walls.filter((w) => {
    if (axis === 'v') {
      if (Math.abs(w.start.x - w.end.x) > 12) return false;
      const wx = (w.start.x + w.end.x) / 2;
      if (Math.abs(wx - coord) > 22) return false;
      return intervalOverlap(w.start.y, w.end.y, spanMin, spanMax) >= 60;
    } else {
      if (Math.abs(w.start.y - w.end.y) > 12) return false;
      const wy = (w.start.y + w.end.y) / 2;
      if (Math.abs(wy - coord) > 22) return false;
      return intervalOverlap(w.start.x, w.end.x, spanMin, spanMax) >= 60;
    }
  });
}

function isSideMovable(sideWalls: WallSegment[]): boolean {
  return (
    sideWalls.length > 0 &&
    sideWalls.every((w) => w.role !== 'boundary' && !w.locked)
  );
}

/**
 * Determines which width/height walls of a room can be adjusted cleanly
 * without touching locked or exterior boundary walls.
 */
export function getRoomResizeCapability(
  room: RoomZone,
  walls: WallSegment[]
): RoomResizeCapability {
  const { minX, minY, maxX, maxY } = getPolygonBBox(room.polygon);
  const rightWalls = getWallsAlongSide(walls, 'v', maxX, minY, maxY);
  const leftWalls = getWallsAlongSide(walls, 'v', minX, minY, maxY);
  const bottomWalls = getWallsAlongSide(walls, 'h', maxY, minX, maxX);
  const topWalls = getWallsAlongSide(walls, 'h', minY, minX, maxX);

  const rightOk = isSideMovable(rightWalls);
  const leftOk = isSideMovable(leftWalls);
  const bottomOk = isSideMovable(bottomWalls);
  const topOk = isSideMovable(topWalls);

  return {
    canResizeWidth: rightOk || leftOk,
    canResizeHeight: bottomOk || topOk,
    widthEdgeSide: rightOk ? 'right' : leftOk ? 'left' : null,
    heightEdgeSide: bottomOk ? 'bottom' : topOk ? 'top' : null,
  };
}

function hasCrossingPerpWall(
  walls: WallSegment[],
  movingVert: boolean,
  coord: number,
  jointPos: number,
  excludeIds: Set<string>
): boolean {
  let hasNegSide = false;
  let hasPosSide = false;
  for (const w of walls) {
    if (excludeIds.has(w.id)) continue;
    if (movingVert) {
      if (Math.abs(w.start.y - w.end.y) > 12) continue;
      const wy = (w.start.y + w.end.y) / 2;
      if (Math.abs(wy - jointPos) > 14) continue;
      const wMinX = Math.min(w.start.x, w.end.x);
      const wMaxX = Math.max(w.start.x, w.end.x);
      if (wMinX < coord - 30 && wMaxX >= coord - 14) hasNegSide = true;
      if (wMaxX > coord + 30 && wMinX <= coord + 14) hasPosSide = true;
    } else {
      if (Math.abs(w.start.x - w.end.x) > 12) continue;
      const wx = (w.start.x + w.end.x) / 2;
      if (Math.abs(wx - jointPos) > 14) continue;
      const wMinY = Math.min(w.start.y, w.end.y);
      const wMaxY = Math.max(w.start.y, w.end.y);
      if (wMinY < coord - 30 && wMaxY >= coord - 14) hasNegSide = true;
      if (wMaxY > coord + 30 && wMinY <= coord + 14) hasPosSide = true;
    }
  }
  return hasNegSide && hasPosSide;
}

function shiftSingleAxis(
  walls: WallSegment[],
  room: RoomZone,
  axis: 'width' | 'height',
  targetClearMm: number
): { walls: WallSegment[]; moved: boolean } {
  const currentClear = axis === 'width' ? room.widthMm : room.heightMm;
  const delta = targetClearMm - currentClear;
  if (!Number.isFinite(targetClearMm) || targetClearMm < 350 || Math.abs(delta) < 1) {
    return { walls, moved: false };
  }

  const cap = getRoomResizeCapability(room, walls);
  const side = axis === 'width' ? cap.widthEdgeSide : cap.heightEdgeSide;
  if (!side) return { walls, moved: false };

  const bbox = getPolygonBBox(room.polygon);
  const movingVert = axis === 'width';
  const oldCoord =
    side === 'right'
      ? bbox.maxX
      : side === 'left'
        ? bbox.minX
        : side === 'bottom'
          ? bbox.maxY
          : bbox.minY;
  const signedShift =
    side === 'right' || side === 'bottom' ? delta : -delta;

  const seedWalls = getWallsAlongSide(
    walls,
    movingVert ? 'v' : 'h',
    oldCoord,
    movingVert ? bbox.minY : bbox.minX,
    movingVert ? bbox.maxY : bbox.maxX
  );
  if (seedWalls.length === 0 || !isSideMovable(seedWalls)) {
    return { walls, moved: false };
  }

  // Expand to contiguous collinear movable wall segments so shared partitions stay straight
  // (stop across intersections that have continuous walls on BOTH opposite sides)
  const chainIds = new Set(seedWalls.map((w) => w.id));
  let expanded = true;
  while (expanded) {
    expanded = false;
    for (const w of walls) {
      if (chainIds.has(w.id) || w.role === 'boundary' || w.locked) continue;
      if (movingVert) {
        if (Math.abs(w.start.x - w.end.x) > 12) continue;
        if (Math.abs((w.start.x + w.end.x) / 2 - oldCoord) > 14) continue;
      } else {
        if (Math.abs(w.start.y - w.end.y) > 12) continue;
        if (Math.abs((w.start.y + w.end.y) / 2 - oldCoord) > 14) continue;
      }

      const endpoints = movingVert ? [w.start.y, w.end.y] : [w.start.x, w.end.x];
      const touchesChain = walls.some((cw) => {
        if (!chainIds.has(cw.id)) return false;
        const cEnds = movingVert ? [cw.start.y, cw.end.y] : [cw.start.x, cw.end.x];
        for (const p1 of endpoints) {
          for (const p2 of cEnds) {
            if (Math.abs(p1 - p2) <= 10) {
              if (!hasCrossingPerpWall(walls, movingVert, oldCoord, p1, chainIds)) {
                return true;
              }
            }
          }
        }
        return false;
      });
      if (touchesChain) {
        chainIds.add(w.id);
        expanded = true;
      }
    }
  }

  // Determine contiguous span along perpendicular axis
  let chainMin = Infinity;
  let chainMax = -Infinity;
  for (const w of walls) {
    if (!chainIds.has(w.id)) continue;
    const p0 = movingVert ? w.start.y : w.start.x;
    const p1 = movingVert ? w.end.y : w.end.x;
    chainMin = Math.min(chainMin, p0, p1);
    chainMax = Math.max(chainMax, p0, p1);
  }

  // Compute safe interior bounds strictly inside outer plot boundaries & neighboring walls
  let plotMin = Infinity;
  let plotMax = -Infinity;
  for (const w of walls) {
    if (w.role !== 'boundary') continue;
    if (movingVert) {
      plotMin = Math.min(plotMin, w.start.x, w.end.x);
      plotMax = Math.max(plotMax, w.start.x, w.end.x);
    } else {
      plotMin = Math.min(plotMin, w.start.y, w.end.y);
      plotMax = Math.max(plotMax, w.start.y, w.end.y);
    }
  }
  const minClearNeighbor = 450;
  let allowedMin = Number.isFinite(plotMin) ? plotMin + minClearNeighbor : -Infinity;
  let allowedMax = Number.isFinite(plotMax) ? plotMax - minClearNeighbor : Infinity;

  for (const other of walls) {
    if (chainIds.has(other.id)) continue;
    if (movingVert) {
      if (Math.abs(other.start.x - other.end.x) <= 12) {
        const ox = (other.start.x + other.end.x) / 2;
        if (intervalOverlap(other.start.y, other.end.y, chainMin + 25, chainMax - 25) > 10) {
          if (ox < oldCoord - 20) allowedMin = Math.max(allowedMin, ox + minClearNeighbor);
          if (ox > oldCoord + 20) allowedMax = Math.min(allowedMax, ox - minClearNeighbor);
        }
      }
    } else {
      if (Math.abs(other.start.y - other.end.y) <= 12) {
        const oy = (other.start.y + other.end.y) / 2;
        if (intervalOverlap(other.start.x, other.end.x, chainMin + 25, chainMax - 25) > 10) {
          if (oy < oldCoord - 20) allowedMin = Math.max(allowedMin, oy + minClearNeighbor);
          if (oy > oldCoord + 20) allowedMax = Math.min(allowedMax, oy - minClearNeighbor);
        }
      }
    }
  }

  // Also prevent shrinking any perpendicular interior wall that ends at oldCoord below minClearNeighbor
  for (const other of walls) {
    if (chainIds.has(other.id) || other.role === 'boundary') continue;
    if (movingVert) {
      const sTouches =
        Math.abs(other.start.x - oldCoord) <= 12 &&
        other.start.y >= chainMin - 12 &&
        other.start.y <= chainMax + 12;
      const eTouches =
        Math.abs(other.end.x - oldCoord) <= 12 &&
        other.end.y >= chainMin - 12 &&
        other.end.y <= chainMax + 12;
      if (sTouches && !eTouches) {
        if (other.end.x < oldCoord - 40) allowedMin = Math.max(allowedMin, other.end.x + minClearNeighbor);
        if (other.end.x > oldCoord + 40) allowedMax = Math.min(allowedMax, other.end.x - minClearNeighbor);
      } else if (eTouches && !sTouches) {
        if (other.start.x < oldCoord - 40) allowedMin = Math.max(allowedMin, other.start.x + minClearNeighbor);
        if (other.start.x > oldCoord + 40) allowedMax = Math.min(allowedMax, other.start.x - minClearNeighbor);
      }
    } else {
      const sTouches =
        Math.abs(other.start.y - oldCoord) <= 12 &&
        other.start.x >= chainMin - 12 &&
        other.start.x <= chainMax + 12;
      const eTouches =
        Math.abs(other.end.y - oldCoord) <= 12 &&
        other.end.x >= chainMin - 12 &&
        other.end.x <= chainMax + 12;
      if (sTouches && !eTouches) {
        if (other.end.y < oldCoord - 40) allowedMin = Math.max(allowedMin, other.end.y + minClearNeighbor);
        if (other.end.y > oldCoord + 40) allowedMax = Math.min(allowedMax, other.end.y - minClearNeighbor);
      } else if (eTouches && !sTouches) {
        if (other.start.y < oldCoord - 40) allowedMin = Math.max(allowedMin, other.start.y + minClearNeighbor);
        if (other.start.y > oldCoord + 40) allowedMax = Math.min(allowedMax, other.start.y - minClearNeighbor);
      }
    }
  }

  const finalCoord = Math.round(
    Math.max(allowedMin, Math.min(allowedMax, oldCoord + signedShift))
  );
  if (Math.abs(finalCoord - oldCoord) < 2) {
    return { walls, moved: false };
  }

  const nextWalls = walls.map((w) => {
    if (chainIds.has(w.id)) {
      return movingVert
        ? {
            ...w,
            start: { ...w.start, x: finalCoord },
            end: { ...w.end, x: finalCoord },
          }
        : {
            ...w,
            start: { ...w.start, y: finalCoord },
            end: { ...w.end, y: finalCoord },
          };
    }

    let nextS = w.start;
    let nextE = w.end;

    if (movingVert) {
      const isCollinearBoundarySplit =
        w.role !== 'boundary' || Math.abs(w.start.y - w.end.y) <= 12;
      if (
        isCollinearBoundarySplit &&
        Math.abs(w.start.x - oldCoord) <= 12 &&
        w.start.y >= chainMin - 12 &&
        w.start.y <= chainMax + 12
      ) {
        nextS = { ...w.start, x: finalCoord };
      }
      if (
        isCollinearBoundarySplit &&
        Math.abs(w.end.x - oldCoord) <= 12 &&
        w.end.y >= chainMin - 12 &&
        w.end.y <= chainMax + 12
      ) {
        nextE = { ...w.end, x: finalCoord };
      }
    } else {
      const isCollinearBoundarySplit =
        w.role !== 'boundary' || Math.abs(w.start.x - w.end.x) <= 12;
      if (
        isCollinearBoundarySplit &&
        Math.abs(w.start.y - oldCoord) <= 12 &&
        w.start.x >= chainMin - 12 &&
        w.start.x <= chainMax + 12
      ) {
        nextS = { ...w.start, y: finalCoord };
      }
      if (
        isCollinearBoundarySplit &&
        Math.abs(w.end.y - oldCoord) <= 12 &&
        w.end.x >= chainMin - 12 &&
        w.end.x <= chainMax + 12
      ) {
        nextE = { ...w.end, y: finalCoord };
      }
    }

    if (nextS !== w.start || nextE !== w.end) {
      return { ...w, start: nextS, end: nextE };
    }
    return w;
  });

  return { walls: nextWalls, moved: true };
}

/**
 * Resizes a detected room's clear width/height by adjusting interior walls
 * inward/outward without moving exterior plot boundaries, keeping neighbors intact.
 */
export function resizeRoomByDimensions(
  walls: WallSegment[],
  rooms: RoomZone[],
  roomId: string,
  target: { widthMm?: number; heightMm?: number }
): { walls: WallSegment[]; rooms: RoomZone[]; resized: boolean; activeRoomId: string } {
  let workingWalls = walls;
  let workingRooms = rooms;
  let currentRoom = workingRooms.find((r) => r.id === roomId);
  if (!currentRoom) {
    return { walls, rooms, resized: false, activeRoomId: roomId };
  }

  let anyMoved = false;

  if (
    target.widthMm !== undefined &&
    Math.abs(target.widthMm - currentRoom.widthMm) >= 2
  ) {
    const res = shiftSingleAxis(workingWalls, currentRoom, 'width', target.widthMm);
    if (res.moved) {
      workingWalls = res.walls;
      workingRooms = detectRooms(workingWalls, workingRooms);
      currentRoom =
        workingRooms.find((r) => r.id === roomId) ?? currentRoom;
      anyMoved = true;
    }
  }

  if (
    target.heightMm !== undefined &&
    Math.abs(target.heightMm - currentRoom.heightMm) >= 2
  ) {
    const res = shiftSingleAxis(workingWalls, currentRoom, 'height', target.heightMm);
    if (res.moved) {
      workingWalls = res.walls;
      workingRooms = detectRooms(workingWalls, workingRooms);
      currentRoom =
        workingRooms.find((r) => r.id === roomId) ?? currentRoom;
      anyMoved = true;
    }
  }

  return {
    walls: workingWalls,
    rooms: workingRooms,
    resized: anyMoved,
    activeRoomId: currentRoom.id,
  };
}
