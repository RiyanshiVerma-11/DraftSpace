import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildFurnitureMesh3D } from '../../canvas/furniture3d.ts';
import { hitTestProject } from '../../canvas/hitTest.ts';
import { useStudioStore } from '../../store/studioStore.ts';
import type { FloorPlanProject, FurnitureItem } from '../../types/floorplan.ts';
import { buildFloorPlanSvg, buildObj3DMeshString } from '../exporter.ts';
import { generateFloorPlanFromPrompt } from '../aiFloorPlanGenerator.ts';
import { generateAutoFurnishForRoom } from '../autoFurnish.ts';
import { FURNITURE_CATALOG } from '../furnitureCatalog.ts';
import {
  buildKitchenCabinetSpec,
  clampCabinetCounterDepth,
  clampCabinetWingLength,
  flipKitchenCabinetH,
  flipKitchenCabinetV,
  hitTestKitchenCabinetItem,
} from '../kitchenCabinets.ts';
import { generateBoundaryWalls } from '../plotGenerator.ts';
import { detectRooms } from '../roomDetector.ts';
import { transformRoomContentsInPlace } from '../roomSwap.ts';
import { analyzeSpaceErgonomics } from '../spaceCritic.ts';
import { getDefaultConfigForUnit } from '../units.ts';
import { evaluateFurnitureVastu } from '../vastuRules.ts';

function makeCabinetProject(items: FurnitureItem[]): FloorPlanProject {
  const cfg = getDefaultConfigForUnit('m');
  cfg.breadthMm = 6000;
  cfg.lengthMm = 6000;
  cfg.facing = 'west';
  cfg.orientationMode = 'north-up';
  const walls = generateBoundaryWalls(cfg);
  const rooms = detectRooms(walls, []);
  rooms[0].name = 'Kitchen';
  rooms[0].type = 'kitchen';
  return {
    id: 'kitchen-test-proj',
    name: 'Kitchen Cabinet Test',
    config: cfg,
    walls,
    openings: [],
    rooms,
    furniture: items,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

describe('Adjustable & Reversible Kitchen Cabinets (L, U, Double Sink, Straight)', () => {
  it('registers L-shaped, U-shaped, Double-Sink, and Straight kitchen cabinets in dining-kitchen catalog', () => {
    const ids = [
      'kitchen-counter',
      'kitchen-cabinet-l',
      'kitchen-cabinet-u',
      'kitchen-double-sink',
      'kitchen-open-slab',
      'kitchen-island',
    ];
    for (const id of ids) {
      const entry = FURNITURE_CATALOG.find((f) => f.catalogId === id);
      expect(entry).toBeDefined();
      expect(entry!.category).toBe('dining-kitchen');
      expect(entry!.widthMm).toBeGreaterThanOrEqual(600);
      expect(entry!.depthMm).toBeGreaterThanOrEqual(400);
      expect(entry!.heightMm).toBeGreaterThanOrEqual(450);
    }
  });

  it('reverses seedha L to ulta L horizontally and vertically at any rotation, including hollow hit-testing', () => {
    const lCab: FurnitureItem = {
      id: 'cab-l-1',
      catalogId: 'kitchen-cabinet-l',
      name: 'L-Shaped Kitchen Cabinet',
      category: 'dining-kitchen',
      x: 3000,
      y: 3000,
      widthMm: 2400,
      depthMm: 1800,
      heightMm: 860,
      rotationDeg: 0,
      cabinetCounterDepthMm: 600,
    };

    // Standard (seedha L └): vertical wing on left (-X), open corner on top-right (+X, -Y)
    const specStd = buildKitchenCabinetSpec(lCab);
    expect(specStd.arms).toHaveLength(2);
    expect(specStd.arms[1].cx).toBeLessThan(0); // left wing
    expect(hitTestKitchenCabinetItem({ x: 3000 - 900, y: 3000 - 400 }, lCab)).toBe(true); // left wing
    expect(hitTestKitchenCabinetItem({ x: 3000 + 400, y: 3000 - 400 }, lCab)).toBe(false); // empty interior
    expect(hitTestKitchenCabinetItem({ x: 3000 + 400, y: 3000 + 600 }, lCab)).toBe(true); // bottom main run

    // Reverse L <-> R (ulta L ┘): vertical wing moves to right (+X)
    const ultaPatch = flipKitchenCabinetH(lCab);
    const lUlta: FurnitureItem = { ...lCab, ...ultaPatch };
    expect(lUlta.cabinetMirror).toBe(true);
    expect(lUlta.rotationDeg).toBe(0);

    const specUlta = buildKitchenCabinetSpec(lUlta);
    expect(specUlta.arms[1].cx).toBeGreaterThan(0); // right wing
    expect(hitTestKitchenCabinetItem({ x: 3000 - 900, y: 3000 - 400 }, lUlta)).toBe(false); // now empty
    expect(hitTestKitchenCabinetItem({ x: 3000 + 900, y: 3000 - 400 }, lUlta)).toBe(true); // right wing

    // Flip Top <-> Bottom (└ -> ┌): main run moves to top, wing stays on left!
    const topLeft: FurnitureItem = { ...lCab, ...flipKitchenCabinetV(lCab) };
    expect(topLeft.rotationDeg).toBe(180);
    expect(topLeft.cabinetMirror).toBe(true);
    expect(hitTestKitchenCabinetItem({ x: 3000 - 900, y: 3000 + 400 }, topLeft)).toBe(true); // bottom-left wing
    expect(hitTestKitchenCabinetItem({ x: 3000 + 400, y: 3000 - 600 }, topLeft)).toBe(true); // top main run
    expect(hitTestKitchenCabinetItem({ x: 3000 + 400, y: 3000 + 400 }, topLeft)).toBe(false); // bottom-right empty

    // Verify 90°-rotated horizontal flip flips on screen X (┌ -> ┐)
    const rot90: FurnitureItem = { ...lCab, rotationDeg: 90 };
    const rot90Flipped = { ...rot90, ...flipKitchenCabinetH(rot90) };
    expect(rot90Flipped.rotationDeg).toBe(270);
    expect(rot90Flipped.cabinetMirror).toBe(true);

    // Hit test via hitTestProject skips hollow cutout and falls through to room
    const proj = makeCabinetProject([lCab]);
    expect(hitTestProject({ x: 3000 - 900, y: 3000 - 400 }, proj, 0.05, null)).toEqual({
      kind: 'furniture',
      furnitureId: 'cab-l-1',
    });
    expect(hitTestProject({ x: 3000 + 400, y: 3000 - 400 }, proj, 0.05, null)?.kind).toBe(
      'room'
    );
  });

  it('supports adjustable symmetric/asymmetric U-shaped cabinets with reversible wings and hollow center', () => {
    const uCab: FurnitureItem = {
      id: 'cab-u-1',
      catalogId: 'kitchen-cabinet-u',
      name: 'U-Shaped Kitchen Cabinet',
      category: 'dining-kitchen',
      x: 3000,
      y: 3000,
      widthMm: 2800,
      depthMm: 2200,
      heightMm: 860,
      rotationDeg: 0,
      cabinetCounterDepthMm: 600,
      cabinetWingLengthMm: 1400,
      cabinetSinkType: 'double',
    };

    const spec = buildKitchenCabinetSpec(uCab);
    expect(spec.arms).toHaveLength(3);
    expect(spec.wing2LengthMm).toBe(1400);
    expect(spec.sink?.type).toBe('double');
    expect(spec.hob).not.toBeNull();

    // Center courtyard inside U is hollow!
    expect(hitTestKitchenCabinetItem({ x: 3000, y: 3000 - 200 }, uCab)).toBe(false);
    // Wing 1 (left) reaches top (-1100), Wing 2 (right) is shorter (stops at +1100 - 1400 = -300)
    expect(hitTestKitchenCabinetItem({ x: 3000 - 1100, y: 3000 - 900 }, uCab)).toBe(true);
    expect(hitTestKitchenCabinetItem({ x: 3000 + 1100, y: 3000 - 900 }, uCab)).toBe(false);

    // Reverse L <-> R swaps long wing and sink wing from Left to Right!
    const uReversed: FurnitureItem = { ...uCab, ...flipKitchenCabinetH(uCab) };
    expect(hitTestKitchenCabinetItem({ x: 3000 - 1100, y: 3000 - 900 }, uReversed)).toBe(false);
    expect(hitTestKitchenCabinetItem({ x: 3000 + 1100, y: 3000 - 900 }, uReversed)).toBe(true);

    // Clamping preserves aisle gap and wing bounds
    expect(clampCabinetCounterDepth({ ...uCab, cabinetCounterDepthMm: 2000 })).toBeLessThanOrEqual(
      (2800 - 300) / 2
    );
    expect(clampCabinetWingLength({ ...uCab, cabinetWingLengthMm: 200 }, 600)).toBe(720);
  });

  it('supports reversible Double-Sink cabinet and store-level undoable adjustments', () => {
    const doubleSink: FurnitureItem = {
      id: 'ds-1',
      catalogId: 'kitchen-double-sink',
      name: 'Double-Sink Cabinet',
      category: 'dining-kitchen',
      x: 3000,
      y: 1200,
      widthMm: 1800,
      depthMm: 600,
      heightMm: 860,
      rotationDeg: 0,
      cabinetSinkSide: 'left',
    };

    const specA = buildKitchenCabinetSpec(doubleSink);
    expect(specA.sink?.type).toBe('double');
    expect(specA.sink?.drainboardSide).toBe(1);
    expect(specA.sink!.cx).toBeLessThan(0);

    const flipped: FurnitureItem = {
      ...doubleSink,
      ...flipKitchenCabinetH(doubleSink),
    };
    const specB = buildKitchenCabinetSpec(flipped);
    expect(specB.sink?.drainboardSide).toBe(-1);
    expect(specB.sink!.cx).toBeGreaterThan(0);

    // Verify store updates + undo/redo
    const proj = makeCabinetProject([doubleSink]);
    const store = useStudioStore.getState();
    store.loadProject(proj);

    store.updateFurniture('ds-1', { widthMm: 2200, cabinetUpperCabinets: true });
    store.updateFurniture('ds-1', flipKitchenCabinetH(useStudioStore.getState().project!.furniture[0]));

    const updated = useStudioStore.getState().project!.furniture[0];
    expect(updated.widthMm).toBe(2200);
    expect(updated.cabinetUpperCabinets).toBe(true);
    expect(updated.cabinetMirror).toBe(true);

    store.undo();
    expect(useStudioStore.getState().project!.furniture[0].cabinetMirror).toBeFalsy();
    store.undo();
    expect(useStudioStore.getState().project!.furniture[0].widthMm).toBe(1800);
  });

  it('builds valid multi-part 3D meshes for L, U, Double-Sink, and Straight cabinets with optional upper cabinets', () => {
    const items: FurnitureItem[] = [
      {
        id: 'm-l',
        catalogId: 'kitchen-cabinet-l',
        name: 'L-Shaped Kitchen Cabinet',
        category: 'dining-kitchen',
        x: 2000,
        y: 2000,
        widthMm: 2400,
        depthMm: 1800,
        heightMm: 860,
        rotationDeg: 0,
        cabinetMirror: true,
        cabinetSinkType: 'double',
        cabinetShowHob: true,
        cabinetUpperCabinets: true,
        materialId: 'oak',
      },
      {
        id: 'm-u',
        catalogId: 'kitchen-cabinet-u',
        name: 'U-Shaped Kitchen Cabinet',
        category: 'dining-kitchen',
        x: 3000,
        y: 3000,
        widthMm: 2800,
        depthMm: 2100,
        heightMm: 900,
        rotationDeg: 0,
        cabinetWingLengthMm: 1500,
        cabinetUpperCabinets: false,
        materialId: 'marble',
      },
      {
        id: 'm-ds',
        catalogId: 'kitchen-double-sink',
        name: 'Double-Sink Cabinet',
        category: 'dining-kitchen',
        x: 1500,
        y: 1000,
        widthMm: 1800,
        depthMm: 610,
        heightMm: 860,
        rotationDeg: 0,
      },
    ];

    for (const item of items) {
      const group = buildFurnitureMesh3D(item);
      expect(group.children.length).toBeGreaterThanOrEqual(8);
      const box = new THREE.Box3().setFromObject(group);
      const size = new THREE.Vector3();
      box.getSize(size);
      expect(size.x).toBeCloseTo(item.widthMm * 0.001, 1);
      expect(size.z).toBeCloseTo(item.depthMm * 0.001, 1);
      expect(box.min.y).toBeCloseTo(0, 2);
      if (!item.cabinetUpperCabinets) {
        expect(size.y).toBeGreaterThanOrEqual(item.heightMm * 0.001);
      } else {
        expect(size.y).toBeGreaterThan(2.0);
      }
    }
  });

  it('integrates with Room Flip, Vastu Hob Check, SpaceCritic, and SVG/OBJ Exporters', () => {
    const lCab: FurnitureItem = {
      id: 'int-l',
      catalogId: 'kitchen-cabinet-l',
      name: 'L-Shaped Kitchen Cabinet',
      category: 'dining-kitchen',
      x: 4500,
      y: 4500,
      widthMm: 2200,
      depthMm: 1800,
      heightMm: 860,
      rotationDeg: 0,
      cabinetShowHob: true,
      cabinetSinkSide: 'left', // sink on main run, hob on left wing (-X -> West)
    };
    const proj = makeCabinetProject([lCab]);

    // Vastu evaluates hob facing direction accurately (hob on left wing faces West; rotating 180° -> faces East!)
    const vastu0 = evaluateFurnitureVastu(lCab, proj, proj.rooms[0]);
    expect(vastu0?.category).toBe('kitchen');
    expect(vastu0?.currentDir).toContain('West');

    const vastu180 = evaluateFurnitureVastu({ ...lCab, rotationDeg: 180 }, proj, proj.rooms[0]);
    expect(vastu180?.currentDir).toContain('East');

    // Room Flip H mirrors cabinetMirror cleanly
    const flippedRoom = transformRoomContentsInPlace({
      room: proj.rooms[0],
      walls: proj.walls,
      openings: proj.openings,
      furniture: proj.furniture,
      mode: 'flipH',
    });
    expect(flippedRoom.changed).toBe(true);
    expect(flippedRoom.furniture[0].cabinetMirror).toBe(true);

    // SpaceCritic runs cleanly without crashing on L-cabinet
    const audit = analyzeSpaceErgonomics(proj);
    expect(audit.score).toBeGreaterThan(0);

    // SVG & OBJ export produce L-polygon and multi-arm 3D boxes
    const svg = buildFloorPlanSvg(proj);
    expect(svg).toContain('<polygon points=');
    const obj = buildObj3DMeshString(proj);
    expect(obj).toContain('v ');
  });

  it('supports adjustable & reversible Open Kitchen Breakfast Slabs and Kitchen Islands with bar stools & 2-tier ledges', () => {
    const slab: FurnitureItem = {
      id: 'open-slab-1',
      catalogId: 'kitchen-open-slab',
      name: 'Open Kitchen Slab',
      category: 'dining-kitchen',
      x: 3000,
      y: 3000,
      widthMm: 1829,
      depthMm: 762,
      heightMm: 900,
      rotationDeg: 0,
    };

    const spec = buildKitchenCabinetSpec(slab);
    expect(spec.isOpenSlab).toBe(true);
    expect(spec.backWallEdges).toHaveLength(0);
    expect(spec.raisedLedge).toBe(true);
    expect(spec.stoolCount).toBe(3);
    expect(spec.stools).toHaveLength(3);
    expect(spec.overhangDepthMm).toBeGreaterThan(150);

    // Stools sit on +Y side (y > 3000 + depth/2); flipping vertically moves stools to -Y side!
    const stoolWorldY = slab.y + spec.stools[0].cy;
    expect(hitTestKitchenCabinetItem({ x: 3000, y: stoolWorldY }, slab)).toBe(true);
    expect(hitTestKitchenCabinetItem({ x: 3000, y: slab.y - slab.depthMm / 2 - 110 }, slab)).toBe(false);

    const flippedV: FurnitureItem = { ...slab, ...flipKitchenCabinetV(slab) };
    expect(flippedV.rotationDeg).toBe(180);
    expect(hitTestKitchenCabinetItem({ x: 3000, y: slab.y - slab.depthMm / 2 - 80 }, flippedV)).toBe(true);

    // Island with sink, hob, waterfall sides & 3D mesh builds cleanly
    const island: FurnitureItem = {
      id: 'island-1',
      catalogId: 'kitchen-island',
      name: 'Kitchen Island Slab',
      category: 'dining-kitchen',
      x: 3000,
      y: 3000,
      widthMm: 2200,
      depthMm: 1067,
      heightMm: 900,
      rotationDeg: 0,
      cabinetStoolCount: 4,
      cabinetSinkType: 'double',
      cabinetShowHob: true,
      cabinetRaisedLedge: false,
      materialId: 'marble',
    };
    const islandSpec = buildKitchenCabinetSpec(island);
    expect(islandSpec.stools).toHaveLength(4);
    expect(islandSpec.sink?.type).toBe('double');
    expect(islandSpec.hob).not.toBeNull();
    // Sink sits cleanly inside solid base cabinet (shifted away from seating overhang)
    expect(islandSpec.sink!.cy).toBeLessThan(0);

    const meshSlab = buildFurnitureMesh3D(slab);
    const meshIsland = buildFurnitureMesh3D(island);
    expect(meshSlab.children.length).toBeGreaterThanOrEqual(15);
    expect(meshIsland.children.length).toBeGreaterThanOrEqual(20);

    const slabBox = new THREE.Box3().setFromObject(meshSlab);
    const slabSize = new THREE.Vector3();
    slabBox.getSize(slabSize);
    expect(slabSize.x).toBeCloseTo(1.829, 1);
    expect(slabSize.y).toBeGreaterThan(1.0); // includes 2-tier raised ledge

    // Auto-furnish and AI prompt generator include Open Kitchen Slab for open kitchens
    const gen = generateFloorPlanFromPrompt(
      '30x50 ft West-facing plot, 2BHK with open kitchen and car parking'
    );
    expect(
      gen.furniture.some((f) => f.catalogId === 'kitchen-open-slab')
    ).toBe(true);

    const proj = makeCabinetProject([]);
    proj.rooms[0].name = 'Open Kitchen';
    const autoItems = generateAutoFurnishForRoom(
      proj.rooms[0],
      proj.walls,
      proj.openings
    );
    expect(autoItems.some((f) => f.catalogId === 'kitchen-open-slab')).toBe(true);
  });
});
