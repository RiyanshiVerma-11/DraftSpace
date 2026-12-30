import { describe, expect, it } from 'vitest';
import {
  computeOrbitFocusOnPoint,
  computeOrbitPoseFromSliders,
  computeOrbitSlidersFromPose,
  getOrbit3DBounds,
  mapMiniMapClickToWorldMm,
  normalizeAngleDeg360,
} from '../cameraMath.ts';
import {
  compute3DFloorDragPositionMm,
  resolveEditableHitFromObject,
} from '../placement3d.ts';

describe('3D Orbit Camera Sliders Math', () => {
  it('round-trips azimuth, polar, radius, and pan ratios cleanly', () => {
    const plotW = 9;
    const plotL = 12;
    const initial = {
      azimuthDeg: 135,
      polarDeg: 52,
      radiusM: 15,
      panXRatio: 0.65,
      panZRatio: 0.3,
    };

    const pose = computeOrbitPoseFromSliders(initial, 0.7, plotW, plotL);
    const derived = computeOrbitSlidersFromPose(pose.pos, pose.target, plotW, plotL);

    expect(derived.azimuthDeg).toBe(135);
    expect(derived.polarDeg).toBe(52);
    expect(derived.radiusM).toBeCloseTo(15, 1);
    expect(derived.panXRatio).toBeCloseTo(0.65, 2);
    expect(derived.panZRatio).toBeCloseTo(0.3, 2);
  });

  it('normalizes negative and >360 azimuth angles', () => {
    expect(normalizeAngleDeg360(-45)).toBe(315);
    expect(normalizeAngleDeg360(405)).toBe(45);
    expect(normalizeAngleDeg360(360)).toBe(0);
  });

  it('clamps pan ratios, polar tilt, and zoom radius within plot bounds', () => {
    const plotW = 10;
    const plotL = 10;
    const bounds = getOrbit3DBounds(plotW, plotL);
    const pose = computeOrbitPoseFromSliders(
      {
        azimuthDeg: 0,
        polarDeg: 120,
        radiusM: 0.1,
        panXRatio: 2,
        panZRatio: -1,
      },
      0.7,
      plotW,
      plotL
    );

    expect(pose.target[0]).toBeCloseTo(bounds.maxX, 4);
    expect(pose.target[2]).toBeCloseTo(bounds.minZ, 4);
    const derived = computeOrbitSlidersFromPose(pose.pos, pose.target, plotW, plotL);
    expect(derived.polarDeg).toBe(86);
    expect(derived.radiusM).toBeCloseTo(bounds.minRadius, 2);
  });

  it('maps mini-map click coordinates accurately across non-square viewBox aspect ratios', () => {
    // Tall 7x17m plot inside square 128x128px box -> centered horizontally
    const viewBox = { x: -1200, y: -1200, w: 9400, h: 19400 };
    const center = mapMiniMapClickToWorldMm(64, 64, 128, 128, viewBox);
    expect(center.x).toBeCloseTo(3500, 0);
    expect(center.y).toBeCloseTo(8500, 0);

    const topClick = mapMiniMapClickToWorldMm(64, 10, 128, 128, viewBox);
    expect(topClick.y).toBeLessThan(1000);
  });

  it('focuses Orbit camera over clicked room point while preserving offset & height', () => {
    const res = computeOrbitFocusOnPoint(
      { x: 3500, y: 1500 },
      [10, 9, 14],
      [5, 0.7, 8],
      10,
      14
    );
    expect(res.target).toEqual([3.5, 0.7, 1.5]);
    // Offset (5, 8.3, 6) preserved
    expect(res.pos[0]).toBeCloseTo(8.5, 4);
    expect(res.pos[1]).toBeCloseTo(9, 4);
    expect(res.pos[2]).toBeCloseTo(7.5, 4);
  });
});

describe('3D Direct Editing Helpers', () => {
  it('resolves entity hit from nested child Three.js mesh chain', () => {
    const rootGroup = { userData: { entityKind: 'furniture', entityId: 'furn-123' } };
    const legMesh = { parent: { parent: rootGroup }, userData: {} };
    expect(resolveEditableHitFromObject(legMesh)).toEqual({
      kind: 'furniture',
      id: 'furn-123',
    });
  });

  it('returns null for untagged ground/grid objects', () => {
    const ground = { userData: {}, parent: { userData: {} } };
    expect(resolveEditableHitFromObject(ground)).toBeNull();
  });

  it('clamps and snaps dragged 3D floor coordinates in mm', () => {
    const moved = compute3DFloorDragPositionMm(
      { x: 2000, y: 3000 },
      { x: 1000, y: 1000 },
      { x: 1524, y: 1478 },
      { minX: 0, maxX: 9000, minY: 0, maxY: 12000 },
      50
    );
    expect(moved).toEqual({ x: 2500, y: 3500 });
  });
});
