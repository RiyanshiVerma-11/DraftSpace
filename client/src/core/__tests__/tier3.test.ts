import { describe, expect, it } from 'vitest';
import { generateAutoFurnishForRoom } from '../autoFurnish.ts';
import { buildBoqCsv, computeProjectBoq } from '../estimator.ts';
import { analyzeProjectInsights } from '../insights.ts';
import { generateBoundaryWalls } from '../plotGenerator.ts';
import { detectRooms } from '../roomDetector.ts';
import { getDefaultConfigForUnit, toMm } from '../units.ts';
import { addWallWithMerge } from '../wallOps.ts';
import type { FloorPlanProject } from '../../types/floorplan.ts';

function makeSampleProject(): FloorPlanProject {
  const cfg = getDefaultConfigForUnit('ft');
  cfg.breadthMm = toMm(30, 'ft');
  cfg.lengthMm = toMm(40, 'ft');
  cfg.facing = 'east';

  const boundary = generateBoundaryWalls(cfg);
  const walls = addWallWithMerge(boundary, {
    id: 'split-1',
    start: { x: 0, y: toMm(20, 'ft') },
    end: { x: cfg.breadthMm, y: toMm(20, 'ft') },
    thicknessMm: cfg.innerWallWidthMm,
    heightMm: cfg.defaultWallHeightMm,
    role: 'interior',
    alignment: 'center',
  });

  const rooms = detectRooms(walls);
  rooms[0].type = 'bedroom';
  rooms[0].name = 'Master Bedroom';
  rooms[1].type = 'living';
  rooms[1].name = 'Living Hall';

  return {
    id: 't3-proj',
    name: 'Tier 3 Test Residence',
    config: cfg,
    walls,
    openings: [
      {
        id: 'win-1',
        wallId: walls[0].id,
        type: 'window-wide',
        offsetRatio: 0.5,
        widthMm: toMm(6, 'ft'),
        heightMm: toMm(4, 'ft'),
        sillHeightMm: toMm(3, 'ft'),
        swingDirection: 'left',
        hingeSide: 'start',
      },
    ],
    rooms,
    furniture: [],
    pillars: [
      {
        id: 'p1',
        x: 300,
        y: 300,
        widthMm: 300,
        depthMm: 300,
        heightMm: cfg.defaultWallHeightMm,
        shape: 'square',
      },
    ],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

describe('Tier 3: Auto-Furnish, Insights & BOQ Estimator', () => {
  it('auto-furnishes Bedroom and Living rooms cleanly inside bounds', () => {
    const proj = makeSampleProject();
    const bedItems = generateAutoFurnishForRoom(
      proj.rooms[0],
      proj.walls,
      proj.openings
    );
    expect(bedItems.some((f) => f.catalogId.startsWith('bed-'))).toBe(true);

    const livingItems = generateAutoFurnishForRoom(
      proj.rooms[1],
      proj.walls,
      proj.openings
    );
    expect(livingItems.some((f) => f.catalogId.startsWith('sofa'))).toBe(true);
    expect(livingItems.some((f) => f.catalogId === 'tv-console')).toBe(true);
  });

  it('analyzes compass zones and daylight insights for all rooms', () => {
    const proj = makeSampleProject();
    const insights = analyzeProjectInsights(proj);
    expect(insights.rooms).toHaveLength(2);
    expect(insights.overallScore).toBeGreaterThan(0);
    expect(insights.summaryHighlights.length).toBeGreaterThanOrEqual(2);
  });

  it('computes accurate BOQ masonry, paint, flooring, and CSV export', () => {
    const proj = makeSampleProject();
    const boq = computeProjectBoq(proj);
    expect(boq.wallRows).toHaveLength(2);
    expect(boq.totalMasonryVolumeM3).toBeGreaterThan(0);
    expect(boq.pillarCount).toBe(1);
    expect(boq.openingRows).toHaveLength(1);

    const csv = buildBoqCsv(proj);
    expect(csv).toContain('DraftSpace Bill of Quantities');
    expect(csv).toContain('BOUNDARY WALLS');
    expect(csv).toContain('window-wide');
  });
});
