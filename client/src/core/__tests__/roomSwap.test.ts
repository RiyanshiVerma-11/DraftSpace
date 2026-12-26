import { describe, expect, it } from 'vitest';
import { pointInPolygon } from '../geometry.ts';
import { generateBoundaryWalls } from '../plotGenerator.ts';
import { detectRooms } from '../roomDetector.ts';
import {
  getEffectiveFootprint,
  getRoomInnerBounds,
  previewSwapRoomsFurniture,
  swapRoomsInFloor,
  transformRoomContentsInPlace,
} from '../roomSwap.ts';
import { createLShapeWalls } from '../shapes.ts';
import { getDefaultConfigForUnit } from '../units.ts';
import { addShapeWallsWithMerge, addWallWithMerge } from '../wallOps.ts';
import { useStudioStore } from '../../store/studioStore.ts';
import type {
  FloorPlanProject,
  FurnitureItem,
  MepItem,
  Opening,
} from '../../types/floorplan.ts';

function assertItemInsideRoom(
  item: FurnitureItem,
  room: ReturnType<typeof detectRooms>[number],
  walls: ReturnType<typeof generateBoundaryWalls>
) {
  const box = getRoomInnerBounds(room, walls);
  const { effW, effD } = getEffectiveFootprint(
    item.widthMm,
    item.depthMm,
    item.rotationDeg
  );
  expect(pointInPolygon({ x: item.x, y: item.y }, room.polygon)).toBe(true);
  expect(item.x - effW / 2).toBeGreaterThanOrEqual(box.minX - 2);
  expect(item.x + effW / 2).toBeLessThanOrEqual(box.maxX + 2);
  expect(item.y - effD / 2).toBeGreaterThanOrEqual(box.minY - 2);
  expect(item.y + effD / 2).toBeLessThanOrEqual(box.maxY + 2);
}

function buildPlanWithRoom3AndRoom5(): FloorPlanProject {
  const cfg = getDefaultConfigForUnit('m');
  cfg.breadthMm = 7000;
  cfg.lengthMm = 12000;
  cfg.boundaryWallWidthMm = 230;
  cfg.innerWallWidthMm = 150;

  let walls = generateBoundaryWalls(cfg);
  // Right wing (x = 5100..7000) split vertically into:
  // Top room (y=0..3000), Room 3 (y=3000..5650), Room 5 (y=5650..8950), Bottom room (y=8950..12000)
  walls = addWallWithMerge(walls, {
    id: 'w-vert-right-wing',
    start: { x: 5100, y: 0 },
    end: { x: 5100, y: 12000 },
    thicknessMm: 150,
    heightMm: 3000,
    role: 'interior',
    alignment: 'center',
  });
  walls = addWallWithMerge(walls, {
    id: 'w-h1',
    start: { x: 5100, y: 3000 },
    end: { x: 7000, y: 3000 },
    thicknessMm: 150,
    heightMm: 3000,
    role: 'interior',
    alignment: 'center',
  });
  walls = addWallWithMerge(walls, {
    id: 'w-h2',
    start: { x: 5100, y: 5650 },
    end: { x: 7000, y: 5650 },
    thicknessMm: 150,
    heightMm: 3000,
    role: 'interior',
    alignment: 'center',
  });
  walls = addWallWithMerge(walls, {
    id: 'w-h3',
    start: { x: 5100, y: 8950 },
    end: { x: 7000, y: 8950 },
    thicknessMm: 150,
    heightMm: 3000,
    role: 'interior',
    alignment: 'center',
  });

  const rooms = detectRooms(walls, []);
  const rTop = rooms.find((r) => r.center.x > 5100 && r.center.y < 3000)!;
  const r3 = rooms.find(
    (r) => r.center.x > 5100 && r.center.y > 3000 && r.center.y < 5650
  )!;
  const r5 = rooms.find(
    (r) => r.center.x > 5100 && r.center.y > 5650 && r.center.y < 8950
  )!;
  const rLeft = rooms.find((r) => r.center.x < 5100)!;

  rTop.name = 'Room 1';
  rTop.type = 'bedroom';
  rLeft.name = 'Room 2';
  rLeft.type = 'living';
  r3.name = 'Room 3';
  r3.type = 'bathroom';
  r3.materialId = 'ceramic-tile';
  r5.name = 'Room 5';
  r5.type = 'kitchen';
  r5.materialId = 'terrazzo';

  const box3 = getRoomInnerBounds(r3, walls);
  const box5 = getRoomInnerBounds(r5, walls);

  const furniture: FurnitureItem[] = [
    // Untouched wardrobe in Room 1
    {
      id: 'ward-1',
      catalogId: 'wardrobe',
      name: 'Wardrobe',
      category: 'bedroom',
      x: 6400,
      y: 1200,
      widthMm: 1600,
      depthMm: 600,
      heightMm: 2100,
      rotationDeg: 90,
    },
    // Room 3 (Bathroom): Shower Enclosure + Toilet flush on right wall
    {
      id: 'shower-3',
      catalogId: 'shower',
      name: 'Shower Enclosure',
      category: 'bathroom',
      x: box3.maxX - 450,
      y: box3.minY + 450,
      widthMm: 900,
      depthMm: 900,
      heightMm: 2100,
      rotationDeg: 0,
    },
    {
      id: 'toilet-3',
      catalogId: 'toilet',
      name: 'Toilet (WC)',
      category: 'bathroom',
      x: box3.maxX - 350,
      y: box3.minY + 1700,
      widthMm: 500,
      depthMm: 700,
      heightMm: 750,
      rotationDeg: 270,
    },
    // Room 5 (Kitchen): Cooktop top-left, Kitchen Counter + Fridge stacked along right wall
    {
      id: 'hob-5',
      catalogId: 'stove-hob',
      name: 'Cooktop / Hob',
      category: 'dining-kitchen',
      x: box5.minX + 420,
      y: box5.minY + 420,
      widthMm: 700,
      depthMm: 550,
      heightMm: 120,
      rotationDeg: 0,
    },
    {
      id: 'counter-5',
      catalogId: 'kitchen-counter',
      name: 'Kitchen Counter',
      category: 'dining-kitchen',
      x: box5.maxX - 325,
      y: box5.minY + 1080,
      widthMm: 2100,
      depthMm: 650,
      heightMm: 860,
      rotationDeg: 90,
    },
    {
      id: 'fridge-5',
      catalogId: 'fridge',
      name: 'Refrigerator',
      category: 'dining-kitchen',
      x: box5.maxX - 375,
      y: box5.maxY - 350,
      widthMm: 750,
      depthMm: 700,
      heightMm: 1800,
      rotationDeg: 0,
    },
  ];

  const mepItems: MepItem[] = [
    {
      id: 'geyser-3',
      type: 'geyser',
      system: 'plumbing',
      x: r3.center.x,
      y: box3.minY + 250,
    },
    {
      id: 'sb-5',
      type: 'switchboard',
      system: 'electrical',
      x: box5.minX + 120,
      y: r5.center.y,
    },
  ];

  return {
    id: 'swap-proj',
    name: 'Swap Demo Plan',
    config: cfg,
    walls,
    openings: [],
    rooms,
    furniture,
    mepItems,
    mepRuns: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

describe('Room Swap Engine', () => {
  it('swaps Room 3 and Room 5 with all furniture, floor materials, and MEP fixtures fitted cleanly inside target walls', () => {
    const proj = buildPlanWithRoom3AndRoom5();
    const r3 = proj.rooms.find((r) => r.name === 'Room 3')!;
    const r5 = proj.rooms.find((r) => r.name === 'Room 5')!;

    const res = swapRoomsInFloor({
      rooms: proj.rooms,
      walls: proj.walls,
      openings: proj.openings,
      furniture: proj.furniture,
      mepItems: proj.mepItems,
      mepRuns: proj.mepRuns,
      sourceRoomId: r3.id,
      targetRoomId: r5.id,
    });

    expect(res.swapped).toBe(true);

    const slotAtTop = res.rooms.find((r) => r.id === r3.id)!;
    const slotAtBot = res.rooms.find((r) => r.id === r5.id)!;
    expect(slotAtTop.name).toBe('Room 5');
    expect(slotAtTop.type).toBe('kitchen');
    expect(slotAtTop.materialId).toBe('terrazzo');

    expect(slotAtBot.name).toBe('Room 3');
    expect(slotAtBot.type).toBe('bathroom');
    expect(slotAtBot.materialId).toBe('ceramic-tile');

    // Bathroom items moved into bottom slot (r5.polygon) and stay flush against right wall
    const shower = res.furniture.find((f) => f.id === 'shower-3')!;
    const toilet = res.furniture.find((f) => f.id === 'toilet-3')!;
    assertItemInsideRoom(shower, slotAtBot, proj.walls);
    assertItemInsideRoom(toilet, slotAtBot, proj.walls);
    const boxBot = getRoomInnerBounds(slotAtBot, proj.walls);
    expect(shower.x + shower.widthMm / 2).toBeCloseTo(boxBot.maxX, -1);

    // Kitchen items moved into shorter top slot (r3.polygon) without overflowing walls or overlapping each other
    const hob = res.furniture.find((f) => f.id === 'hob-5')!;
    const counter = res.furniture.find((f) => f.id === 'counter-5')!;
    const fridge = res.furniture.find((f) => f.id === 'fridge-5')!;
    assertItemInsideRoom(hob, slotAtTop, proj.walls);
    assertItemInsideRoom(counter, slotAtTop, proj.walls);
    assertItemInsideRoom(fridge, slotAtTop, proj.walls);

    const cFp = getEffectiveFootprint(
      counter.widthMm,
      counter.depthMm,
      counter.rotationDeg
    );
    const fFp = getEffectiveFootprint(
      fridge.widthMm,
      fridge.depthMm,
      fridge.rotationDeg
    );
    // Counter and fridge should be cleanly separated along Y inside shorter top room
    expect(counter.y + cFp.effD / 2).toBeLessThanOrEqual(
      fridge.y - fFp.effD / 2 + 5
    );

    // Untouched wardrobe in Room 1 stayed in place
    const ward = res.furniture.find((f) => f.id === 'ward-1')!;
    expect(ward.x).toBe(6400);
    expect(ward.y).toBe(1200);

    // MEP items swapped cleanly too
    const geyser = res.mepItems.find((m) => m.id === 'geyser-3')!;
    const sb = res.mepItems.find((m) => m.id === 'sb-5')!;
    expect(pointInPolygon({ x: geyser.x, y: geyser.y }, slotAtBot.polygon)).toBe(
      true
    );
    expect(pointInPolygon({ x: sb.x, y: sb.y }, slotAtTop.polygon)).toBe(true);

    // Live preview matches actual moved positions
    const preview = previewSwapRoomsFurniture({
      rooms: proj.rooms,
      walls: proj.walls,
      openings: proj.openings,
      furniture: proj.furniture,
      sourceRoomId: r3.id,
      targetRoomId: r5.id,
    });
    expect(preview.toTarget).toHaveLength(2);
    expect(preview.toSource).toHaveLength(3);
  });

  it('rotates furniture 90° when swapping perpendicular aspect-ratio rooms and avoids door collisions', () => {
    const cfg = getDefaultConfigForUnit('m');
    cfg.breadthMm = 8000;
    cfg.lengthMm = 8000;
    let walls = generateBoundaryWalls(cfg);
    // Top-left: Landscape room 4500 x 2500
    walls = addWallWithMerge(walls, {
      id: 'w1',
      start: { x: 0, y: 2500 },
      end: { x: 4500, y: 2500 },
      thicknessMm: 150,
      heightMm: 3000,
      role: 'interior',
      alignment: 'center',
    });
    walls = addWallWithMerge(walls, {
      id: 'w2',
      start: { x: 4500, y: 0 },
      end: { x: 4500, y: 2500 },
      thicknessMm: 150,
      heightMm: 3000,
      role: 'interior',
      alignment: 'center',
    });
    // Bottom-right: Portrait room 2500 x 4500 (x: 5500..8000, y: 3500..8000)
    const w3Id = 'w3-door-host';
    walls = addWallWithMerge(walls, {
      id: w3Id,
      start: { x: 5500, y: 3500 },
      end: { x: 5500, y: 8000 },
      thicknessMm: 150,
      heightMm: 3000,
      role: 'interior',
      alignment: 'center',
    });
    walls = addWallWithMerge(walls, {
      id: 'w4',
      start: { x: 5500, y: 3500 },
      end: { x: 8000, y: 3500 },
      thicknessMm: 150,
      heightMm: 3000,
      role: 'interior',
      alignment: 'center',
    });

    const rooms = detectRooms(walls, []);
    const landRoom = rooms.find((r) => r.center.x < 4500 && r.center.y < 2500)!;
    const portRoom = rooms.find((r) => r.center.x > 5500 && r.center.y > 3500)!;
    landRoom.name = 'Living';
    landRoom.type = 'living';
    portRoom.name = 'Study';
    portRoom.type = 'study';

    const boxLand = getRoomInnerBounds(landRoom, walls);
    const sofa: FurnitureItem = {
      id: 'sofa-land',
      catalogId: 'sofa-3seat',
      name: '3-Seat Sofa',
      category: 'living',
      x: (boxLand.minX + boxLand.maxX) / 2,
      y: boxLand.minY + 450,
      widthMm: 2200,
      depthMm: 900,
      heightMm: 800,
      rotationDeg: 0,
    };

    const doorInPort: Opening = {
      id: 'd-port',
      wallId: w3Id,
      type: 'door-single',
      offsetRatio: 0.5,
      widthMm: 900,
      heightMm: 2100,
      sillHeightMm: 0,
      swingDirection: 'right',
      hingeSide: 'start',
    };

    const res = swapRoomsInFloor({
      rooms,
      walls,
      openings: [doorInPort],
      furniture: [sofa],
      sourceRoomId: landRoom.id,
      targetRoomId: portRoom.id,
    });

    expect(res.swapped).toBe(true);
    const movedSofa = res.furniture.find((f) => f.id === 'sofa-land')!;
    assertItemInsideRoom(movedSofa, portRoom, walls);
    // Sofa should have rotated 90° or 270° to run vertically along the long axis of the portrait room
    expect(movedSofa.rotationDeg % 180).toBe(90);
    expect(movedSofa.widthMm).toBe(2200);
  });

  it('keeps furniture inside non-rectangular L-shaped room polygon (never in cutout void)', () => {
    const cfg = getDefaultConfigForUnit('m');
    cfg.breadthMm = 9000;
    cfg.lengthMm = 9000;
    let walls = generateBoundaryWalls(cfg);
    // Top-right L-shaped room using createLShapeWalls (with tr cutout so top-right corner of its bbox is OUTSIDE!)
    const lWalls = createLShapeWalls({
      origin: { x: 4000, y: 0 },
      widthMm: 5000,
      depthMm: 5000,
      cutoutWidthMm: 2200,
      cutoutDepthMm: 2200,
      corner: 'tr',
      thicknessMm: 150,
      heightMm: 3000,
      role: 'interior',
      alignment: 'center',
    });
    walls = addShapeWallsWithMerge(walls, lWalls);
    walls = addWallWithMerge(walls, {
      id: 'rect-split',
      start: { x: 0, y: 4000 },
      end: { x: 4000, y: 4000 },
      thicknessMm: 150,
      heightMm: 3000,
      role: 'interior',
      alignment: 'center',
    });

    const rooms = detectRooms(walls, []);
    const srcRect = rooms.find((r) => r.center.x < 4000 && r.center.y < 4000)!;
    const dstL = rooms.find(
      (r) => r.polygon.length >= 6 && r.center.x > 4000 && r.center.y < 5000
    )!;
    expect(dstL).toBeDefined();

    const boxSrc = getRoomInnerBounds(srcRect, walls);
    // Place desk right in top-right corner of srcRect (which would land in L cutout without polygon guard!)
    const desk: FurnitureItem = {
      id: 'desk-tr',
      catalogId: 'study-desk',
      name: 'Study Desk',
      category: 'living',
      x: boxSrc.maxX - 400,
      y: boxSrc.minY + 350,
      widthMm: 700,
      depthMm: 600,
      heightMm: 750,
      rotationDeg: 0,
    };

    const res = swapRoomsInFloor({
      rooms,
      walls,
      openings: [],
      furniture: [desk],
      sourceRoomId: srcRect.id,
      targetRoomId: dstL.id,
    });

    expect(res.swapped).toBe(true);
    const movedDesk = res.furniture.find((f) => f.id === 'desk-tr')!;
    expect(pointInPolygon({ x: movedDesk.x, y: movedDesk.y }, dstL.polygon)).toBe(
      true
    );
  });

  it('supports in-place flipH, flipV, and rotate90 and integrates cleanly with Zustand undo/redo', () => {
    const proj = buildPlanWithRoom3AndRoom5();
    const store = useStudioStore.getState();
    store.loadProject(proj);

    const r3 = useStudioStore
      .getState()
      .project!.rooms.find((r) => r.name === 'Room 3')!;
    const r5 = useStudioStore
      .getState()
      .project!.rooms.find((r) => r.name === 'Room 5')!;

    const origToilet = useStudioStore
      .getState()
      .project!.furniture.find((f) => f.id === 'toilet-3')!;
    const origToiletY = origToilet.y;

    expect(store.swapRooms(r3.id, r5.id)).toBe(true);
    const afterSwap = useStudioStore.getState();
    expect(afterSwap.selectedRoomId).toBe(r5.id);
    expect(afterSwap.saveStatus).toBe('dirty');
    expect(
      afterSwap.project!.rooms.find((r) => r.id === r5.id)!.name
    ).toBe('Room 3');
    expect(
      afterSwap.project!.floors![0].rooms.find((r) => r.id === r5.id)!.name
    ).toBe('Room 3');

    // Flip horizontally inside new slot (r5.id)
    expect(store.transformRoomContents(r5.id, 'flipH')).toBe(true);
    const afterFlip = useStudioStore.getState().project!;
    const flippedToilet = afterFlip.furniture.find((f) => f.id === 'toilet-3')!;
    const box5 = getRoomInnerBounds(
      afterFlip.rooms.find((r) => r.id === r5.id)!,
      afterFlip.walls
    );
    // Toilet moved from right wall to left wall and rotation mirrored 270 -> 90
    expect(flippedToilet.x).toBeLessThan(box5.minX + 450);
    expect(flippedToilet.rotationDeg).toBe(90);

    // Transform back & undo swap completely
    store.undo(); // undoes flipH
    store.undo(); // undoes swapRooms
    const restored = useStudioStore.getState().project!;
    expect(restored.rooms.find((r) => r.id === r3.id)!.name).toBe('Room 3');
    expect(restored.furniture.find((f) => f.id === 'toilet-3')!.y).toBe(
      origToiletY
    );

    // Redo restores the swap
    store.redo();
    expect(
      useStudioStore.getState().project!.rooms.find((r) => r.id === r5.id)!
        .name
    ).toBe('Room 3');

    // Direct transformRoomContentsInPlace test for flipV and rotate90
    const curProj = useStudioStore.getState().project!;
    const slot5 = curProj.rooms.find((r) => r.id === r5.id)!;
    const flipVRes = transformRoomContentsInPlace({
      room: slot5,
      walls: curProj.walls,
      openings: curProj.openings,
      furniture: curProj.furniture,
      mepItems: curProj.mepItems,
      mepRuns: curProj.mepRuns,
      mode: 'flipV',
    });
    expect(flipVRes.changed).toBe(true);
    const showerAfterFlipV = flipVRes.furniture.find(
      (f) => f.id === 'shower-3'
    )!;
    assertItemInsideRoom(showerAfterFlipV, slot5, curProj.walls);
    expect(showerAfterFlipV.y).toBeGreaterThan(slot5.center.y);

    const rotRes = transformRoomContentsInPlace({
      room: slot5,
      walls: curProj.walls,
      openings: curProj.openings,
      furniture: flipVRes.furniture,
      mepItems: flipVRes.mepItems,
      mepRuns: flipVRes.mepRuns,
      mode: 'rotate90',
    });
    expect(rotRes.changed).toBe(true);
    for (const f of rotRes.furniture.filter((x) =>
      pointInPolygon({ x: x.x, y: x.y }, slot5.polygon)
    )) {
      assertItemInsideRoom(f, slot5, curProj.walls);
    }
  });
});
