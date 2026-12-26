import { describe, expect, it } from 'vitest';
import { applyDeterministicVastuFixesOnCopy } from '../vastuAutoFix';
import { getFurnitureSemanticDirection } from '../vastuRules';
import type { FloorPlanProject } from '../../types/floorplan';

function makeProject(): FloorPlanProject {
  return {
    id: 'orig-1',
    name: 'My West Plot',
    config: {
      unit: 'ft',
      breadthMm: 10000,
      lengthMm: 10000,
      facing: 'west',
      orientationMode: 'north-up',
      showSunlight: true,
      plotShape: 'rectangle',
      lShapeCutout: { widthMm: 3000, depthMm: 3000, corner: 'tr' },
      boundaryWallWidthMm: 228,
      innerWallWidthMm: 114,
      defaultWallHeightMm: 3048,
    },
    walls: [],
    openings: [],
    rooms: [
      {
        id: 'r-bed',
        name: 'Master Bedroom',
        type: 'bedroom',
        polygon: [
          { x: 0, y: 5000 },
          { x: 5000, y: 5000 },
          { x: 5000, y: 10000 },
          { x: 0, y: 10000 },
        ],
        innerPolygon: [
          { x: 0, y: 5000 },
          { x: 5000, y: 5000 },
          { x: 5000, y: 10000 },
          { x: 0, y: 10000 },
        ],
        fill: '#F1F5F9',
        center: { x: 2500, y: 7500 },
        areaSqMm: 25_000_000,
        widthMm: 5000,
        heightMm: 5000,
      },
      {
        id: 'r-bath',
        name: 'Bath 1',
        type: 'bathroom',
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
        fill: '#ECFEFF',
        center: { x: 2500, y: 2500 },
        areaSqMm: 25_000_000,
        widthMm: 5000,
        heightMm: 5000,
      },
    ],
    furniture: [
      {
        id: 'bed-1',
        catalogId: 'bed-queen',
        category: 'bedroom',
        name: 'Queen Bed',
        x: 2500,
        y: 7500,
        widthMm: 1600,
        depthMm: 2000,
        heightMm: 550,
        rotationDeg: 0, // headboard facing North (bad)
      },
      {
        id: 'wc-1',
        catalogId: 'toilet',
        category: 'bathroom',
        name: 'WC',
        x: 2500,
        y: 2500,
        widthMm: 450,
        depthMm: 700,
        heightMm: 750,
        rotationDeg: 270, // seated facing East (bad)
      },
    ],
    createdAt: '',
    updatedAt: '',
  };
}

describe('applyDeterministicVastuFixesOnCopy', () => {
  it('never mutates original project, improves score, and syncs active floor furniture', () => {
    const orig = makeProject();
    orig.activeFloorIndex = 0;
    orig.floors = [
      {
        id: 'floor-0',
        name: 'Ground Floor',
        levelIndex: 0,
        floorHeightMm: 3048,
        walls: [],
        openings: [],
        rooms: JSON.parse(JSON.stringify(orig.rooms)),
        furniture: JSON.parse(JSON.stringify(orig.furniture)),
        pillars: [],
      },
    ];
    const res = applyDeterministicVastuFixesOnCopy(orig);

    // Original untouched
    expect(orig.name).toBe('My West Plot');
    expect(orig.furniture[0].rotationDeg).toBe(0);
    expect(orig.furniture[1].rotationDeg).toBe(270);
    expect(orig.floors[0].furniture[0].rotationDeg).toBe(0);

    // Copy updated safely (both top-level and active floor snapshot)
    expect(res.fixedProject.name).toBe('My West Plot (Vastu Copy)');
    expect(res.changes.length).toBe(2);
    expect(res.afterScore).toBeGreaterThan(res.beforeScore);
    expect(res.fixedProject.floors?.[0].furniture[0].rotationDeg).toBe(
      res.fixedProject.furniture[0].rotationDeg
    );
    expect(res.fixedProject.floors?.[0].furniture[1].rotationDeg).toBe(
      res.fixedProject.furniture[1].rotationDeg
    );

    const bedDir = getFurnitureSemanticDirection(
      res.fixedProject.furniture[0],
      res.fixedProject
    );
    expect(['South', 'West']).toContain(bedDir.dir);

    const wcDir = getFurnitureSemanticDirection(
      res.fixedProject.furniture[1],
      res.fixedProject
    );
    expect(['North', 'South']).toContain(wcDir.dir);
  });
});
