import { describe, expect, it } from 'vitest';
import { buildFloorPlanSvg } from '../exporter.ts';
import { generateBoundaryWalls } from '../plotGenerator.ts';
import { detectRooms } from '../roomDetector.ts';
import { createSquareWalls } from '../shapes.ts';
import { getDefaultConfigForUnit, toMm } from '../units.ts';
import { addShapeWallsWithMerge } from '../wallOps.ts';
import type { FloorPlanProject } from '../../types/floorplan.ts';

describe('Full floor-plan workflow pipeline', () => {
  it('supports parametric setup -> square room merge -> room preservation -> SVG export', () => {
    const cfg = getDefaultConfigForUnit('ft');
    cfg.breadthMm = toMm(30, 'ft');
    cfg.lengthMm = toMm(40, 'ft');
    cfg.facing = 'west';
    cfg.boundaryWallWidthMm = toMm(0.75, 'ft');
    cfg.innerWallWidthMm = toMm(0.38, 'ft');

    const boundary = generateBoundaryWalls(cfg);
    const squareRoom = createSquareWalls({
      origin: { x: 0, y: 0 },
      widthMm: toMm(12, 'ft'),
      thicknessMm: cfg.innerWallWidthMm,
      heightMm: cfg.defaultWallHeightMm,
      role: 'interior',
      alignment: 'center',
    });

    const walls = addShapeWallsWithMerge(boundary, squareRoom);
    const initialRooms = detectRooms(walls);
    expect(initialRooms.length).toBe(2);

    // Rename one room and re-detect to confirm identity persists
    initialRooms[0].name = 'Master Bedroom';
    initialRooms[0].type = 'bedroom';
    const reDetected = detectRooms(walls, initialRooms);
    expect(reDetected.some((r) => r.name === 'Master Bedroom')).toBe(true);

    const project: FloorPlanProject = {
      id: 'test-proj',
      name: 'West Facing 30x40',
      config: cfg,
      walls,
      openings: [],
      rooms: reDetected,
      furniture: [
        {
          id: 'f1',
          catalogId: 'bed-queen',
          name: 'Queen Bed',
          category: 'bedroom',
          x: 2000,
          y: 2000,
          widthMm: 1524,
          depthMm: 2032,
          heightMm: 550,
          rotationDeg: 0,
        },
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const svg = buildFloorPlanSvg(project);
    expect(svg).toContain('<svg');
    expect(svg).toContain('Master Bedroom');
    expect(svg).toContain('<g id="walls">');
    expect(svg).toContain('<g id="furniture">');
  });
});
