import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildFurnitureMesh3D } from '../../canvas/furniture3d.ts';
import { generateFloorPlanFromPrompt } from '../aiFloorPlanGenerator.ts';
import { FURNITURE_CATALOG } from '../furnitureCatalog.ts';
import { generateBoundaryWalls } from '../plotGenerator.ts';
import { detectRooms } from '../roomDetector.ts';
import { swapRoomsInFloor } from '../roomSwap.ts';
import { getDefaultConfigForUnit } from '../units.ts';
import { addWallWithMerge } from '../wallOps.ts';
import { useStudioStore } from '../../store/studioStore.ts';
import type { FloorPlanProject, FurnitureItem } from '../../types/floorplan.ts';

describe('Puja Temple Catalog, 3D Geometry, Editable Dimensions & AI Placement', () => {
  it('registers Puja Temple entries in catalog under puja category with default breadth, length, and height', () => {
    const main = FURNITURE_CATALOG.find((f) => f.catalogId === 'puja-temple');
    const compact = FURNITURE_CATALOG.find(
      (f) => f.catalogId === 'puja-temple-compact'
    );
    expect(main).toBeDefined();
    expect(main!.category).toBe('puja');
    expect(main!.widthMm).toBeGreaterThan(0);
    expect(main!.depthMm).toBeGreaterThan(0);
    expect(main!.heightMm).toBeGreaterThan(0);

    expect(compact).toBeDefined();
    expect(compact!.category).toBe('puja');
  });

  it('builds a multi-part 3D Puja Temple mesh that respects custom Breadth, Length, and Height (including > 2.3m)', () => {
    const sample: FurnitureItem = {
      id: 'puja-1',
      catalogId: 'puja-temple',
      name: 'Puja Temple (Mandir)',
      category: 'puja',
      x: 2000,
      y: 2000,
      widthMm: 1500, // 1.5 m breadth
      depthMm: 900, // 0.9 m length/depth
      heightMm: 2800, // 2.8 m height (> old 2.3m clamp)
      rotationDeg: 0,
      materialId: 'marble',
    };

    const group = buildFurnitureMesh3D(sample);
    // Detailed temple has base plinth, cabinet panels, pillars, arch, bell, diyas, shikhara tiers, kalash
    expect(group.children.length).toBeGreaterThanOrEqual(20);

    const box = new THREE.Box3().setFromObject(group);
    const size = new THREE.Vector3();
    box.getSize(size);

    expect(size.x).toBeCloseTo(1.5, 1);
    expect(size.z).toBeCloseTo(0.9, 1);
    expect(size.y).toBeCloseTo(2.8, 1);
    expect(box.min.y).toBeCloseTo(0, 2);
    expect(box.max.y).toBeCloseTo(2.8, 1);

    // Compact height scaling also stays bounded and well-formed
    const compactGroup = buildFurnitureMesh3D({
      ...sample,
      catalogId: 'puja-temple-compact',
      widthMm: 650,
      depthMm: 450,
      heightMm: 950,
      materialId: 'default',
    });
    const compactBox = new THREE.Box3().setFromObject(compactGroup);
    const compactSize = new THREE.Vector3();
    compactBox.getSize(compactSize);
    expect(compactSize.x).toBeCloseTo(0.65, 1);
    expect(compactSize.z).toBeCloseTo(0.45, 1);
    expect(compactSize.y).toBeCloseTo(0.95, 1);
  });

  it('allows editing Breadth, Length, and Height in Zustand store with undo/redo and auto-furnishes Puja rooms', () => {
    const cfg = getDefaultConfigForUnit('m');
    cfg.breadthMm = 6000;
    cfg.lengthMm = 6000;
    const walls = addWallWithMerge(generateBoundaryWalls(cfg), {
      id: 'w-split',
      start: { x: 3000, y: 0 },
      end: { x: 3000, y: 6000 },
      thicknessMm: 150,
      heightMm: 3000,
      role: 'interior',
      alignment: 'center',
    });
    const rooms = detectRooms(walls, []);
    rooms[0].name = 'Puja Room';
    rooms[0].type = 'custom';
    rooms[1].name = 'Living Room';
    rooms[1].type = 'living';

    const proj: FloorPlanProject = {
      id: 'puja-store-test',
      name: 'Puja Test Home',
      config: cfg,
      walls,
      openings: [],
      rooms,
      furniture: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const store = useStudioStore.getState();
    store.loadProject(proj);

    // Auto-furnish Puja Room automatically places a puja-temple
    const count = store.autoFurnishRoom(rooms[0].id);
    expect(count).toBe(1);
    const placed = useStudioStore.getState().project!.furniture[0];
    expect(placed.catalogId).toBe('puja-temple');

    // Edit Breadth, Length, and Height
    store.updateFurniture(placed.id, { widthMm: 1400 });
    store.updateFurniture(placed.id, { depthMm: 800 });
    store.updateFurniture(placed.id, { heightMm: 2600 });

    const edited = useStudioStore.getState().project!.furniture[0];
    expect(edited.widthMm).toBe(1400);
    expect(edited.depthMm).toBe(800);
    expect(edited.heightMm).toBe(2600);
    expect(
      useStudioStore.getState().project!.floors![0].furniture[0].heightMm
    ).toBe(2600);

    // Undo restores height back to catalog default
    store.undo();
    expect(useStudioStore.getState().project!.furniture[0].heightMm).toBe(2134);

    // Swap rooms carries the Puja Temple cleanly into the other room
    const swapped = swapRoomsInFloor({
      rooms: useStudioStore.getState().project!.rooms,
      walls: useStudioStore.getState().project!.walls,
      openings: [],
      furniture: useStudioStore.getState().project!.furniture,
      sourceRoomId: rooms[0].id,
      targetRoomId: rooms[1].id,
    });
    expect(swapped.swapped).toBe(true);
    expect(swapped.furniture[0].x).toBeGreaterThan(3000);
  });

  it('places a Puja Mandir automatically when AI generates a floor plan with a Puja Room', () => {
    const gen = generateFloorPlanFromPrompt(
      '40x60 ft East-facing plot, 3BHK with study and puja room'
    );
    expect(gen.parsed.pujaRoom).toBe(true);
    expect(
      gen.furniture.some((f) => f.catalogId.startsWith('puja-temple'))
    ).toBe(true);
  });
});
