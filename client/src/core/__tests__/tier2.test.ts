import { describe, expect, it } from 'vitest';
import { getDefaultConfigForUnit, toMm } from '../units.ts';
import { generateBoundaryWalls } from '../plotGenerator.ts';
import { detectRooms } from '../roomDetector.ts';
import { addWallWithMerge } from '../wallOps.ts';
import { useStudioStore } from '../../store/studioStore.ts';
import type { FloorPlanProject } from '../../types/floorplan.ts';

describe('Tier 2: Heights, Virtual Dividers, Pillars, Blueprint & Multi-Floor', () => {
  it('splits an open room using a virtual divider line and preserves custom wall heights', () => {
    const cfg = getDefaultConfigForUnit('ft');
    cfg.breadthMm = toMm(30, 'ft');
    cfg.lengthMm = toMm(40, 'ft');
    const boundary = generateBoundaryWalls(cfg);

    const project: FloorPlanProject = {
      id: 'tier2-test',
      name: 'Tier 2 Villa',
      config: cfg,
      walls: boundary,
      openings: [],
      rooms: [],
      furniture: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const store = useStudioStore.getState();
    store.loadProject(project);

    // Draw a virtual zone divider across the plot
    store.setDrawWallRole('divider');
    store.commitWall({ x: 0, y: toMm(20, 'ft') }, { x: cfg.breadthMm, y: toMm(20, 'ft') });

    const afterDiv = useStudioStore.getState().project!;
    expect(afterDiv.walls.some((w) => w.role === 'divider')).toBe(true);
    expect(afterDiv.rooms.length).toBe(2);

    // Update default wall & door heights globally while keeping custom-height wall intact
    const divWall = afterDiv.walls.find((w) => w.role === 'divider')!;
    store.updateWall(divWall.id, { heightMm: toMm(4, 'ft'), customHeight: true });
    store.updateConfig({
      defaultWallHeightMm: toMm(11, 'ft'),
      defaultDoorHeightMm: toMm(8, 'ft'),
    });

    const afterHeight = useStudioStore.getState().project!;
    expect(afterHeight.config.defaultWallHeightMm).toBeCloseTo(toMm(11, 'ft'), 2);
    expect(afterHeight.config.defaultDoorHeightMm).toBeCloseTo(toMm(8, 'ft'), 2);
    const updatedBoundary = afterHeight.walls.find((w) => w.role === 'boundary')!;
    expect(updatedBoundary.heightMm).toBeCloseTo(toMm(11, 'ft'), 2);
    const keptCustom = afterHeight.walls.find((w) => w.id === divWall.id)!;
    expect(keptCustom.heightMm).toBeCloseTo(toMm(4, 'ft'), 2);
  });

  it('adds pillars, calibrates blueprint scale, and manages multi-floor stories', () => {
    const store = useStudioStore.getState();
    store.addPillar({
      x: 1500,
      y: 1500,
      widthMm: 300,
      depthMm: 300,
      heightMm: 3048,
      shape: 'round',
    });
    expect(useStudioStore.getState().project!.pillars).toHaveLength(1);

    // Blueprint calibration: measured 1000mm represents 2500mm => 2.5x scale
    store.setUnderlay({
      imageDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      xMm: 0,
      yMm: 0,
      widthMm: 2000,
      heightMm: 1000,
      opacity: 0.5,
      locked: false,
      visible: true,
    });
    store.calibrateUnderlayScale(1000, 2500);
    const ul = useStudioStore.getState().project!.underlay!;
    expect(ul.widthMm).toBeCloseTo(5000, 1);
    expect(ul.heightMm).toBeCloseTo(2500, 1);

    // Add 1st Floor inheriting outer boundary walls
    store.addFloor(true);
    const multi = useStudioStore.getState().project!;
    expect(multi.floors).toHaveLength(2);
    expect(multi.activeFloorIndex).toBe(1);
    expect(multi.floors![1].name).toBe('1st Floor');
    expect(multi.walls.every((w) => w.role === 'boundary')).toBe(true);

    // Switch back to Ground Floor and verify Ground Floor kept its pillar
    store.switchFloor(0);
    expect(useStudioStore.getState().project!.pillars).toHaveLength(1);

    // Sanity check raw detectRooms + addWallWithMerge still clean
    const rawRooms = detectRooms(
      addWallWithMerge(generateBoundaryWalls(getDefaultConfigForUnit('m')), {
        id: 'div-direct',
        start: { x: 0, y: 5000 },
        end: { x: 9000, y: 5000 },
        thicknessMm: 24,
        heightMm: 3000,
        role: 'divider',
        alignment: 'center',
      })
    );
    expect(rawRooms).toHaveLength(2);
  });
});
