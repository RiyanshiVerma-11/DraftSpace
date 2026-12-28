import { describe, expect, it } from 'vitest';
import { applyDeterministicVastuFixesOnCopy } from '../vastuAutoFix';
import { getCompassZoneForPoint, getFurnitureSemanticDirection } from '../vastuRules';
import { generateBoundaryWalls } from '../plotGenerator';
import { detectRooms } from '../roomDetector';
import { getDefaultConfigForUnit } from '../units';
import { addWallWithMerge } from '../wallOps';
import { useStudioStore } from '../../store/studioStore';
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

  it('swaps mis-zoned rooms in whole-house Vastu fix and applies directly in studioStore with Undo', () => {
    const cfg = getDefaultConfigForUnit('m');
    cfg.breadthMm = 8000;
    cfg.lengthMm = 8000;
    cfg.facing = 'north';
    cfg.orientationMode = 'north-up';

    let walls = generateBoundaryWalls(cfg);
    walls = addWallWithMerge(walls, {
      id: 'w-v',
      start: { x: 4000, y: 0 },
      end: { x: 4000, y: 8000 },
      thicknessMm: 150,
      heightMm: 3000,
      role: 'interior',
      alignment: 'center',
    });
    walls = addWallWithMerge(walls, {
      id: 'w-h',
      start: { x: 0, y: 4000 },
      end: { x: 8000, y: 4000 },
      thicknessMm: 150,
      heightMm: 3000,
      role: 'interior',
      alignment: 'center',
    });

    const rooms = detectRooms(walls, []);
    const nw = rooms.find((r) => r.center.x < 4000 && r.center.y < 4000)!;
    const ne = rooms.find((r) => r.center.x > 4000 && r.center.y < 4000)!;
    const sw = rooms.find((r) => r.center.x < 4000 && r.center.y > 4000)!;
    const se = rooms.find((r) => r.center.x > 4000 && r.center.y > 4000)!;

    // Deliberately put Kitchen in NE (bad), Living in SW (bad), Bedroom in SE, Study in NW
    ne.name = 'Kitchen';
    ne.type = 'kitchen';
    sw.name = 'Living Room';
    sw.type = 'living';
    se.name = 'Master Bedroom';
    se.type = 'bedroom';
    nw.name = 'Study Room';
    nw.type = 'study';

    const proj: FloorPlanProject = {
      id: 'vastu-direct-apply-test',
      name: 'Direct Vastu Plan',
      config: cfg,
      walls,
      openings: [],
      rooms,
      furniture: [
        {
          id: 'cab-ne',
          catalogId: 'kitchen-cabinet-l',
          name: 'L-Shaped Kitchen Cabinet',
          category: 'dining-kitchen',
          x: ne.center.x,
          y: ne.center.y,
          widthMm: 2200,
          depthMm: 1800,
          heightMm: 860,
          rotationDeg: 0, // hob faces West (bad)
          cabinetShowHob: true,
        },
        {
          id: 'bed-se',
          catalogId: 'bed-queen',
          name: 'Queen Bed',
          category: 'bedroom',
          x: se.center.x,
          y: se.center.y,
          widthMm: 1600,
          depthMm: 2000,
          heightMm: 550,
          rotationDeg: 0, // headboard North (bad)
        },
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const store = useStudioStore.getState();
    store.loadProject(proj);

    const applied = store.applyVastuFixes();
    expect(applied).not.toBeNull();
    expect(applied!.changes.some((c) => c.kind === 'room-swap')).toBe(true);
    expect(applied!.afterScore).toBeGreaterThan(applied!.beforeScore);

    const updated = useStudioStore.getState().project!;
    expect(useStudioStore.getState().saveStatus).toBe('dirty');

    // Kitchen should move to SE (Agni) and Living should move toward front (NE/N)
    const kitchenAfter = updated.rooms.find((r) => r.type === 'kitchen')!;
    expect(getCompassZoneForPoint(kitchenAfter.center, updated)).toBe('South-East');

    const livingAfter = updated.rooms.find((r) => r.type === 'living')!;
    expect(['North-East', 'North-West', 'North']).toContain(
      getCompassZoneForPoint(livingAfter.center, updated)
    );

    // Kitchen cabinet hob rotated to face East and moved inside SE kitchen
    const cabAfter = updated.furniture.find((f) => f.id === 'cab-ne')!;
    expect(cabAfter.x).toBeGreaterThan(4000);
    expect(cabAfter.y).toBeGreaterThan(4000);
    expect(getFurnitureSemanticDirection(cabAfter, updated).dir).toBe('East');

    // Active floor snapshot synced too
    expect(updated.floors?.[0].rooms).toEqual(updated.rooms);

    // Undo restores exact original floor plan
    store.undo();
    const reverted = useStudioStore.getState().project!;
    const kitchenOrig = reverted.rooms.find((r) => r.type === 'kitchen')!;
    expect(getCompassZoneForPoint(kitchenOrig.center, reverted)).toBe('North-East');
  });
});
