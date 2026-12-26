import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildFurnitureMesh3D } from '../../canvas/furniture3d.ts';
import {
  DEFAULT_WALK_FOV_DEG,
  ORBIT_CAMERA_FOV_DEG,
  computeDefaultWalkPose,
  computeEffectiveWalkFovDeg,
  computeHorizontalFovDeg,
} from '../cameraMath.ts';
import { FURNITURE_CATALOG } from '../furnitureCatalog.ts';
import { generateBoundaryWalls } from '../plotGenerator.ts';
import { analyzeSpaceErgonomics } from '../spaceCritic.ts';
import { getDefaultConfigForUnit } from '../units.ts';
import type { FloorPlanProject, FurnitureItem } from '../../types/floorplan.ts';

describe('Natural-Vision 3D Walk FOV & Smart Spawn', () => {
  it('widens Walk FOV significantly over Orbit FOV and adapts cleanly for narrow Split views', () => {
    expect(DEFAULT_WALK_FOV_DEG).toBeGreaterThanOrEqual(75);
    expect(DEFAULT_WALK_FOV_DEG).toBeGreaterThan(ORBIT_CAMERA_FOV_DEG + 25);

    const wideScreenFov = computeEffectiveWalkFovDeg(DEFAULT_WALK_FOV_DEG, 1.6);
    expect(wideScreenFov).toBe(DEFAULT_WALK_FOV_DEG);
    expect(computeHorizontalFovDeg(wideScreenFov, 1.6)).toBeGreaterThan(95);

    // Narrow split pane (aspect 0.65) boosts vertical FOV so horizontal sightline stays wide
    const splitFov = computeEffectiveWalkFovDeg(DEFAULT_WALK_FOV_DEG, 0.65);
    expect(splitFov).toBeGreaterThan(DEFAULT_WALK_FOV_DEG);
    expect(splitFov).toBeLessThanOrEqual(106);
    expect(computeHorizontalFovDeg(splitFov, 0.65)).toBeGreaterThan(75);
  });

  it('spawns Walk mode in the largest living/common room facing toward the open center', () => {
    const pose = computeDefaultWalkPose(
      [
        { type: 'bathroom', areaSqMm: 4_000_000, center: { x: 1000, y: 1000 } },
        { type: 'living', areaSqMm: 18_000_000, center: { x: 2000, y: 9000 } },
        { type: 'bedroom', areaSqMm: 12_000_000, center: { x: 5000, y: 3000 } },
      ],
      3.5,
      6.0
    );

    expect(pose.x).toBeCloseTo(2.0, 2);
    expect(pose.y).toBe(1.65);
    expect(pose.z).toBeCloseTo(9.0, 2);

    // Forward vector (-sin(yaw), 0, -cos(yaw)) points toward (3.5, 6.0)
    const fwdX = -Math.sin(pose.yaw);
    const fwdZ = -Math.cos(pose.yaw);
    expect(fwdX).toBeGreaterThan(0.3);
    expect(fwdZ).toBeLessThan(-0.7);
  });
});

describe('Human Scale People Catalog, 3D Meshes & Space Critic', () => {
  it('provides human-scale presets under the people category with accurate 3D height & footprint', () => {
    const peopleEntries = FURNITURE_CATALOG.filter(
      (f) => f.category === 'people'
    );
    expect(peopleEntries.length).toBeGreaterThanOrEqual(4);

    const poses: Array<{
      id: string;
      w: number;
      d: number;
      h: number;
    }> = [
      { id: 'person-standing', w: 520, d: 340, h: 1750 },
      { id: 'person-walking', w: 540, d: 640, h: 1700 },
      { id: 'person-seated', w: 520, d: 620, h: 1280 },
      { id: 'person-couple', w: 1060, d: 400, h: 1700 },
    ];

    for (const p of poses) {
      const item: FurnitureItem = {
        id: `test-${p.id}`,
        catalogId: p.id,
        name: p.id,
        category: 'people',
        x: 2000,
        y: 2000,
        widthMm: p.w,
        depthMm: p.d,
        heightMm: p.h,
        rotationDeg: 0,
      };
      const mesh = buildFurnitureMesh3D(item);
      expect(mesh.children.length).toBeGreaterThanOrEqual(2);

      const box = new THREE.Box3().setFromObject(mesh);
      const size = new THREE.Vector3();
      box.getSize(size);

      expect(size.y).toBeCloseTo(p.h * 0.001, 1);
      expect(size.x).toBeLessThanOrEqual(p.w * 0.001 + 0.06);
      expect(size.z).toBeLessThanOrEqual(p.d * 0.001 + 0.06);
    }
  });

  it('does not trigger false window-blocking or door-collision errors for placed people', () => {
    const cfg = getDefaultConfigForUnit('m');
    cfg.breadthMm = 5000;
    cfg.lengthMm = 5000;
    const walls = generateBoundaryWalls(cfg);

    const proj: FloorPlanProject = {
      id: 'people-critic-test',
      name: 'People Critic Test',
      config: cfg,
      walls,
      openings: [
        {
          id: 'win-1',
          wallId: walls[0].id,
          type: 'window-standard',
          offsetRatio: 0.5,
          widthMm: 1200,
          heightMm: 1200,
          sillHeightMm: 900,
          swingDirection: 'right',
          hingeSide: 'start',
        },
        {
          id: 'door-1',
          wallId: walls[2].id,
          type: 'door-single',
          offsetRatio: 0.5,
          widthMm: 900,
          heightMm: 2100,
          sillHeightMm: 0,
          swingDirection: 'right',
          hingeSide: 'start',
        },
      ],
      rooms: [],
      furniture: [
        {
          id: 'person-at-window',
          catalogId: 'person-standing',
          name: 'Person (Standing)',
          category: 'people',
          x: 2500,
          y: 300,
          widthMm: 520,
          depthMm: 340,
          heightMm: 1750,
          rotationDeg: 0,
        },
        {
          id: 'person-near-door',
          catalogId: 'person-walking',
          name: 'Person (Walking)',
          category: 'people',
          x: 2500,
          y: 4700,
          widthMm: 540,
          depthMm: 640,
          heightMm: 1700,
          rotationDeg: 0,
        },
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const report = analyzeSpaceErgonomics(proj);
    expect(
      report.issues.some(
        (i) =>
          i.target?.id === 'person-at-window' ||
          i.target?.id === 'person-near-door'
      )
    ).toBe(false);
  });
});
