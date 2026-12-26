import { describe, expect, it } from 'vitest';
import { buildStairAssemblyMesh3D } from '../../canvas/furniture3d.ts';
import { hitTestProject } from '../../canvas/hitTest.ts';
import { useStudioStore } from '../../store/studioStore.ts';
import type { FloorPlanProject, FurnitureItem } from '../../types/floorplan.ts';
import { generateBoundaryWalls } from '../plotGenerator.ts';
import { detectRooms } from '../roomDetector.ts';
import {
  buildCompoundStairAssembly,
  findAdjacentStairMatch,
  hitTestStairItem,
  resolveFloorStairAssemblies,
  snapStaircaseDuringDrag,
} from '../stairs.ts';
import { getDefaultConfigForUnit } from '../units.ts';

describe('Staircase joining & multi-flight assemblies', () => {
  it('auto-joins two touching/overlapping perpendicular straight flights into a continuous L-turn with landing and chained elevation', () => {
    // Exact geometry from user floor plan (horizontal flight feeding left into downward vertical flight)
    const flightHoriz: FurnitureItem = {
      id: 's-horiz',
      catalogId: 'stairs-straight',
      name: 'Staircase',
      category: 'circulation',
      x: 997.6,
      y: 12076.6,
      widthMm: 1200,
      depthMm: 1500,
      heightMm: 2900,
      rotationDeg: 270,
    };
    const flightVert: FurnitureItem = {
      id: 's-vert',
      catalogId: 'stairs-straight',
      name: 'Staircase',
      category: 'circulation',
      x: 787.1,
      y: 13631.6,
      widthMm: 1067,
      depthMm: 3048,
      heightMm: 2900,
      rotationDeg: 180,
    };

    const { assemblies, consumedIds } = resolveFloorStairAssemblies([
      flightVert,
      flightHoriz,
    ]);
    expect(consumedIds.size).toBe(2);
    expect(assemblies).toHaveLength(1);

    const asm = assemblies[0];
    expect(asm.kind).toBe('l-shape');
    expect(asm.sourceIds).toEqual(['s-horiz', 's-vert']);
    expect(asm.landings).toHaveLength(1);
    expect(asm.flights).toHaveLength(2);
    expect(asm.walkPath).toHaveLength(3);

    // First flight rises from 0 to landing elevation; second continues from landing elevation to 2900mm
    expect(asm.flights[0].baseElevMm).toBe(0);
    expect(asm.flights[0].topElevMm).toBeGreaterThan(200);
    expect(asm.flights[0].topElevMm).toBeLessThan(2900);
    expect(asm.landings[0].elevMm).toBeCloseTo(asm.flights[0].topElevMm, 2);
    expect(asm.flights[1].baseElevMm).toBeCloseTo(asm.flights[0].topElevMm, 2);
    expect(asm.flights[1].topElevMm).toBe(2900);

    // 3D mesh builds cleanly above 2.3m cap
    const mesh3d = buildStairAssemblyMesh3D(asm);
    expect(mesh3d.children.length).toBeGreaterThanOrEqual(3);
  });

  it('auto-joins two opposite parallel straight flights into a U-turn dog-leg staircase', () => {
    const f1: FurnitureItem = {
      id: 'u1',
      catalogId: 'stairs-straight',
      name: 'Staircase',
      category: 'circulation',
      x: 1500,
      y: 3000,
      widthMm: 1000,
      depthMm: 2600,
      heightMm: 3000,
      rotationDeg: 0, // climbs UP (-Y) to y=1700
    };
    const f2: FurnitureItem = {
      id: 'u2',
      catalogId: 'stairs-straight',
      name: 'Staircase',
      category: 'circulation',
      x: 2550,
      y: 3000,
      widthMm: 1000,
      depthMm: 2600,
      heightMm: 3000,
      rotationDeg: 180, // climbs DOWN (+Y) from y=1700
    };

    const { assemblies } = resolveFloorStairAssemblies([f1, f2]);
    expect(assemblies).toHaveLength(1);
    expect(assemblies[0].kind).toBe('u-shape');
    expect(assemblies[0].landings).toHaveLength(1);
    expect(assemblies[0].flights[0].baseElevMm).toBe(0);
    expect(assemblies[0].flights[0].topElevMm).toBeCloseTo(1500, 1);
    expect(assemblies[0].flights[1].baseElevMm).toBeCloseTo(1500, 1);
    expect(assemblies[0].flights[1].topElevMm).toBe(3000);
    expect(assemblies[0].walkPath).toHaveLength(4);
  });

  it('auto-joins two inline straight flights separated by an intermediate landing gap', () => {
    const f1: FurnitureItem = {
      id: 'i1',
      catalogId: 'stairs-straight',
      name: 'Staircase',
      category: 'circulation',
      x: 2000,
      y: 5000,
      widthMm: 1000,
      depthMm: 1800,
      heightMm: 3200,
      rotationDeg: 0, // 5900 -> 4100
    };
    const f2: FurnitureItem = {
      id: 'i2',
      catalogId: 'stairs-straight',
      name: 'Staircase',
      category: 'circulation',
      x: 2000,
      y: 2300,
      widthMm: 1000,
      depthMm: 1800,
      heightMm: 3200,
      rotationDeg: 0, // 3200 -> 1400 (landing gap 4100..3200 = 900mm)
    };

    const { assemblies } = resolveFloorStairAssemblies([f1, f2]);
    expect(assemblies).toHaveLength(1);
    expect(assemblies[0].landings).toHaveLength(1);
    expect(assemblies[0].landings[0].depthMm).toBeCloseTo(900, 1);
    expect(assemblies[0].flights[0].topElevMm).toBeCloseTo(1600, 1);
    expect(assemblies[0].flights[1].baseElevMm).toBeCloseTo(1600, 1);
    expect(assemblies[0].flights[1].topElevMm).toBe(3200);
  });

  it('builds compound stairs-l and stairs-u geometry with accurate hollow-corner hit testing', () => {
    const lStair: FurnitureItem = {
      id: 'l-comp',
      catalogId: 'stairs-l',
      name: 'L-Shaped Staircase',
      category: 'circulation',
      x: 3000,
      y: 3000,
      widthMm: 2400,
      depthMm: 2400,
      heightMm: 3200,
      rotationDeg: 0,
      stairTurn: 'right',
      stairFlightWidthMm: 1000,
    };

    const asm = buildCompoundStairAssembly(lStair);
    expect(asm.kind).toBe('l-shape');
    expect(asm.flights).toHaveLength(2);
    expect(asm.landings).toHaveLength(1);
    expect(asm.flights[0].topElevMm).toBeCloseTo(1600, 1);
    expect(asm.flights[1].topElevMm).toBe(3200);

    // Hit inside bottom-left flight leg (x: 1800..2800, y: 2800..4200) -> hits!
    expect(hitTestStairItem({ x: 2300, y: 3600 }, lStair)).toBe(true);
    // Hit inside empty bottom-right cutout (x: 3600, y: 3600) -> does NOT hit!
    expect(hitTestStairItem({ x: 3600, y: 3600 }, lStair)).toBe(false);

    // Verify hitTestProject honors hollow cutout too
    const cfg = getDefaultConfigForUnit('m');
    const walls = generateBoundaryWalls(cfg);
    const proj: FloorPlanProject = {
      id: 'hit-stair-proj',
      name: 'Hit Stair',
      config: cfg,
      walls,
      openings: [],
      rooms: detectRooms(walls, []),
      furniture: [lStair],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    expect(hitTestProject({ x: 2300, y: 3600 }, proj, 0.05, null)).toEqual({
      kind: 'furniture',
      furnitureId: 'l-comp',
    });
    expect(hitTestProject({ x: 3600, y: 3600 }, proj, 0.05, null)?.kind).toBe(
      'room'
    );
  });

  it('snaps a dragged straight staircase to join an existing staircase cleanly', () => {
    const anchor: FurnitureItem = {
      id: 'a1',
      catalogId: 'stairs-straight',
      name: 'Staircase',
      category: 'circulation',
      x: 2000,
      y: 3000,
      widthMm: 1000,
      depthMm: 2000,
      heightMm: 3000,
      rotationDeg: 0, // entry at (2000, 4000), exit at (2000, 2000)
    };
    const dragged: FurnitureItem = {
      id: 'd1',
      catalogId: 'stairs-straight',
      name: 'Staircase',
      category: 'circulation',
      x: 3600,
      y: 1620,
      widthMm: 1000,
      depthMm: 2000,
      heightMm: 3000,
      rotationDeg: 90, // pointing RIGHT (+X)
    };

    const snap = snapStaircaseDuringDrag(dragged, [anchor]);
    expect(snap).not.toBeNull();
    expect(snap!.kind).toBe('l-turn');
    expect(snap!.snappedToId).toBe('a1');

    // Resulting snapped position auto-joins into an L-turn assembly
    const { assemblies } = resolveFloorStairAssemblies([
      anchor,
      { ...dragged, x: snap!.x, y: snap!.y },
    ]);
    expect(assemblies).toHaveLength(1);
    expect(assemblies[0].kind).toBe('l-shape');
  });

  it('merges joined straight staircases into a single stairs-l item and splits back cleanly in store', () => {
    const cfg = getDefaultConfigForUnit('m');
    const walls = generateBoundaryWalls(cfg);
    const f1: FurnitureItem = {
      id: 'm1',
      catalogId: 'stairs-straight',
      name: 'Staircase',
      category: 'circulation',
      x: 997.6,
      y: 12076.6,
      widthMm: 1200,
      depthMm: 1500,
      heightMm: 3500,
      rotationDeg: 270,
    };
    const f2: FurnitureItem = {
      id: 'm2',
      catalogId: 'stairs-straight',
      name: 'Staircase',
      category: 'circulation',
      x: 787.1,
      y: 13631.6,
      widthMm: 1067,
      depthMm: 3048,
      heightMm: 3500,
      rotationDeg: 180,
    };

    const store = useStudioStore.getState();
    store.loadProject({
      id: 'merge-stair-proj',
      name: 'Merge Stairs',
      config: cfg,
      walls,
      openings: [],
      rooms: detectRooms(walls, []),
      furniture: [f1, f2],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    const match = findAdjacentStairMatch(f1, useStudioStore.getState().project!.furniture);
    expect(match?.status).toBe('joined');
    if (match?.status === 'joined') {
      expect(match.canMergeToCompound).toBe(true);
    }

    const ok = store.mergeStaircases('m1', 'm2');
    expect(ok).toBe(true);
    const afterMerge = useStudioStore.getState().project!;
    expect(afterMerge.furniture).toHaveLength(1);
    expect(afterMerge.furniture[0].catalogId).toBe('stairs-l');
    expect(afterMerge.furniture[0].heightMm).toBe(3500);

    // Split back into 2 independent straight flights
    const splitOk = store.splitStaircase(afterMerge.furniture[0].id);
    expect(splitOk).toBe(true);
    const afterSplit = useStudioStore.getState().project!;
    expect(afterSplit.furniture).toHaveLength(2);
    expect(
      afterSplit.furniture.every((f) => f.catalogId === 'stairs-straight')
    ).toBe(true);
  });
});
