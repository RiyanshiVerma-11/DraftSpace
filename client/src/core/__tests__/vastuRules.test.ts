import { describe, expect, it } from 'vitest';
import {
  buildRoomVastuReport,
  evaluateFurnitureVastu,
  getCompassZoneForPoint,
  getLivePlacementVastuHint,
} from '../vastuRules';
import type { FloorPlanProject, RoomZone } from '../../types/floorplan';

function makeProject(facing: 'north' | 'south' | 'east' | 'west' = 'west'): FloorPlanProject {
  return {
    id: 'test-vastu',
    name: 'Test Vastu Home',
    config: {
      unit: 'ft',
      breadthMm: 10000,
      lengthMm: 10000,
      facing,
      orientationMode: 'north-up',
      showSunlight: true,
      plotShape: 'rectangle',
      lShapeCutout: { widthMm: 3000, depthMm: 3000, corner: 'tr' },
      boundaryWallWidthMm: 228,
      innerWallWidthMm: 114,
      defaultWallHeightMm: 3048,
    },
    walls: [
      { id: 'w-top', start: { x: 0, y: 0 }, end: { x: 5000, y: 0 }, thicknessMm: 114, heightMm: 3048, role: 'boundary', alignment: 'center' },
      { id: 'w-bottom', start: { x: 0, y: 5000 }, end: { x: 5000, y: 5000 }, thicknessMm: 114, heightMm: 3048, role: 'interior', alignment: 'center' },
    ],
    openings: [
      { id: 'd1', wallId: 'w-bottom', type: 'door-single', widthMm: 900, heightMm: 2100, sillHeightMm: 0, offsetRatio: 0.5, swingDirection: 'left', hingeSide: 'start' },
    ],
    rooms: [],
    furniture: [],
    createdAt: '',
    updatedAt: '',
  };
}

describe('vastuRules', () => {
  it('detects 8 compass zones accurately in north-up mode', () => {
    const p = makeProject('west');
    expect(getCompassZoneForPoint({ x: 8500, y: 1500 }, p)).toBe('North-East');
    expect(getCompassZoneForPoint({ x: 1500, y: 8500 }, p)).toBe('South-West');
    expect(getCompassZoneForPoint({ x: 8500, y: 8500 }, p)).toBe('South-East');
    expect(getCompassZoneForPoint({ x: 1500, y: 1500 }, p)).toBe('North-West');
    expect(getCompassZoneForPoint({ x: 5000, y: 5000 }, p)).toBe('Center');
  });

  it('flags bed headboard facing North as warning and South/West as ideal', () => {
    const p = makeProject('west');
    const headNorth = evaluateFurnitureVastu(
      { catalogId: 'bed-king', name: 'King Bed', x: 2000, y: 8000, rotationDeg: 0 },
      p
    );
    expect(headNorth?.status).toBe('warning');
    expect(headNorth?.currentDir).toContain('North');

    const headSouth = evaluateFurnitureVastu(
      { catalogId: 'bed-king', name: 'King Bed', x: 2000, y: 8000, rotationDeg: 180 },
      p
    );
    expect(headSouth?.status).toBe('ideal');
    expect(headSouth?.currentDir).toContain('South');

    const headWest = evaluateFurnitureVastu(
      { catalogId: 'bed-king', name: 'King Bed', x: 2000, y: 8000, rotationDeg: 270 },
      p
    );
    expect(headWest?.status).toBe('ideal');
    expect(headWest?.currentDir).toContain('West');
  });

  it('checks seated facing direction on a toilet/WC accurately', () => {
    const p = makeProject('east');
    // At rotationDeg=0, cistern is top (North), seated person faces bottom (South) -> Ideal
    const faceSouth = evaluateFurnitureVastu(
      { catalogId: 'toilet', name: 'Toilet', x: 1500, y: 2000, rotationDeg: 0 },
      p
    );
    expect(faceSouth?.status).toBe('ideal');
    expect(faceSouth?.currentDir).toContain('Seated facing: South');

    // At rotationDeg=270, seated person faces East -> Warning
    const faceEast = evaluateFurnitureVastu(
      { catalogId: 'toilet', name: 'Toilet', x: 1500, y: 2000, rotationDeg: 270 },
      p
    );
    expect(faceEast?.status).toBe('warning');
    expect(faceEast?.currentDir).toContain('Seated facing: East');
  });

  it('flags staircase in North-East as warning and South-West as ideal', () => {
    const p = makeProject('west');
    const inNE = evaluateFurnitureVastu(
      { catalogId: 'stairs-straight', name: 'Stairs', x: 8500, y: 1500, rotationDeg: 0 },
      p
    );
    expect(inNE?.status).toBe('warning');

    const inSW = evaluateFurnitureVastu(
      { catalogId: 'stairs-straight', name: 'Stairs', x: 1500, y: 8500, rotationDeg: 0 },
      p
    );
    expect(inSW?.status).toBe('ideal');
  });

  it('builds a complete room Vastu report and live placement hint', () => {
    const p = makeProject('west');
    p.furniture = [
      {
        id: 'b1',
        catalogId: 'bed-queen',
        category: 'bedroom',
        name: 'Queen Bed',
        x: 2000,
        y: 8000,
        widthMm: 1600,
        depthMm: 2000,
        heightMm: 550,
        rotationDeg: 180, // head South
      },
      {
        id: 'm1',
        catalogId: 'puja-temple',
        category: 'puja',
        name: 'Puja Mandir',
        x: 8500,
        y: 1500,
        widthMm: 1200,
        depthMm: 600,
        heightMm: 1850,
        rotationDeg: 90, // worshipper faces East
      },
    ];

    const masterRoom: RoomZone = {
      id: 'r-sw',
      name: 'Master Bedroom',
      type: 'bedroom',
      polygon: [
        { x: 0, y: 5000 },
        { x: 5000, y: 5000 },
        { x: 5000, y: 10000 },
        { x: 0, y: 10000 },
      ],
      innerPolygon: [
        { x: 0, y: 5000 },
        { x: 5000, y: 5000 },
        { x: 5000, y: 10000 },
        { x: 0, y: 10000 },
      ],
      fill: '#F1F5F9',
      center: { x: 2500, y: 7500 },
      areaSqMm: 25_000_000,
      widthMm: 5000,
      heightMm: 5000,
    };

    const report = buildRoomVastuReport(masterRoom, p);
    expect(report.plotFacingLabel).toBe('West-Facing');
    expect(report.compassZone).toBe('South-West');
    expect(report.status).toBe('ideal');
    expect(report.checks.some((c) => c.category === 'bed' && c.status === 'ideal')).toBe(true);

    const hint = getLivePlacementVastuHint(p.furniture[1], p);
    expect(hint?.status).toBe('ideal');
    expect(hint?.labelEn).toContain('East');
  });

  it('flags bedroom at the front entrance and living room at the rear of a west-facing plot', () => {
    const p = makeProject('west'); // west edge (x=0) is front entrance in north-up mode
    const frontBedroom: RoomZone = {
      id: 'r-front-bed',
      name: 'Bedroom 1',
      type: 'bedroom',
      polygon: [
        { x: 0, y: 2000 },
        { x: 3000, y: 2000 },
        { x: 3000, y: 6000 },
        { x: 0, y: 6000 },
      ],
      innerPolygon: [
        { x: 0, y: 2000 },
        { x: 3000, y: 2000 },
        { x: 3000, y: 6000 },
        { x: 0, y: 6000 },
      ],
      fill: '#F1F5F9',
      center: { x: 1500, y: 4000 },
      areaSqMm: 12_000_000,
      widthMm: 3000,
      heightMm: 4000,
    };
    const bedReport = buildRoomVastuReport(frontBedroom, p);
    expect(bedReport.depthZone).toBe('front');
    expect(
      bedReport.checks.some(
        (c) => c.label === 'Privacy Flow (Front vs Rear)' && c.status === 'warning'
      )
    ).toBe(true);

    const rearLiving: RoomZone = {
      id: 'r-rear-living',
      name: 'Drawing Room',
      type: 'living',
      polygon: [
        { x: 7000, y: 2000 },
        { x: 10000, y: 2000 },
        { x: 10000, y: 6000 },
        { x: 7000, y: 6000 },
      ],
      innerPolygon: [
        { x: 7000, y: 2000 },
        { x: 10000, y: 2000 },
        { x: 10000, y: 6000 },
        { x: 7000, y: 6000 },
      ],
      fill: '#F1F5F9',
      center: { x: 8500, y: 4000 },
      areaSqMm: 12_000_000,
      widthMm: 3000,
      heightMm: 4000,
    };
    const livingReport = buildRoomVastuReport(rearLiving, p);
    expect(livingReport.depthZone).toBe('back');
    expect(
      livingReport.checks.some(
        (c) => c.label === 'Entry Flow (Front vs Rear)' && c.status === 'warning'
      )
    ).toBe(true);
  });
});
