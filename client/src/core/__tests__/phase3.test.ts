import { describe, expect, it } from 'vitest';
import {
  briefFromPrompt,
  buildDetailedAiPrompt,
  compileAiLayoutSpec,
  generateFloorPlanFromPrompt,
  parseFloorPlanPrompt,
} from '../aiFloorPlanGenerator.ts';
import {
  extractOrthogonalWallsFromMask,
  normalizeVisionTracedWalls,
} from '../blueprintTrace.ts';
import {
  buildBoqCsv,
  computeBoqCostBreakdown,
  computeProjectBoq,
  DEFAULT_BOQ_RATES_USD,
} from '../estimator.ts';
import { buildObj3DMeshString } from '../exporter.ts';
import { generateBoundaryWalls } from '../plotGenerator.ts';
import { detectRooms } from '../roomDetector.ts';
import { analyzeSpaceErgonomics } from '../spaceCritic.ts';
import { getDefaultConfigForUnit, toMm } from '../units.ts';
import { addWallWithMerge } from '../wallOps.ts';
import type { FloorPlanProject } from '../../types/floorplan.ts';

describe('Phase 3: Rooms, BOQ Costs, AI Studio & Trace', () => {
  it('assigns unique auto-incremented names when splitting Room 1 into 3 rooms', () => {
    const cfg = getDefaultConfigForUnit('cm');
    cfg.breadthMm = 7000;
    cfg.lengthMm = 17000;
    const bw = generateBoundaryWalls(cfg);
    const initialRooms = detectRooms(bw, []);
    expect(initialRooms).toHaveLength(1);
    expect(initialRooms[0].name).toBe('Room 1');

    let walls = addWallWithMerge(bw, {
      id: 'split-a',
      start: { x: 0, y: 5500 },
      end: { x: 7000, y: 5500 },
      thicknessMm: cfg.innerWallWidthMm,
      heightMm: cfg.defaultWallHeightMm,
      role: 'interior',
      alignment: 'center',
    });
    walls = addWallWithMerge(walls, {
      id: 'split-b',
      start: { x: 0, y: 11000 },
      end: { x: 7000, y: 11000 },
      thicknessMm: cfg.innerWallWidthMm,
      heightMm: cfg.defaultWallHeightMm,
      role: 'interior',
      alignment: 'center',
    });

    const splitRooms = detectRooms(walls, initialRooms);
    expect(splitRooms).toHaveLength(3);
    const names = splitRooms.map((r) => r.name);
    expect(new Set(names).size).toBe(3);
    expect(names).toContain('Room 1');
    expect(names).toContain('Room 2');
    expect(names).toContain('Room 3');
  });

  it('computes BOQ cost breakdown including MEP counts, conduit runs, and INR/USD rates', () => {
    const gen = generateFloorPlanFromPrompt(
      '30x50 ft West-facing plot, 2BHK with open kitchen and car parking'
    );
    const cfg = { ...getDefaultConfigForUnit('ft'), ...gen.config };
    const rooms = detectRooms(gen.walls, []);

    const proj: FloorPlanProject = {
      id: 'boq-mep-test',
      name: 'Cost Test Home',
      config: cfg,
      walls: gen.walls,
      openings: gen.openings,
      rooms,
      furniture: gen.furniture,
      pillars: [
        {
          id: 'pil-1',
          x: 300,
          y: 300,
          widthMm: 300,
          depthMm: 300,
          heightMm: 3000,
          shape: 'square',
        },
      ],
      mepItems: [
        { id: 'm1', type: 'switchboard', system: 'electrical', x: 1000, y: 1000 },
        { id: 'm2', type: 'ceiling-light', system: 'electrical', x: 2500, y: 2500 },
        { id: 'm3', type: 'ac-unit', system: 'electrical', x: 2000, y: 1500 },
        { id: 'm4', type: 'water-point', system: 'plumbing', x: 3500, y: 2500 },
        { id: 'm5', type: 'drain-shaft', system: 'plumbing', x: 3600, y: 2600 },
      ],
      mepRuns: [
        {
          id: 'mr1',
          type: 'electrical-conduit',
          start: { x: 1000, y: 1000 },
          end: { x: 2500, y: 1000 },
        },
        {
          id: 'mr2',
          type: 'water-supply',
          start: { x: 3500, y: 2500 },
          end: { x: 3500, y: 5500 },
        },
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const boq = computeProjectBoq(proj);
    expect(boq.mep.switchboards).toBe(1);
    expect(boq.mep.ceilingLights).toBe(1);
    expect(boq.mep.acUnits).toBe(1);
    expect(boq.mep.waterPoints).toBe(1);
    expect(boq.mep.drainShafts).toBe(1);
    expect(boq.mep.electricalConduitMm).toBeCloseTo(1500, 1);
    expect(boq.mep.waterSupplyPipeMm).toBeCloseTo(3000, 1);

    const inrCosts = computeBoqCostBreakdown(proj);
    expect(inrCosts.currency).toBe('INR');
    expect(inrCosts.totalCost).toBeGreaterThan(100_000);
    expect(inrCosts.lines.some((l) => l.id === 'mep-ac' && l.amount > 0)).toBe(true);

    proj.config.boqRates = { ...DEFAULT_BOQ_RATES_USD };
    const usdCosts = computeBoqCostBreakdown(proj);
    expect(usdCosts.currency).toBe('USD');
    expect(usdCosts.totalCost).toBeGreaterThan(5000);

    const csv = buildBoqCsv(proj);
    expect(csv).toContain('TOTAL ESTIMATED COST');
    expect(csv).toContain('USD');
  });

  it('parses natural-language prompt and generates open-kitchen 2BHK with car parking', () => {
    const prompt =
      '30x50 ft West-facing plot, 2BHK with open kitchen and car parking';
    const parsed = parseFloorPlanPrompt(prompt);
    expect(parsed.unit).toBe('ft');
    expect(parsed.facing).toBe('west');
    expect(parsed.bhk).toBe(2);
    expect(parsed.openKitchen).toBe(true);
    expect(parsed.carParking).toBe(true);
    expect(parsed.breadthMm).toBeCloseTo(toMm(30, 'ft'), 1);
    expect(parsed.lengthMm).toBeCloseTo(toMm(50, 'ft'), 1);

    const gen = generateFloorPlanFromPrompt(prompt);
    expect(gen.walls.some((w) => w.role === 'divider')).toBe(true);
    expect(gen.openings.some((o) => o.type === 'door-main')).toBe(true);
    expect(gen.furniture.some((f) => f.catalogId.startsWith('bed-'))).toBe(true);
    const rooms = detectRooms(gen.walls, []);
    expect(rooms.length).toBeGreaterThanOrEqual(4);
  });

  it('flags door-into-bed collisions, tall furniture blocking windows, and corridors < 90 cm', () => {
    const cfg = getDefaultConfigForUnit('m');
    cfg.breadthMm = 8000;
    cfg.lengthMm = 8000;
    let walls = generateBoundaryWalls(cfg);
    // Add two parallel walls forming a 650mm (< 90cm) corridor
    walls = addWallWithMerge(walls, {
      id: 'cor-1',
      start: { x: 2000, y: 0 },
      end: { x: 2000, y: 4000 },
      thicknessMm: 100,
      heightMm: 3000,
      role: 'interior',
      alignment: 'center',
    });
    walls = addWallWithMerge(walls, {
      id: 'cor-2',
      start: { x: 2750, y: 0 }, // 750 c-to-c - 100 = 650mm clear (< 90cm)
      end: { x: 2750, y: 4000 },
      thicknessMm: 100,
      heightMm: 3000,
      role: 'interior',
      alignment: 'center',
    });

    const corWall = walls.find((w) => w.id === 'cor-1')!;
    const topRightBoundary = walls.find(
      (w) =>
        Math.abs(w.start.y) < 10 &&
        Math.abs(w.end.y) < 10 &&
        Math.max(w.start.x, w.end.x) > 5000
    )!;
    const winX = (topRightBoundary.start.x + topRightBoundary.end.x) / 2;

    const proj: FloorPlanProject = {
      id: 'critic-test',
      name: 'Ergonomics Audit Test',
      config: cfg,
      walls,
      openings: [
        {
          id: 'door-hit',
          wallId: corWall.id,
          type: 'door-single',
          offsetRatio: 0.5,
          widthMm: 900,
          heightMm: 2100,
          sillHeightMm: 0,
          swingDirection: 'right',
          hingeSide: 'start',
        },
        {
          id: 'win-blocked',
          wallId: topRightBoundary.id,
          type: 'window-standard',
          offsetRatio: 0.5,
          widthMm: 1200,
          heightMm: 1200,
          sillHeightMm: 900,
          swingDirection: 'left',
          hingeSide: 'start',
        },
      ],
      rooms: detectRooms(walls, []),
      furniture: [
        {
          id: 'bed-overlap',
          catalogId: 'bed-king',
          name: 'King Bed',
          category: 'bedroom',
          x: 1700, // right on door swing side
          y: 2000,
          widthMm: 1800,
          depthMm: 2000,
          heightMm: 550,
          rotationDeg: 0,
        },
        {
          id: 'tall-wardrobe',
          catalogId: 'wardrobe',
          name: 'Wardrobe',
          category: 'bedroom',
          x: winX,
          y: 450,
          widthMm: 1800,
          depthMm: 610,
          heightMm: 2134,
          rotationDeg: 0,
        },
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const report = analyzeSpaceErgonomics(proj);
    expect(report.criticalCount).toBeGreaterThanOrEqual(1);
    expect(
      report.issues.some((i) => i.category === 'Door Clearance' && i.severity === 'critical')
    ).toBe(true);
    expect(
      report.issues.some(
        (i) => i.category === 'Circulation' && i.title.includes('Narrow passage')
      )
    ).toBe(true);
    expect(
      report.issues.some((i) => i.category === 'Daylight & Natural Light')
    ).toBe(true);
  });

  it('extracts calibrated orthogonal walls from blueprint binary pixel mask', () => {
    const w = 100;
    const h = 100;
    const mask = new Uint8Array(w * h);
    // Horizontal bar at y=49..51, x=10..89
    for (let y = 49; y <= 51; y++) {
      for (let x = 10; x <= 89; x++) mask[y * w + x] = 1;
    }
    // Vertical bar at x=29..31, y=15..85
    for (let y = 15; y <= 85; y++) {
      for (let x = 29; x <= 31; x++) mask[y * w + x] = 1;
    }

    const traced = extractOrthogonalWallsFromMask(mask, w, h, {
      xMm: 0,
      yMm: 0,
      widthMm: 10000,
      heightMm: 10000,
    });

    expect(traced.length).toBeGreaterThanOrEqual(2);
    const hasHoriz = traced.some(
      (t) =>
        Math.abs(t.start.y - t.end.y) < 50 &&
        Math.abs(t.end.x - t.start.x) > 7000
    );
    const hasVert = traced.some(
      (t) =>
        Math.abs(t.start.x - t.end.x) < 50 &&
        Math.abs(t.end.y - t.start.y) > 6000
    );
    expect(hasHoriz).toBe(true);
    expect(hasVert).toBe(true);
  });

  it('builds valid Wavefront OBJ 3D geometry for walls, floor slabs, and fixtures', () => {
    const gen = generateFloorPlanFromPrompt(
      '30x50 ft West-facing plot, 2BHK with open kitchen and car parking'
    );
    const cfg = { ...getDefaultConfigForUnit('ft'), ...gen.config };
    const obj = buildObj3DMeshString({
      id: 'obj-test',
      name: 'OBJ Sample',
      config: cfg,
      walls: gen.walls,
      openings: gen.openings,
      rooms: detectRooms(gen.walls, []),
      furniture: gen.furniture,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    expect(obj).toContain('v ');
    expect(obj).toContain('f ');
    expect(obj).toContain('g floor_0');
  });

  it('compiles structured LLM splits and vision walls safely into watertight CAD geometry', () => {
    const compiled = compileAiLayoutSpec(
      {
        name: 'Gemini Custom Villa',
        unit: 'ft',
        breadthVal: 32,
        lengthVal: 48,
        facing: 'south',
        splits: [
          { axis: 'h', posRatio: 0.65, startRatio: 0, endRatio: 1, role: 'interior' },
          { axis: 'v', posRatio: 0.45, startRatio: 0.65, endRatio: 1, role: 'divider' },
          { axis: 'v', posRatio: 0.5, startRatio: 0, endRatio: 0.65, role: 'interior' },
        ],
        rooms: [
          { name: 'Master Suite', type: 'bedroom', xRatio: 0.25, yRatio: 0.3 },
          { name: 'Open Kitchen', type: 'kitchen', xRatio: 0.2, yRatio: 0.82 },
        ],
        furniture: [
          { catalogId: 'bed-king', xRatio: 0.25, yRatio: 0.3, rotationDeg: 0 },
          { catalogId: 'sofa-3seat', xRatio: 0.72, yRatio: 0.82, rotationDeg: 180 },
        ],
      },
      '32x48 ft South facing 2BHK open kitchen'
    );

    expect(compiled.walls.some((w) => w.role === 'divider')).toBe(true);
    expect(compiled.roomsTagged.some((r) => r.name === 'Master Suite')).toBe(true);
    expect(compiled.roomsTagged.some((r) => r.name === 'Open Kitchen')).toBe(true);
    expect(compiled.furniture).toHaveLength(2);

    const visWalls = normalizeVisionTracedWalls(
      [
        { x1: 0.1, y1: 0.5, x2: 0.9, y2: 0.51, role: 'interior' },
        { x1: 0.5, y1: 0.1, x2: 0.5, y2: 0.9, role: 'interior' },
      ],
      { xMm: 0, yMm: 0, widthMm: 10000, heightMm: 10000 }
    );
    expect(visWalls).toHaveLength(2);
    // Horizontal near-axis should snap identically
    expect(visWalls[0].start.y).toBe(visWalls[0].end.y);
  });

  it('converts prompts <-> structured AI brief with roomHints cleanly', () => {
    const brief = briefFromPrompt(
      '40x60 ft East-facing plot, 3BHK with study and puja room'
    );
    expect(brief.breadthVal).toBe(40);
    expect(brief.lengthVal).toBe(60);
    expect(brief.facing).toBe('east');
    expect(brief.bedrooms).toBe(3);
    expect(brief.studyRoom).toBe(true);
    expect(brief.pujaRoom).toBe(true);

    const enriched = buildDetailedAiPrompt({
      ...brief,
      bathrooms: 3,
      carParking: true,
      notes: 'Large front drawing room',
    });
    expect(enriched).toContain('40x60 ft east-facing');
    expect(enriched).toContain('3 bedrooms');
    expect(enriched).toContain('3 bathrooms');
    expect(enriched).toContain('Large front drawing room');

    const gen = generateFloorPlanFromPrompt(enriched);
    expect(gen.roomHints?.some((r) => r.name.includes('Drawing'))).toBe(true);
    expect(gen.roomHints?.some((r) => r.name.includes('Master'))).toBe(true);
  });

  it('keeps bathrooms compact (<= 6.5 sq m), leaves open central hall, and supports length auto-extension', () => {
    const gen = generateFloorPlanFromPrompt(
      '7x17 m East-facing plot. Rooms required: 2 bedrooms (2BHK), 1 drawing/living room, 2 bathrooms. Includes: 1 open kitchen, front car parking, dedicated dining area, keep an open spacious central family/dining hall.'
    );
    const rooms = detectRooms(gen.walls, []);
    for (const r of rooms) {
      let best = null as (typeof gen.roomHints extends Array<infer U> | undefined ? U : never) | null;
      let bestD = Infinity;
      for (const h of gen.roomHints ?? []) {
        const d = Math.hypot(r.center.x - h.x, r.center.y - h.y);
        if (d < bestD) {
          bestD = d;
          best = h;
        }
      }
      if (best && bestD < 8000) {
        r.name = best.name;
        r.type = best.type;
      }
    }

    const baths = rooms.filter((r) => r.type === 'bathroom');
    const beds = rooms.filter((r) => r.type === 'bedroom');
    const commonSpaces = rooms.filter(
      (r) => r.type === 'dining' || r.type === 'living' || r.type === 'hallway'
    );
    expect(baths.length).toBeGreaterThanOrEqual(2);
    expect(beds.length).toBeGreaterThanOrEqual(2);

    const maxBathSqM = Math.max(...baths.map((b) => b.areaSqMm / 1_000_000));
    const minBedSqM = Math.min(...beds.map((b) => b.areaSqMm / 1_000_000));
    const maxCommonSqM = Math.max(
      ...commonSpaces.map((c) => c.areaSqMm / 1_000_000)
    );
    expect(maxBathSqM).toBeGreaterThan(2.5);
    expect(maxBathSqM).toBeLessThan(6.5);
    expect(minBedSqM).toBeGreaterThan(maxBathSqM);
    expect(maxCommonSqM).toBeGreaterThanOrEqual(14);

    // Tight 7x10m 2BHK with auto-extend adjusts plot length gracefully
    const tight = generateFloorPlanFromPrompt(
      '7x10 m East-facing plot, 2BHK with 2 bathrooms, car parking, you may extend plot length if tight'
    );
    expect(tight.parsed.autoExtendLength).toBe(true);
    expect(tight.config.lengthMm!).toBeGreaterThan(toMm(10, 'm'));

    // Quality gate in compileAiLayoutSpec rejects LLM 16.6 sq m bathroom grid & uses compact layout
    const guarded = compileAiLayoutSpec(
      {
        name: 'Bad LLM Checkerboard',
        unit: 'm',
        breadthVal: 7,
        lengthVal: 17,
        facing: 'east',
        splits: [
          { axis: 'v', posRatio: 0.5, startRatio: 0, endRatio: 1, role: 'interior' },
          { axis: 'h', posRatio: 0.24, startRatio: 0, endRatio: 1, role: 'interior' },
          { axis: 'h', posRatio: 0.53, startRatio: 0, endRatio: 1, role: 'interior' },
          { axis: 'h', posRatio: 0.72, startRatio: 0, endRatio: 1, role: 'interior' },
        ],
        rooms: [
          { name: 'Master Bedroom', type: 'bedroom', xRatio: 0.25, yRatio: 0.12 },
          { name: 'Bedroom 2', type: 'bedroom', xRatio: 0.75, yRatio: 0.12 },
          { name: 'Bathroom 1', type: 'bathroom', xRatio: 0.25, yRatio: 0.38 },
          { name: 'Bathroom 2', type: 'bathroom', xRatio: 0.75, yRatio: 0.38 },
          { name: 'Kitchen', type: 'kitchen', xRatio: 0.25, yRatio: 0.62 },
          { name: 'Dining', type: 'dining', xRatio: 0.75, yRatio: 0.62 },
          { name: 'Living Room', type: 'living', xRatio: 0.25, yRatio: 0.86 },
          { name: 'Parking', type: 'garage', xRatio: 0.75, yRatio: 0.86 },
        ],
        furniture: [],
      },
      '7x17 m East-facing plot, 2BHK with 2 bathrooms, open kitchen, car parking'
    );
    expect(guarded.roomHints?.some((r) => r.name.includes('Central'))).toBe(true);
    const guardedRooms = detectRooms(guarded.walls, []);
    expect(guarded.roomHints).toBeDefined();
    expect(guardedRooms.length).toBeGreaterThanOrEqual(5);

    // Space critic catches an oversized 16.6 sq m bathroom explicitly
    const badCfg = getDefaultConfigForUnit('m');
    badCfg.breadthMm = 7000;
    badCfg.lengthMm = 17000;
    let badWalls = generateBoundaryWalls(badCfg, 'bw');
    badWalls = addWallWithMerge(badWalls, {
      id: 'bad-h1',
      start: { x: 0, y: 4000 },
      end: { x: 7000, y: 4000 },
      thicknessMm: 115,
      heightMm: 3000,
      role: 'interior',
      alignment: 'center',
    });
    badWalls = addWallWithMerge(badWalls, {
      id: 'bad-h2',
      start: { x: 0, y: 9000 },
      end: { x: 7000, y: 9000 },
      thicknessMm: 115,
      heightMm: 3000,
      role: 'interior',
      alignment: 'center',
    });
    badWalls = addWallWithMerge(badWalls, {
      id: 'bad-v',
      start: { x: 3500, y: 0 },
      end: { x: 3500, y: 17000 },
      thicknessMm: 115,
      heightMm: 3000,
      role: 'interior',
      alignment: 'center',
    });
    const rawRooms = detectRooms(badWalls, []);
    for (const r of rawRooms) {
      if (r.center.y < 4000) {
        r.name = 'Bedroom';
        r.type = 'bedroom';
      } else if (r.center.y < 9000) {
        r.name = 'Oversized Bath';
        r.type = 'bathroom';
      }
    }
    const badProj: FloorPlanProject = {
      id: 'bad-bath',
      name: 'Oversized Bath Test',
      config: badCfg,
      walls: badWalls,
      openings: [],
      rooms: rawRooms,
      furniture: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const badAudit = analyzeSpaceErgonomics(badProj);
    expect(badAudit.issues.some((i) => i.id.startsWith('bigbath-'))).toBe(true);
  });
});
