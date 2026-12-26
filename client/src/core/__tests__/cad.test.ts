import { describe, expect, it } from 'vitest';
import { getDefaultConfigForUnit, toMm } from '../units.ts';
import { generateBoundaryWalls } from '../plotGenerator.ts';
import { createLShapeWalls, createRectangleWalls } from '../shapes.ts';
import {
  addShapeWallsWithMerge,
  addWallWithMerge,
  findAxisWallClearances,
  findSnapPoint,
  moveWallEndpoint,
  moveWallWhole,
} from '../wallOps.ts';
import { dist } from '../geometry.ts';
import {
  computeAnchoredZoomCamera,
  computeCenteredCameraForViewport,
  computeFitZoom,
  getProjectPlotBounds,
  getWorkspaceScrollBounds,
} from '../cameraMath.ts';
import {
  getRoomResizeCapability,
  resizeRoomByDimensions,
} from '../roomResize.ts';
import { detectRooms } from '../roomDetector.ts';
import { useStudioStore } from '../../store/studioStore.ts';

describe('Collinear merge & shape placement', () => {
  it('merges a rectangle placed flush against boundary walls without duplicating them', () => {
    const cfg = getDefaultConfigForUnit('ft');
    cfg.breadthMm = toMm(30, 'ft');
    cfg.lengthMm = toMm(40, 'ft');
    const boundary = generateBoundaryWalls(cfg);

    // Place a 15 x 15 ft room in top-left corner touching top and left boundary walls
    const roomRect = createRectangleWalls({
      origin: { x: 0, y: 0 },
      widthMm: toMm(15, 'ft'),
      depthMm: toMm(15, 'ft'),
      thicknessMm: cfg.innerWallWidthMm,
      heightMm: cfg.defaultWallHeightMm,
      role: 'interior',
      alignment: 'center',
    });

    const combined = addShapeWallsWithMerge(boundary, roomRect);
    const boundarySegments = combined.filter((w) => w.role === 'boundary');
    const interiorSegments = combined.filter((w) => w.role === 'interior');

    // Only the 2 interior edges (right & bottom of the 15x15 room) should be added!
    expect(interiorSegments).toHaveLength(2);
    // Boundary walls split cleanly at 15 ft
    expect(boundarySegments.length).toBeGreaterThanOrEqual(6);
  });

  it('supports placing an L-shape room inside the plot', () => {
    const cfg = getDefaultConfigForUnit('m');
    const boundary = generateBoundaryWalls(cfg);
    const lRoom = createLShapeWalls({
      origin: { x: 1000, y: 1000 },
      widthMm: 5000,
      depthMm: 6000,
      cutoutWidthMm: 2000,
      cutoutDepthMm: 2500,
      corner: 'tr',
      thicknessMm: cfg.innerWallWidthMm,
      heightMm: cfg.defaultWallHeightMm,
    });
    const combined = addShapeWallsWithMerge(boundary, lRoom);
    expect(combined.filter((w) => w.role === 'interior')).toHaveLength(6);
  });
});

describe('Automatic room detection', () => {
  it('detects 1 enclosed room for empty boundary and 2 rooms when split by interior wall', () => {
    const cfg = getDefaultConfigForUnit('m');
    cfg.breadthMm = 10000;
    cfg.lengthMm = 12000;
    const boundary = generateBoundaryWalls(cfg);

    const rooms1 = detectRooms(boundary);
    expect(rooms1).toHaveLength(1);

    // Split horizontally at y = 5000
    const withSplit = addWallWithMerge(boundary, {
      id: 'split-1',
      start: { x: 0, y: 5000 },
      end: { x: 10000, y: 5000 },
      thicknessMm: cfg.innerWallWidthMm,
      heightMm: cfg.defaultWallHeightMm,
      role: 'interior',
      alignment: 'center',
    });

    const rooms2 = detectRooms(withSplit);
    expect(rooms2).toHaveLength(2);
  });

  it('computes live above/below/left/right wall clearances from any point', () => {
    const cfg = getDefaultConfigForUnit('cm');
    cfg.breadthMm = 7000; // 700 cm
    cfg.lengthMm = 17000; // 1700 cm
    const boundary = generateBoundaryWalls(cfg);

    const clr = findAxisWallClearances({ x: 3000, y: 5000 }, boundary);
    expect(clr.up?.distMm).toBeCloseTo(5000, 1);
    expect(clr.down?.distMm).toBeCloseTo(12000, 1);
    expect(clr.left?.distMm).toBeCloseTo(3000, 1);
    expect(clr.right?.distMm).toBeCloseTo(4000, 1);
  });

  it('auto-snaps free-drawn walls to 90 degrees near axes while allowing intentional tilted angles', () => {
    const cfg = getDefaultConfigForUnit('m');
    cfg.breadthMm = 7000;
    cfg.lengthMm = 17000;
    const walls = generateBoundaryWalls(cfg);
    const anchorStart = { x: 1000, y: 5100 };

    // Minor cursor wiggle (~8° off horizontal) auto-snaps cleanly to 0° (y === anchorStart.y)
    const hSnap = findSnapPoint(
      { x: 4000, y: 5520 },
      {
        walls,
        zoomPxPerMm: 0.05,
        unit: 'm',
        snapEnabled: true,
        gridEnabled: true,
        orthoEnabled: true,
        anchorStart,
      }
    );
    expect(hSnap.point.y).toBe(anchorStart.y);

    // Minor cursor wiggle (~8° off vertical) auto-snaps cleanly to 90° (x === anchorStart.x)
    const vSnap = findSnapPoint(
      { x: 1420, y: 8100 },
      {
        walls,
        zoomPxPerMm: 0.05,
        unit: 'm',
        snapEnabled: true,
        gridEnabled: true,
        orthoEnabled: true,
        anchorStart,
      }
    );
    expect(vSnap.point.x).toBe(anchorStart.x);

    // Pulling cursor noticeably diagonally (~35° down-right) releases into free tilted wall drawing
    const tilted = findSnapPoint(
      { x: 3500, y: 6850 },
      {
        walls,
        zoomPxPerMm: 0.05,
        unit: 'm',
        snapEnabled: true,
        gridEnabled: true,
        orthoEnabled: true,
        anchorStart,
      }
    );
    expect(tilted.point.x).not.toBe(anchorStart.x);
    expect(tilted.point.y).not.toBe(anchorStart.y);

    // Dragging horizontally to meet the right boundary wall (x=7000) snaps cleanly on-wall at exact y=anchorStart.y
    const tJunctionSnap = findSnapPoint(
      { x: 6950, y: 5300 },
      {
        walls,
        zoomPxPerMm: 0.05,
        unit: 'm',
        snapEnabled: true,
        gridEnabled: true,
        orthoEnabled: true,
        anchorStart,
      }
    );
    expect(tJunctionSnap.type).toBe('on-wall');
    expect(tJunctionSnap.point.x).toBeCloseTo(7000, 1);
    expect(tJunctionSnap.point.y).toBe(anchorStart.y);
  });

  it('keeps the home mid-centered on zoom/out and computes valid scrollbar metrics', () => {
    const cfg = getDefaultConfigForUnit('m');
    cfg.breadthMm = 7000;
    cfg.lengthMm = 17000;
    const walls = generateBoundaryWalls(cfg);
    const bounds = getProjectPlotBounds(cfg.breadthMm, cfg.lengthMm, walls);
    const vw = 1000;
    const vh = 700;
    const fitZ = computeFitZoom(bounds, vw, vh);
    const centered = computeCenteredCameraForViewport(fitZ, bounds, vw, vh);

    // Home midpoint projects directly to (vw/2, vh/2)
    expect(centered.panX + bounds.centerX * centered.zoomPxPerMm).toBeCloseTo(vw / 2, 1);
    expect(centered.panY + bounds.centerY * centered.zoomPxPerMm).toBeCloseTo(vh / 2, 1);

    // Zooming in from viewport center keeps the home centered horizontally & vertically
    const zoomedIn = computeAnchoredZoomCamera({
      camera: centered,
      nextZoom: fitZ * 2.2,
      pivotPx: { x: vw / 2, y: vh / 2 },
      viewportW: vw,
      viewportH: vh,
      bounds,
    });
    expect(zoomedIn.panX + bounds.centerX * zoomedIn.zoomPxPerMm).toBeCloseTo(vw / 2, 1);

    // Zooming out from an off-center cursor near outer canvas re-centers home in viewport
    const pannedWayLeft = { ...zoomedIn, panX: zoomedIn.panX - 180 };
    const zoomedOut = computeAnchoredZoomCamera({
      camera: pannedWayLeft,
      nextZoom: fitZ * 0.95,
      pivotPx: { x: 40, y: 40 },
      viewportW: vw,
      viewportH: vh,
      bounds,
      anchorToCenterIfOutsideHome: true,
    });
    expect(zoomedOut.panX + bounds.centerX * zoomedOut.zoomPxPerMm).toBeCloseTo(vw / 2, 1);

    // Scrollbar metrics stay bounded cleanly in [0, 1]
    const scroll = getWorkspaceScrollBounds(bounds, zoomedIn, vw, vh);
    expect(scroll.thumbSizeRatioX).toBeGreaterThan(0.1);
    expect(scroll.thumbSizeRatioX).toBeLessThan(1);
    expect(scroll.thumbOffsetRatioX).toBeGreaterThanOrEqual(0);
    expect(scroll.thumbOffsetRatioX).toBeLessThanOrEqual(1);
  });

  it('resizes a room clear length/width via interior walls only while expanding neighbor rooms and locking boundary walls', () => {
    const cfg = getDefaultConfigForUnit('m');
    cfg.breadthMm = 7000;
    cfg.lengthMm = 17000;
    let walls = generateBoundaryWalls(cfg);
    // Split plot with Room 1 (top-left), Room 2 (top-right), and open Room 3 below
    walls = addWallWithMerge(walls, {
      id: 'mid-v',
      start: { x: 3500, y: 0 },
      end: { x: 3500, y: 4870 },
      thicknessMm: cfg.innerWallWidthMm,
      heightMm: cfg.defaultWallHeightMm,
      role: 'interior',
      alignment: 'center',
    });
    walls = addWallWithMerge(walls, {
      id: 'r1-h',
      start: { x: 0, y: 3945 },
      end: { x: 3500, y: 3945 },
      thicknessMm: cfg.innerWallWidthMm,
      heightMm: cfg.defaultWallHeightMm,
      role: 'interior',
      alignment: 'center',
    });
    walls = addWallWithMerge(walls, {
      id: 'r2-h',
      start: { x: 3500, y: 4870 },
      end: { x: 7000, y: 4870 },
      thicknessMm: cfg.innerWallWidthMm,
      heightMm: cfg.defaultWallHeightMm,
      role: 'interior',
      alignment: 'center',
    });

    const initialRooms = detectRooms(walls, []);
    const room1 = initialRooms.find((r) => r.center.x < 3500 && r.center.y < 3945)!;
    const room2 = initialRooms.find((r) => r.center.x > 3500 && r.center.y < 4870)!;
    const hall = initialRooms.find((r) => r.center.y > 5000)!;
    // Centerline 3945 minus average wall thickness ((230+115)/2 = 172.5) gives clear height 3772.5
    expect(room1.heightMm).toBeCloseTo(3772.5, 0);

    // Room 1 sits on left & top boundaries, so right & bottom are adjustable
    const cap1 = getRoomResizeCapability(room1, walls);
    expect(cap1.canResizeWidth).toBe(true);
    expect(cap1.canResizeHeight).toBe(true);

    // Hall spans full boundary width (0..7000), so its width must remain locked
    const capHall = getRoomResizeCapability(hall, walls);
    expect(capHall.canResizeWidth).toBe(false);

    // Shrink Room 1 length from ~3.83m to 3.50m => bottom wall shifts up, Hall grows
    const afterHeight = resizeRoomByDimensions(walls, initialRooms, room1.id, {
      heightMm: 3500,
    });
    expect(afterHeight.resized).toBe(true);
    const updatedR1 = afterHeight.rooms.find((r) => r.id === room1.id)!;
    const updatedHall = afterHeight.rooms.find((r) => r.id === hall.id)!;
    expect(updatedR1.heightMm).toBeCloseTo(3500, -1);
    expect(updatedHall.areaSqMm).toBeGreaterThan(hall.areaSqMm);

    // Verify outer boundary walls remained strictly at 0..7000 x 0..17000
    const bXs = afterHeight.walls
      .filter((w) => w.role === 'boundary')
      .flatMap((w) => [w.start.x, w.end.x]);
    const bYs = afterHeight.walls
      .filter((w) => w.role === 'boundary')
      .flatMap((w) => [w.start.y, w.end.y]);
    expect(Math.min(...bXs)).toBe(0);
    expect(Math.max(...bXs)).toBe(7000);
    expect(Math.min(...bYs)).toBe(0);
    expect(Math.max(...bYs)).toBe(17000);

    // Shrink Room 1 width from 3.38m to 3.00m => shared vertical wall moves left, Room 2 widens
    const afterWidth = resizeRoomByDimensions(
      afterHeight.walls,
      afterHeight.rooms,
      room1.id,
      { widthMm: 3000 }
    );
    expect(afterWidth.resized).toBe(true);
    const narrowedR1 = afterWidth.rooms.find((r) => r.id === room1.id)!;
    const widenedR2 = afterWidth.rooms.find((r) => r.id === room2.id)!;
    expect(narrowedR1.widthMm).toBeCloseTo(3000, -1);
    expect(widenedR2.widthMm).toBeGreaterThan(room2.widthMm);
  });
});

describe('Junction-aware wall endpoint and wall-body dragging', () => {
  function makeTJunctionWalls() {
    const cfg = getDefaultConfigForUnit('m');
    cfg.breadthMm = 7000;
    cfg.lengthMm = 17000;
    let walls = generateBoundaryWalls(cfg);
    // Split left-to-right room wall at (5250, 5250), with right segment tilted slightly upward (352 deg)
    walls = addWallWithMerge(walls, {
      id: 'w-left-side',
      start: { x: 3637, y: 5305 },
      end: { x: 5250, y: 5250 },
      thicknessMm: 260,
      heightMm: 3500,
      role: 'interior',
      alignment: 'center',
    });
    walls = addWallWithMerge(walls, {
      id: 'w-right-tilted',
      start: { x: 5250, y: 5250 },
      end: { x: 7000, y: 5000 },
      thicknessMm: 260,
      heightMm: 3500,
      role: 'interior',
      alignment: 'center',
    });
    walls = addWallWithMerge(walls, {
      id: 'w-vert-below',
      start: { x: 5250, y: 5250 },
      end: { x: 5250, y: 7500 },
      thicknessMm: 260,
      heightMm: 3500,
      role: 'interior',
      alignment: 'center',
    });
    walls = addWallWithMerge(walls, {
      id: 'w-vert-above-left',
      start: { x: 3622, y: 0 },
      end: { x: 3637, y: 5305 },
      thicknessMm: 260,
      heightMm: 3500,
      role: 'interior',
      alignment: 'center',
    });
    walls = addWallWithMerge(walls, {
      id: 'w-bottom-room3',
      start: { x: 5250, y: 7500 },
      end: { x: 7000, y: 7500 },
      thicknessMm: 260,
      heightMm: 3500,
      role: 'interior',
      alignment: 'center',
    });
    return walls;
  }

  it('straightens tilted T-junction wall upward by lengthening the perpendicular below wall instead of tilting the side wall', () => {
    const walls = makeTJunctionWalls();
    const moved = moveWallEndpoint(walls, 'w-right-tilted', 'start', {
      x: 5250,
      y: 5000,
    });

    const rightW = moved.find((w) => w.id === 'w-right-tilted')!;
    const sideW = moved.find((w) => w.id === 'w-left-side')!;
    const belowW = moved.find((w) => w.id === 'w-vert-below')!;

    // Selected wall becomes straight horizontal (1.75 m)
    expect(rightW.start).toEqual({ x: 5250, y: 5000 });
    expect(rightW.end).toEqual({ x: 7000, y: 5000 });
    expect(dist(rightW.start, rightW.end)).toBeCloseTo(1750, 1);

    // Below vertical wall extends upward from 2.25 m to 2.50 m without tilting
    expect(belowW.start).toEqual({ x: 5250, y: 5000 });
    expect(belowW.end).toEqual({ x: 5250, y: 7500 });
    expect(dist(belowW.start, belowW.end)).toBeCloseTo(2500, 1);

    // Side wall (1.61 m) stays strictly un-tilted at (5250, 5250), forming a clean T-junction on belowW
    expect(sideW.start).toEqual({ x: 3637, y: 5305 });
    expect(sideW.end).toEqual({ x: 5250, y: 5250 });

    // Rooms remain watertight and detected accurately
    const rooms = detectRooms(moved, []);
    expect(rooms.length).toBeGreaterThanOrEqual(3);
    const room3 = rooms.find(
      (r) => r.center.x > 5250 && r.center.y > 5000 && r.center.y < 7500
    );
    expect(room3).toBeDefined();
  });

  it('moves whole wall upward at a T-junction without tilting side wall or bending outer boundary wall', () => {
    const walls = makeTJunctionWalls();
    const moved = moveWallWhole(walls, 'w-right-tilted', { x: 0, y: -250 });

    const rightW = moved.find((w) => w.id === 'w-right-tilted')!;
    const sideW = moved.find((w) => w.id === 'w-left-side')!;
    const belowW = moved.find((w) => w.id === 'w-vert-below')!;

    // Endpoints stay aligned on x=5250 (vertical below wall) and x=7000 (right boundary)
    expect(rightW.start.x).toBeCloseTo(5250, 1);
    expect(rightW.end.x).toBeCloseTo(7000, 1);
    expect(rightW.start.y).toBeLessThan(5250);

    // Below wall lengthened vertically along x=5250
    expect(belowW.start.x).toBeCloseTo(5250, 1);
    expect(dist(belowW.start, belowW.end)).toBeGreaterThan(2400);

    // Side wall stayed completely un-tilted
    expect(sideW.end).toEqual({ x: 5250, y: 5250 });

    // Right boundary walls stayed strictly at x=7000
    const rightBoundaryXs = moved
      .filter((w) => w.role === 'boundary' && w.start.x > 6500 && w.end.x > 6500)
      .flatMap((w) => [w.start.x, w.end.x]);
    expect(rightBoundaryXs.length).toBeGreaterThanOrEqual(4);
    for (const bx of rightBoundaryXs) {
      expect(bx).toBeCloseTo(7000, 1);
    }
  });

  it('updates Zustand store cleanly via previewMoveWallEndpoint + finalizeWallGeometryChange', () => {
    const cfg = getDefaultConfigForUnit('m');
    cfg.breadthMm = 7000;
    cfg.lengthMm = 17000;
    const walls = makeTJunctionWalls();
    const store = useStudioStore.getState();
    store.loadProject({
      id: 'drag-store-test',
      name: 'Drag Store Test',
      config: cfg,
      walls,
      openings: [],
      rooms: detectRooms(walls, []),
      furniture: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    const initialWalls = structuredClone(useStudioStore.getState().project!.walls);
    store.beginDragSnapshot();
    store.previewMoveWallEndpoint(
      'w-right-tilted',
      'start',
      { x: 5250, y: 5000 },
      initialWalls
    );
    store.finalizeWallGeometryChange();

    const updated = useStudioStore.getState().project!;
    expect(updated.walls.find((w) => w.id === 'w-right-tilted')!.start).toEqual({
      x: 5250,
      y: 5000,
    });
    expect(updated.walls.find((w) => w.id === 'w-vert-below')!.start).toEqual({
      x: 5250,
      y: 5000,
    });
    expect(updated.walls.find((w) => w.id === 'w-left-side')!.end).toEqual({
      x: 5250,
      y: 5250,
    });
    expect(updated.rooms.length).toBeGreaterThanOrEqual(3);
  });

  it('keeps side wall un-tilted and room watertight when moving a T-junction wall downward', () => {
    const walls = makeTJunctionWalls();
    const moved = moveWallEndpoint(walls, 'w-right-tilted', 'start', {
      x: 5250,
      y: 5500,
    });

    const rightW = moved.find((w) => w.id === 'w-right-tilted')!;
    const sideW = moved.find((w) => w.id === 'w-left-side')!;
    const belowW = moved.find((w) => w.id === 'w-vert-below')!;

    expect(rightW.start).toEqual({ x: 5250, y: 5500 });
    expect(sideW.end).toEqual({ x: 5250, y: 5250 });
    // Vertical wall keeps (5250, 5250) so sideW stays attached without opening a gap
    expect(belowW.start).toEqual({ x: 5250, y: 5250 });
    expect(belowW.end).toEqual({ x: 5250, y: 7500 });
    expect(detectRooms(moved, []).length).toBeGreaterThanOrEqual(3);
  });

  it('handles 4-way cross junctions cleanly without wall overlap or side-wall tilt', () => {
    const cfg = getDefaultConfigForUnit('m');
    cfg.breadthMm = 8000;
    cfg.lengthMm = 8000;
    let walls = generateBoundaryWalls(cfg);
    walls = addWallWithMerge(walls, {
      id: 'h-left',
      start: { x: 0, y: 4000 },
      end: { x: 4000, y: 4000 },
      thicknessMm: 200,
      heightMm: 3000,
      role: 'interior',
      alignment: 'center',
    });
    walls = addWallWithMerge(walls, {
      id: 'h-right',
      start: { x: 4000, y: 4000 },
      end: { x: 8000, y: 4000 },
      thicknessMm: 200,
      heightMm: 3000,
      role: 'interior',
      alignment: 'center',
    });
    walls = addWallWithMerge(walls, {
      id: 'v-up',
      start: { x: 4000, y: 0 },
      end: { x: 4000, y: 4000 },
      thicknessMm: 200,
      heightMm: 3000,
      role: 'interior',
      alignment: 'center',
    });
    walls = addWallWithMerge(walls, {
      id: 'v-down',
      start: { x: 4000, y: 4000 },
      end: { x: 4000, y: 8000 },
      thicknessMm: 200,
      heightMm: 3000,
      role: 'interior',
      alignment: 'center',
    });

    const moved = moveWallWhole(walls, 'h-right', { x: 0, y: -500 });
    expect(moved.find((w) => w.id === 'h-right')!.start).toEqual({ x: 4000, y: 3500 });
    expect(moved.find((w) => w.id === 'v-down')!.start).toEqual({ x: 4000, y: 3500 });
    expect(moved.find((w) => w.id === 'v-up')!.end).toEqual({ x: 4000, y: 3500 });
    expect(moved.find((w) => w.id === 'h-left')!.end).toEqual({ x: 4000, y: 4000 });
    expect(detectRooms(moved, [])).toHaveLength(4);
  });

  it('preserves 2-wall L-corner connectivity and aligns to nearest vertex in findSnapPoint', () => {
    const walls = [
      {
        id: 'l1',
        start: { x: 1000, y: 1000 },
        end: { x: 4000, y: 1000 },
        thicknessMm: 200,
        heightMm: 3000,
        role: 'interior' as const,
        alignment: 'center' as const,
      },
      {
        id: 'l2',
        start: { x: 4000, y: 1000 },
        end: { x: 4000, y: 4000 },
        thicknessMm: 200,
        heightMm: 3000,
        role: 'interior' as const,
        alignment: 'center' as const,
      },
      {
        id: 'far-x',
        start: { x: 3920, y: 6000 },
        end: { x: 3920, y: 7000 },
        thicknessMm: 200,
        heightMm: 3000,
        role: 'interior' as const,
        alignment: 'center' as const,
      },
    ];

    const cornerMoved = moveWallEndpoint(walls, 'l1', 'end', { x: 4200, y: 800 });
    expect(cornerMoved.find((w) => w.id === 'l1')!.end).toEqual({ x: 4200, y: 800 });
    expect(cornerMoved.find((w) => w.id === 'l2')!.start).toEqual({ x: 4200, y: 800 });

    // Closest vertex alignment picks x=4000 over earlier-in-array x=3920
    const snap = findSnapPoint(
      { x: 4010, y: 500 },
      {
        walls: [walls[2], walls[1]],
        zoomPxPerMm: 0.05,
        unit: 'm',
        snapEnabled: true,
        gridEnabled: true,
        orthoEnabled: true,
        anchorStart: { x: 7000, y: 500 },
      }
    );
    expect(snap.point).toEqual({ x: 4000, y: 500 });
  });
});
