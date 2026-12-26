import { describe, expect, it } from 'vitest';
import { auditNbcIndiaCompliance } from '../nbcCompliance';
import type { FloorPlanProject } from '../../types/floorplan';

function makeProject(): FloorPlanProject {
  return {
    id: 'nbc-1',
    name: 'NBC Test Plan',
    config: {
      unit: 'm',
      breadthMm: 10000,
      lengthMm: 10000, // 100 m² plot
      facing: 'east',
      orientationMode: 'north-up',
      showSunlight: true,
      plotShape: 'rectangle',
      lShapeCutout: { widthMm: 3000, depthMm: 3000, corner: 'tr' },
      boundaryWallWidthMm: 230,
      innerWallWidthMm: 115,
      defaultWallHeightMm: 3000,
    },
    walls: [
      {
        id: 'w-ext',
        start: { x: 0, y: 0 },
        end: { x: 4000, y: 0 },
        thicknessMm: 230,
        heightMm: 3000,
        role: 'boundary',
        alignment: 'center',
      },
    ],
    openings: [
      {
        id: 'win-1',
        wallId: 'w-ext',
        type: 'window-standard',
        offsetRatio: 0.5,
        widthMm: 1500,
        heightMm: 1200, // 1.8 m² (>10% of 16 m²)
        sillHeightMm: 900,
        swingDirection: 'left',
        hingeSide: 'start',
      },
    ],
    rooms: [
      {
        id: 'r-ok',
        name: 'Master Bedroom',
        type: 'bedroom',
        polygon: [
          { x: 0, y: 0 },
          { x: 4000, y: 0 },
          { x: 4000, y: 4000 },
          { x: 0, y: 4000 },
        ],
        innerPolygon: [
          { x: 0, y: 0 },
          { x: 4000, y: 0 },
          { x: 4000, y: 4000 },
          { x: 0, y: 4000 },
        ],
        fill: '#F1F5F9',
        center: { x: 2000, y: 2000 },
        areaSqMm: 16_000_000, // 16 m²
        widthMm: 4000,
        heightMm: 4000,
      },
      {
        id: 'r-tiny',
        name: 'Tiny Study',
        type: 'bedroom',
        polygon: [
          { x: 5000, y: 0 },
          { x: 7000, y: 0 },
          { x: 7000, y: 3000 },
          { x: 5000, y: 3000 },
        ],
        innerPolygon: [
          { x: 5000, y: 0 },
          { x: 7000, y: 0 },
          { x: 7000, y: 3000 },
          { x: 5000, y: 3000 },
        ],
        fill: '#F1F5F9',
        center: { x: 6000, y: 1500 },
        areaSqMm: 6_000_000, // 6 m² (fails < 9.5)
        widthMm: 2000, // fails < 2.4
        heightMm: 3000,
      },
    ],
    furniture: [],
    createdAt: '',
    updatedAt: '',
  };
}

describe('auditNbcIndiaCompliance', () => {
  it('passes compliant bedroom and flags undersized bedroom without windows', () => {
    const rep = auditNbcIndiaCompliance(makeProject());
    expect(rep.plotAreaSqM).toBe(100);
    expect(rep.nonCompliantRoomIds).toContain('r-tiny');
    expect(rep.nonCompliantRoomIds).not.toContain('r-ok');
    expect(rep.roomAudits[0].status).toBe('pass');
    expect(rep.roomAudits[1].status).toBe('fail');
    expect(rep.failCount).toBeGreaterThanOrEqual(3);
  });
});
