import { describe, expect, it } from 'vitest';
import {
  computeBudgetRange,
  computeFinishTierMaterials,
  formatInrLakhs,
  selectBestTierForBudget,
} from '../budgetOptimizer';
import type { FloorPlanProject } from '../../types/floorplan';

function makeSampleProject(): FloorPlanProject {
  return {
    id: 'b-1',
    name: 'Budget Home',
    config: {
      unit: 'ft',
      breadthMm: 9144, // 30 ft
      lengthMm: 12192, // 40 ft
      facing: 'east',
      orientationMode: 'front-bottom',
      showSunlight: true,
      plotShape: 'rectangle',
      lShapeCutout: { widthMm: 3000, depthMm: 3000, corner: 'tr' },
      boundaryWallWidthMm: 228,
      innerWallWidthMm: 114,
      defaultWallHeightMm: 3048,
    },
    walls: [
      {
        id: 'w1',
        start: { x: 0, y: 0 },
        end: { x: 9144, y: 0 },
        thicknessMm: 228,
        heightMm: 3048,
        role: 'boundary',
        alignment: 'center',
      },
    ],
    openings: [],
    rooms: [
      {
        id: 'r1',
        name: 'Living Room',
        type: 'living',
        polygon: [
          { x: 0, y: 0 },
          { x: 5000, y: 0 },
          { x: 5000, y: 5000 },
          { x: 0, y: 5000 },
        ],
        innerPolygon: [
          { x: 0, y: 0 },
          { x: 5000, y: 0 },
          { x: 5000, y: 5000 },
          { x: 0, y: 5000 },
        ],
        fill: '#F1F5F9',
        center: { x: 2500, y: 2500 },
        areaSqMm: 92_903_040, // 1000 sq ft
        widthMm: 5000,
        heightMm: 5000,
      },
    ],
    furniture: [
      {
        id: 'f1',
        catalogId: 'sofa-3seat',
        category: 'living',
        name: 'Sofa',
        x: 2000,
        y: 2000,
        widthMm: 2000,
        depthMm: 900,
        heightMm: 850,
        rotationDeg: 0,
      },
      {
        id: 'm1',
        catalogId: 'puja-temple',
        category: 'puja',
        name: 'Puja Mandir',
        x: 1000,
        y: 1000,
        widthMm: 1000,
        depthMm: 600,
        heightMm: 1850,
        rotationDeg: 0,
      },
    ],
    createdAt: '',
    updatedAt: '',
  };
}

describe('budgetOptimizer', () => {
  it('computes realistic INR range and picks best tier for target budget', () => {
    const p = makeSampleProject();
    const range = computeBudgetRange(p);
    expect(range.areaSqFt).toBe(1000);
    expect(range.minInr).toBe(1_250_000);
    expect(range.maxInr).toBe(2_950_000);

    expect(selectBestTierForBudget(1_300_000, 1000).id).toBe('economy');
    expect(selectBestTierForBudget(1_800_000, 1000).id).toBe('standard');
    expect(selectBestTierForBudget(2_400_000, 1000).id).toBe('premium');
    expect(selectBestTierForBudget(3_200_000, 1000).id).toBe('luxury');
    expect(formatInrLakhs(1_850_000)).toBe('₹18.5 L');
  });

  it('applies tier materials cleanly while preserving Puja Mandir finish', () => {
    const p = makeSampleProject();
    const eco = computeFinishTierMaterials(p, 'economy');
    expect(eco.rooms[0].materialId).toBe('concrete');
    expect(eco.furniture[0].materialId).toBe('cream-linen');
    expect(eco.furniture[1].materialId).toBeUndefined(); // Puja Mandir preserved

    const lux = computeFinishTierMaterials(p, 'luxury');
    expect(lux.rooms[0].materialId).toBe('marble-white');
    expect(lux.walls[0].materialId).toBe('exposed-brick');
    expect(lux.furniture[0].materialId).toBe('navy-velvet');
  });
});
