import { describe, expect, it } from 'vitest';
import { analyzeBuildingPhysics } from '../buildingPhysics';
import type { FloorPlanProject } from '../../types/floorplan';

function makeProject(): FloorPlanProject {
  return {
    id: 'phy-1',
    name: 'Physics Test',
    config: {
      unit: 'm',
      breadthMm: 10000,
      lengthMm: 10000,
      facing: 'west',
      orientationMode: 'north-up',
      showSunlight: true,
      plotShape: 'rectangle',
      lShapeCutout: { widthMm: 3000, depthMm: 3000, corner: 'tr' },
      boundaryWallWidthMm: 230,
      innerWallWidthMm: 115,
      defaultWallHeightMm: 3000,
    },
    walls: [
      { id: 'w-n', start: { x: 6000, y: 0 }, end: { x: 10000, y: 0 }, thicknessMm: 230, heightMm: 3000, role: 'boundary', alignment: 'center' },
      { id: 'w-e', start: { x: 10000, y: 0 }, end: { x: 10000, y: 4000 }, thicknessMm: 230, heightMm: 3000, role: 'boundary', alignment: 'center' },
    ],
    openings: [
      { id: 'op1', wallId: 'w-n', type: 'window-standard', offsetRatio: 0.5, widthMm: 1200, heightMm: 1200, sillHeightMm: 900, swingDirection: 'left', hingeSide: 'start' },
      { id: 'op2', wallId: 'w-e', type: 'window-standard', offsetRatio: 0.5, widthMm: 1200, heightMm: 1200, sillHeightMm: 900, swingDirection: 'left', hingeSide: 'start' },
    ],
    rooms: [
      {
        id: 'r-ne',
        name: 'Cool Hall',
        type: 'living',
        polygon: [{ x: 6000, y: 0 }, { x: 10000, y: 0 }, { x: 10000, y: 4000 }, { x: 6000, y: 4000 }],
        innerPolygon: [{ x: 6000, y: 0 }, { x: 10000, y: 0 }, { x: 10000, y: 4000 }, { x: 6000, y: 4000 }],
        fill: '#F1F5F9',
        center: { x: 8000, y: 2000 },
        areaSqMm: 16_000_000,
        widthMm: 4000,
        heightMm: 4000,
      },
      {
        id: 'r-sw',
        name: 'Hot Room',
        type: 'bedroom',
        polygon: [{ x: 0, y: 6000 }, { x: 4000, y: 6000 }, { x: 4000, y: 10000 }, { x: 0, y: 10000 }],
        innerPolygon: [{ x: 0, y: 6000 }, { x: 4000, y: 6000 }, { x: 4000, y: 10000 }, { x: 0, y: 10000 }],
        fill: '#F1F5F9',
        center: { x: 2000, y: 8000 },
        areaSqMm: 16_000_000,
        widthMm: 4000,
        heightMm: 4000,
      },
    ],
    furniture: [],
    createdAt: '',
    updatedAt: '',
  };
}

describe('analyzeBuildingPhysics', () => {
  it('scores cool cross-ventilated NE room above hot dead-air SW room', () => {
    const rep = analyzeBuildingPhysics(makeProject());
    const cool = rep.rooms.find((r) => r.roomId === 'r-ne')!;
    const hot = rep.rooms.find((r) => r.roomId === 'r-sw')!;

    expect(cool.hasCrossVentilation).toBe(true);
    expect(cool.thermalLevel).toBe('cool');
    expect(hot.ventilationStatus).toBe('dead-air');
    expect(hot.thermalLevel).toBe('hot');
    expect(cool.thermalScore).toBeGreaterThan(hot.thermalScore);
    expect(rep.airflowPaths.length).toBe(1);
  });
});
