import { FURNITURE_CATALOG } from './furnitureCatalog.ts';
import { dist, lerp, pointInPolygon } from './geometry.ts';
import type {
  FurnitureItem,
  Opening,
  Point2D,
  RoomZone,
  WallSegment,
} from '../types/floorplan.ts';

function catalogById(id: string) {
  return FURNITURE_CATALOG.find((f) => f.catalogId === id)!;
}

function getRoomBounds(room: RoomZone): {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  cx: number;
  cy: number;
  w: number;
  h: number;
} {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of room.polygon) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return {
    minX,
    maxX,
    minY,
    maxY,
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
    w: maxX - minX,
    h: maxY - minY,
  };
}

function getNearbyDoorPoints(
  room: RoomZone,
  walls: WallSegment[],
  openings: Opening[]
): Point2D[] {
  const b = getRoomBounds(room);
  const pts: Point2D[] = [];
  for (const op of openings) {
    const host = walls.find((w) => w.id === op.wallId);
    if (!host) continue;
    const c = lerp(host.start, host.end, op.offsetRatio);
    if (
      c.x >= b.minX - 500 &&
      c.x <= b.maxX + 500 &&
      c.y >= b.minY - 500 &&
      c.y <= b.maxY + 500
    ) {
      pts.push(c);
    }
  }
  return pts;
}

function isClearOfDoors(
  pt: Point2D,
  doorPts: Point2D[],
  minClearMm = 950
): boolean {
  return doorPts.every((d) => dist(pt, d) >= minClearMm);
}

/**
 * Generates an architecturally sensible furniture arrangement inside the given room,
 * automatically adapting scale to room bounds and avoiding door swing areas.
 */
export function generateAutoFurnishForRoom(
  room: RoomZone,
  walls: WallSegment[],
  openings: Opening[]
): Array<Omit<FurnitureItem, 'id'>> {
  const b = getRoomBounds(room);
  const pad = 260;
  const doorPts = getNearbyDoorPoints(room, walls, openings);
  const items: Array<Omit<FurnitureItem, 'id'>> = [];

  const pushIfInside = (
    catalogId: string,
    x: number,
    y: number,
    rotationDeg = 0,
    scaleToFit = true
  ) => {
    const cat = catalogById(catalogId);
    if (!cat) return;
    let w = cat.widthMm;
    let d = cat.depthMm;
    if (scaleToFit) {
      const maxAllowW = Math.max(400, b.w - pad * 2);
      const maxAllowD = Math.max(400, b.h - pad * 2);
      const rot90 = Math.abs(rotationDeg % 180) === 90;
      const effW = rot90 ? d : w;
      const effD = rot90 ? w : d;
      if (effW > maxAllowW || effD > maxAllowD) {
        const s = Math.min(maxAllowW / effW, maxAllowD / effD, 1);
        w = Math.round(w * s);
        d = Math.round(d * s);
      }
    }
    const clampedX = Math.max(b.minX + pad, Math.min(b.maxX - pad, x));
    const clampedY = Math.max(b.minY + pad, Math.min(b.maxY - pad, y));
    if (!pointInPolygon({ x: clampedX, y: clampedY }, room.polygon)) return;

    items.push({
      catalogId: cat.catalogId,
      name: cat.name,
      category: cat.category,
      x: clampedX,
      y: clampedY,
      widthMm: w,
      depthMm: d,
      heightMm: cat.heightMm,
      rotationDeg,
    });
  };

  const type = room.type;

  if (/\b(?:puja|pooja|mandir|temple|prayer)\b/i.test(room.name)) {
    const pujaCat = catalogById('puja-temple');
    pushIfInside(
      'puja-temple',
      b.cx,
      b.minY + pad * 0.6 + pujaCat.depthMm / 2,
      0
    );
    return items;
  }

  if (type === 'bedroom' || type === 'custom') {
    const bedId = b.w >= 3000 && b.h >= 3000 ? 'bed-queen' : 'bed-single';
    const bedCat = catalogById(bedId);
    // Try placing bed headboard along top wall or bottom wall whichever is clearer of doors
    const topPos = { x: b.cx, y: b.minY + pad + bedCat.depthMm / 2 };
    const botPos = { x: b.cx, y: b.maxY - pad - bedCat.depthMm / 2 };
    const useTop =
      isClearOfDoors(topPos, doorPts, 900) ||
      !isClearOfDoors(botPos, doorPts, 900);

    if (useTop) {
      pushIfInside(bedId, topPos.x, topPos.y, 0);
    } else {
      pushIfInside(bedId, botPos.x, botPos.y, 180);
    }

    // Add wardrobe if room has space
    if (b.w >= 3100 && b.h >= 2800) {
      const ward = catalogById('wardrobe');
      const wardLeft = { x: b.minX + pad + ward.depthMm / 2, y: b.cy };
      if (isClearOfDoors(wardLeft, doorPts, 850)) {
        pushIfInside('wardrobe', wardLeft.x, wardLeft.y, 90);
      } else {
        pushIfInside('wardrobe', b.maxX - pad - ward.depthMm / 2, b.cy, 270);
      }
    }
    return items;
  }

  if (type === 'living') {
    const sofaId = b.w >= 3800 ? 'sofa-3seat' : 'armchair';
    const sofaCat = catalogById(sofaId);
    const tvCat = catalogById('tv-console');

    const topCenter = { x: b.cx, y: b.minY + pad + sofaCat.depthMm / 2 };
    const botCenter = { x: b.cx, y: b.maxY - pad - tvCat.depthMm / 2 };
    pushIfInside(sofaId, topCenter.x, topCenter.y, 0);
    if (b.h >= 2600) {
      pushIfInside('coffee-table', b.cx, b.cy, 0);
    }
    if (b.h >= 3000) {
      pushIfInside('tv-console', botCenter.x, botCenter.y, 180);
    }
    return items;
  }

  if (type === 'dining') {
    const diningId = b.w >= 3400 && b.h >= 3000 ? 'dining-6' : 'dining-4';
    pushIfInside(diningId, b.cx, b.cy, b.w < b.h ? 90 : 0);
    return items;
  }

  if (type === 'kitchen') {
    const counter = catalogById('kitchen-counter');
    const hob = catalogById('stove-hob');
    const fridge = catalogById('fridge');
    if (b.w >= 2800 && b.h >= 2400) {
      const lCab = catalogById('kitchen-cabinet-l');
      const lW = Math.min(lCab.widthMm, Math.max(1100, b.w - pad * 2 - fridge.widthMm - 180));
      const lD = Math.min(lCab.depthMm, Math.max(1100, b.h - pad * 2));
      const cx = b.minX + pad + lW / 2;
      const cy = b.minY + pad + lD / 2;
      if (pointInPolygon({ x: cx, y: cy }, room.polygon)) {
        // rot=180 + mirror=true places back along top wall and wing along left wall (┌)
        items.push({
          catalogId: lCab.catalogId,
          name: lCab.name,
          category: lCab.category,
          x: cx,
          y: cy,
          widthMm: lW,
          depthMm: lD,
          heightMm: lCab.heightMm,
          rotationDeg: 180,
          cabinetMirror: true,
          cabinetShowHob: true,
        });
      }
      pushIfInside(
        'fridge',
        b.maxX - pad - fridge.widthMm / 2,
        b.minY + pad + fridge.depthMm / 2,
        0
      );
      if (/\bopen\b/i.test(room.name) && b.h >= 2900) {
        const slab = catalogById('kitchen-open-slab');
        const slabW = Math.min(slab.widthMm, Math.max(1000, b.w - pad * 2 - 900));
        const sx = b.minX + pad + slabW / 2;
        const sy = b.maxY - pad - slab.depthMm / 2;
        if (pointInPolygon({ x: sx, y: sy }, room.polygon)) {
          items.push({
            catalogId: slab.catalogId,
            name: slab.name,
            category: slab.category,
            x: sx,
            y: sy,
            widthMm: slabW,
            depthMm: slab.depthMm,
            heightMm: slab.heightMm,
            rotationDeg: 0,
            cabinetRaisedLedge: true,
          });
        }
      }
      return items;
    }

    pushIfInside(
      'kitchen-counter',
      b.cx - 350,
      b.minY + pad + counter.depthMm / 2,
      0
    );
    if (b.w >= 2600) {
      pushIfInside(
        'fridge',
        b.maxX - pad - fridge.widthMm / 2,
        b.minY + pad + fridge.depthMm / 2,
        0
      );
    }
    if (b.h >= 2400) {
      pushIfInside(
        'stove-hob',
        b.minX + pad + hob.depthMm / 2,
        b.cy + 200,
        90
      );
    }
    return items;
  }

  if (type === 'bathroom') {
    const wc = catalogById('toilet');
    const sink = catalogById('vanity-sink');
    const shower = catalogById('shower');
    pushIfInside(
      'toilet',
      b.minX + pad + wc.widthMm / 2,
      b.minY + pad + wc.depthMm / 2,
      0
    );
    pushIfInside(
      'vanity-sink',
      b.maxX - pad - sink.widthMm / 2,
      b.minY + pad + sink.depthMm / 2,
      0
    );
    if (b.h >= 2200) {
      pushIfInside(
        'shower',
        b.maxX - pad - shower.widthMm / 2,
        b.maxY - pad - shower.depthMm / 2,
        0
      );
    }
    return items;
  }

  if (type === 'study') {
    const desk = catalogById('study-desk');
    pushIfInside('study-desk', b.cx, b.minY + pad + desk.depthMm / 2 + 80, 0);
    if (b.w >= 2800) {
      const ward = catalogById('wardrobe');
      pushIfInside('wardrobe', b.maxX - pad - ward.depthMm / 2, b.cy, 270);
    }
    return items;
  }

  // Fallback for hallway/balcony/garage: minimal seating if large enough
  if (b.w >= 1800 && b.h >= 1800) {
    pushIfInside('armchair', b.cx, b.cy, 0);
  }
  return items;
}
