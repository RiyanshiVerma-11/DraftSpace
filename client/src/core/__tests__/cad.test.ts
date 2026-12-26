import { describe, expect, it } from 'vitest';
import { getDefaultConfigForUnit, toMm } from '../units.ts';
import { generateBoundaryWalls } from '../plotGenerator.ts';
import { createLShapeWalls, createRectangleWalls } from '../shapes.ts';
import {
  addShapeWallsWithMerge,
  addWallWithMerge,
  findAxisWallClearances,
} from '../wallOps.ts';
import { detectRooms } from '../roomDetector.ts';

describe('Collinear merge & shape placement', () => {
  it('merges a rectangle placed flush against boundary walls without duplicating them', () => {
    const cfg = getDefaultConfigForUnit('ft');
    cfg.breadthMm = toMm(30, 'ft');
    cfg.lengthMm = toMm(40, 'ft');
    const boundary = generateBoundaryWalls(cfg);

    // Place a 15 x 15 ft room in top-left corner touching top and left boundary walls
    const roomRect = createRectangleWalls({
      origin: { x: 0, y: 0 },
      widthMm: toMm(15, 'ft'),
      depthMm: toMm(15, 'ft'),
      thicknessMm: cfg.innerWallWidthMm,
      heightMm: cfg.defaultWallHeightMm,
      role: 'interior',
      alignment: 'center',
    });

    const combined = addShapeWallsWithMerge(boundary, roomRect);
    const boundarySegments = combined.filter((w) => w.role === 'boundary');
    const interiorSegments = combined.filter((w) => w.role === 'interior');

    // Only the 2 interior edges (right & bottom of the 15x15 room) should be added!
    expect(interiorSegments).toHaveLength(2);
    // Boundary walls split cleanly at 15 ft
    expect(boundarySegments.length).toBeGreaterThanOrEqual(6);
  });

  it('supports placing an L-shape room inside the plot', () => {
    const cfg = getDefaultConfigForUnit('m');
    const boundary = generateBoundaryWalls(cfg);
    const lRoom = createLShapeWalls({
      origin: { x: 1000, y: 1000 },
      widthMm: 5000,
      depthMm: 6000,
      cutoutWidthMm: 2000,
      cutoutDepthMm: 2500,
      corner: 'tr',
      thicknessMm: cfg.innerWallWidthMm,
      heightMm: cfg.defaultWallHeightMm,
    });
    const combined = addShapeWallsWithMerge(boundary, lRoom);
    expect(combined.filter((w) => w.role === 'interior')).toHaveLength(6);
  });
});

describe('Automatic room detection', () => {
  it('detects 1 enclosed room for empty boundary and 2 rooms when split by interior wall', () => {
    const cfg = getDefaultConfigForUnit('m');
    cfg.breadthMm = 10000;
    cfg.lengthMm = 12000;
    const boundary = generateBoundaryWalls(cfg);

    const rooms1 = detectRooms(boundary);
    expect(rooms1).toHaveLength(1);

    // Split horizontally at y = 5000
    const withSplit = addWallWithMerge(boundary, {
      id: 'split-1',
      start: { x: 0, y: 5000 },
      end: { x: 10000, y: 5000 },
      thicknessMm: cfg.innerWallWidthMm,
      heightMm: cfg.defaultWallHeightMm,
      role: 'interior',
      alignment: 'center',
    });

    const rooms2 = detectRooms(withSplit);
    expect(rooms2).toHaveLength(2);
  });

  it('computes live above/below/left/right wall clearances from any point', () => {
    const cfg = getDefaultConfigForUnit('cm');
    cfg.breadthMm = 7000; // 700 cm
    cfg.lengthMm = 17000; // 1700 cm
    const boundary = generateBoundaryWalls(cfg);

    const clr = findAxisWallClearances({ x: 3000, y: 5000 }, boundary);
    expect(clr.up?.distMm).toBeCloseTo(5000, 1);
    expect(clr.down?.distMm).toBeCloseTo(12000, 1);
    expect(clr.left?.distMm).toBeCloseTo(3000, 1);
    expect(clr.right?.distMm).toBeCloseTo(4000, 1);
  });
});
