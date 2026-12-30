import { describe, expect, it } from 'vitest';
import {
  findWallForOpeningDrag,
  hitTestProject,
} from '../../canvas/hitTest.ts';
import { generateBoundaryWalls } from '../plotGenerator.ts';
import { detectRooms } from '../roomDetector.ts';
import { getDefaultConfigForUnit } from '../units.ts';
import { addWallWithMerge } from '../wallOps.ts';
import { useStudioStore } from '../../store/studioStore.ts';
import type { FloorPlanProject, Opening } from '../../types/floorplan.ts';

function buildOpeningTestProject(): FloorPlanProject {
  const cfg = getDefaultConfigForUnit('m');
  cfg.breadthMm = 6000;
  cfg.lengthMm = 6000;
  cfg.boundaryWallWidthMm = 230;
  cfg.innerWallWidthMm = 150;

  let walls = generateBoundaryWalls(cfg);
  walls = addWallWithMerge(walls, {
    id: 'w-mid-v',
    start: { x: 3000, y: 0 },
    end: { x: 3000, y: 6000 },
    thicknessMm: 150,
    heightMm: 3000,
    role: 'interior',
    alignment: 'center',
  });
  walls = addWallWithMerge(walls, {
    id: 'w-short-stub',
    start: { x: 1400, y: 3000 },
    end: { x: 2100, y: 3000 },
    thicknessMm: 150,
    heightMm: 3000,
    role: 'interior',
    alignment: 'center',
  });
  walls = addWallWithMerge(walls, {
    id: 'w-div',
    start: { x: 3000, y: 3000 },
    end: { x: 6000, y: 3000 },
    thicknessMm: 24,
    heightMm: 3000,
    role: 'divider',
    alignment: 'center',
  });

  const door: Opening = {
    id: 'door-1',
    wallId: 'w-mid-v',
    type: 'door-single',
    offsetRatio: 0.25,
    widthMm: 900,
    heightMm: 2100,
    sillHeightMm: 0,
    swingDirection: 'right',
    hingeSide: 'start',
  };

  return {
    id: 'opening-move-proj',
    name: 'Opening Move Plan',
    config: cfg,
    walls,
    openings: [door],
    rooms: detectRooms(walls, []),
    furniture: [
      {
        id: 'sofa-far',
        catalogId: 'sofa-3seat',
        name: '3-Seat Sofa',
        category: 'living',
        x: 1500,
        y: 1500,
        widthMm: 2000,
        depthMm: 900,
        heightMm: 800,
        rotationDeg: 0,
      },
    ],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

describe('Movable Doors & Openings Across Walls', () => {
  it('hit-tests door frame, swung door leaf, and inward-aligned boundary openings accurately', () => {
    const proj = buildOpeningTestProject();
    // w-mid-v was split at y=3000 by w-div, so w-mid-v spans (3000,0)->(3000,3000).
    // At offsetRatio=0.25, center is (3000, 750); hinge at start is y=300, leaf swings left to (2100, 300).
    const hitCenter = hitTestProject(
      { x: 3000, y: 750 },
      proj,
      0.05,
      null
    );
    expect(hitCenter).toEqual({ kind: 'opening', openingId: 'door-1' });

    const hitLeaf = hitTestProject(
      { x: 2400, y: 300 },
      proj,
      0.05,
      null
    );
    expect(hitLeaf).toEqual({ kind: 'opening', openingId: 'door-1' });

    // Clicking the sofa well inside the room hits furniture, not the door
    const hitSofa = hitTestProject(
      { x: 1500, y: 1500 },
      proj,
      0.05,
      null
    );
    expect(hitSofa).toEqual({ kind: 'furniture', furnitureId: 'sofa-far' });

    // Boundary-wall door (alignment='right' => shifted inward by 115mm from y=0 to y=115)
    const topWall = proj.walls.find(
      (w) => w.role === 'boundary' && w.start.y === 0 && w.end.y === 0
    )!;
    const projBoundary: FloorPlanProject = {
      ...proj,
      openings: [
        {
          ...proj.openings[0],
          id: 'door-boundary',
          wallId: topWall.id,
          offsetRatio: 0.5,
        },
      ],
    };
    const hitBoundaryDoor = hitTestProject(
      { x: (topWall.start.x + topWall.end.x) / 2, y: 115 },
      projBoundary,
      0.05,
      null
    );
    expect(hitBoundaryDoor).toEqual({
      kind: 'opening',
      openingId: 'door-boundary',
    });
  });

  it('finds target walls across the plan, allows free off-center placement by default, supports optional midpoint snap, clamps corners, and rejects dividers or too-short walls', () => {
    const proj = buildOpeningTestProject();

    // Free drag (default): places window/door smoothly near center without locking to 0.5
    const freeMatch = findWallForOpeningDrag(
      { x: 5880, y: 1480 },
      proj.walls,
      900,
      0.05
    );
    expect(freeMatch.wall).not.toBeNull();
    expect(freeMatch.wall!.role).toBe('boundary');
    expect(freeMatch.snappedToMidpoint).toBe(false);
    expect(freeMatch.offsetRatio).toBeCloseTo(1480 / 3000, 4);

    // Wide window at zoomed-out scale (previously trapped at 0.5 by ±500mm dead zone)
    const wideWinFree = findWallForOpeningDrag(
      { x: 5880, y: 1200 },
      proj.walls,
      1828.8,
      0.02
    );
    expect(wideWinFree.wall).not.toBeNull();
    expect(wideWinFree.snappedToMidpoint).toBe(false);
    expect(wideWinFree.offsetRatio).toBeCloseTo(1200 / 3000, 4);

    // Explicit opt-in midpoint snap still snaps cleanly to 0.5
    const rightMatch = findWallForOpeningDrag(
      { x: 5880, y: 1480 },
      proj.walls,
      900,
      0.05,
      true
    );
    expect(rightMatch.wall).not.toBeNull();
    expect(rightMatch.wall!.role).toBe('boundary');
    expect(rightMatch.snappedToMidpoint).toBe(true);
    expect(rightMatch.offsetRatio).toBeCloseTo(0.5, 4);

    // Drag near corner on w-mid-v (length 3000mm) -> clamps away from endpoints by width/2 + 40mm = 490mm
    const cornerMatch = findWallForOpeningDrag(
      { x: 3000, y: 50 },
      proj.walls,
      900,
      0.05,
      true
    );
    expect(cornerMatch.wall?.id).toBe('w-mid-v');
    expect(cornerMatch.offsetRatio * 3000).toBeCloseTo(490, 1);

    // Drag over virtual divider wall (x=4500, y=3000) -> never hosts an opening
    const divMatch = findWallForOpeningDrag(
      { x: 4500, y: 3000 },
      proj.walls,
      900,
      0.05,
      true
    );
    expect(divMatch.wall).toBeNull();

    // Drag over isolated 700mm stub wall -> reports tooShortWall for a 900mm door
    const shortMatch = findWallForOpeningDrag(
      { x: 1750, y: 3000 },
      proj.walls,
      900,
      0.05,
      true
    );
    expect(shortMatch.wall).toBeNull();
    expect(shortMatch.tooShortWall?.id).toBe('w-short-stub');
  });

  it('commits cross-wall door moves cleanly in Zustand with floor sync and undo/redo', () => {
    const proj = buildOpeningTestProject();
    const store = useStudioStore.getState();
    store.loadProject(proj);

    const orig = { ...useStudioStore.getState().project!.openings[0] };
    const targetBoundaryWall = useStudioStore
      .getState()
      .project!.walls.find(
        (w) => w.role === 'boundary' && w.start.x === 6000 && w.end.x === 6000
      )!;

    // Live preview during drag
    store.previewMoveOpening(orig.id, targetBoundaryWall.id, 0.42);
    expect(useStudioStore.getState().project!.openings[0].wallId).toBe(
      targetBoundaryWall.id
    );
    expect(useStudioStore.getState().past).toHaveLength(0);

    // Unchanged drop should not push a duplicate undo frame
    store.commitOpeningMove(
      orig.id,
      orig,
      orig.wallId,
      orig.offsetRatio
    );
    expect(useStudioStore.getState().past).toHaveLength(0);
    expect(useStudioStore.getState().project!.openings[0].wallId).toBe(
      orig.wallId
    );

    // Valid move to target wall pushes exactly one undo frame and syncs floor level
    store.previewMoveOpening(orig.id, targetBoundaryWall.id, 0.65);
    store.commitOpeningMove(orig.id, orig, targetBoundaryWall.id, 0.65);

    const after = useStudioStore.getState();
    expect(after.past).toHaveLength(1);
    expect(after.selectedOpeningId).toBe(orig.id);
    expect(after.project!.openings[0].wallId).toBe(targetBoundaryWall.id);
    expect(after.project!.openings[0].offsetRatio).toBeCloseTo(0.65, 4);
    expect(after.project!.floors![0].openings[0].wallId).toBe(
      targetBoundaryWall.id
    );

    // Undo restores original host wall & offsetRatio
    store.undo();
    const undone = useStudioStore.getState().project!;
    expect(undone.openings[0].wallId).toBe(orig.wallId);
    expect(undone.openings[0].offsetRatio).toBeCloseTo(orig.offsetRatio, 4);

    // Redo re-applies move to target wall
    store.redo();
    const redone = useStudioStore.getState().project!;
    expect(redone.openings[0].wallId).toBe(targetBoundaryWall.id);
    expect(redone.openings[0].offsetRatio).toBeCloseTo(0.65, 4);
  });
});
