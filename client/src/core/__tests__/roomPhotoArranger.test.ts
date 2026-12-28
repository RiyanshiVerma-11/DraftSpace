import { describe, expect, it } from 'vitest';
import {
  oppositeDirection,
  remapArrangedFurnitureToRoom,
  solveRoomArrangement,
  type RoomArrangementInput,
} from '../roomPhotoArranger.ts';
import { generateBoundaryWalls } from '../plotGenerator.ts';
import { detectRooms } from '../roomDetector.ts';
import { evaluateFurnitureVastu } from '../vastuRules.ts';
import { addWallWithMerge } from '../wallOps.ts';

function ft(v: number): number {
  return Math.round(v * 304.8);
}

describe('roomPhotoArranger', () => {
  it('maps aheadWallCompass and roomGateFacing to exact 4-wall compass edges', () => {
    const res = solveRoomArrangement({
      roomType: 'bedroom',
      breadthMm: ft(12),
      lengthMm: ft(14),
      plotFacing: 'east',
      aheadWallCompass: 'north',
      alignVastu: true,
      suggestNewItems: false,
      confirmedItems: [],
      detectedOpenings: [],
      optionalNewItems: [],
    });

    expect(res.roomCompassEdges).toEqual({
      top: 'north',
      right: 'east',
      bottom: 'south',
      left: 'west',
    });

    const westGate = solveRoomArrangement({
      roomType: 'bedroom',
      breadthMm: ft(12),
      lengthMm: ft(14),
      plotFacing: 'west',
      roomGateFacing: 'west',
      alignVastu: true,
      suggestNewItems: false,
      confirmedItems: [],
      detectedOpenings: [],
      optionalNewItems: [],
    });

    expect(westGate.roomCompassEdges).toEqual({
      top: 'east',
      right: 'south',
      bottom: 'west',
      left: 'north',
    });
    expect(oppositeDirection('north')).toBe('south');
    expect(oppositeDirection('east')).toBe('west');
  });

  it('strictly arranges ONLY existing furniture when suggestNewItems is false', () => {
    const input: RoomArrangementInput = {
      roomType: 'bedroom',
      breadthMm: ft(12),
      lengthMm: ft(14),
      plotFacing: 'east',
      aheadWallCompass: 'north',
      behindCameraDoor: true,
      alignVastu: true,
      suggestNewItems: false,
      confirmedItems: [
        {
          id: 'item-1',
          label: 'Queen Bed',
          catalogId: 'bed-queen',
          photoWall: 'ahead',
          currentOrientationNote: 'Headboard on North wall',
          approxSizeNote: 'queen',
          included: true,
        },
        {
          id: 'item-2',
          label: 'Wardrobe',
          catalogId: 'wardrobe',
          photoWall: 'right',
          currentOrientationNote: 'On East wall',
          approxSizeNote: 'standard',
          included: true,
        },
      ],
      detectedOpenings: [
        { kind: 'window', photoWall: 'right', note: 'East window' },
      ],
      // Even if optionalNewItems was passed, suggestNewItems=false must ignore them
      optionalNewItems: [
        {
          label: 'Compact Puja Mandir',
          catalogId: 'puja-temple-compact',
          reason: 'NE sacred corner',
          targetWallNote: 'NE wall',
        },
      ],
    };

    const res = solveRoomArrangement(input);

    expect(res.addedItems).toHaveLength(0);
    expect(res.arrangedProject.furniture).toHaveLength(2);
    expect(
      res.arrangedProject.furniture.some((f) =>
        f.catalogId.startsWith('puja-temple')
      )
    ).toBe(false);

    // Bed should move off the North wall onto South or West wall for Vastu
    const bed = res.arrangedProject.furniture.find(
      (f) => f.catalogId === 'bed-queen'
    )!;
    const bedCheck = evaluateFurnitureVastu(
      bed,
      res.arrangedProject,
      res.arrangedProject.rooms[0]
    );
    expect(bedCheck?.status).toBe('ideal');
    expect(res.afterVastuScore).toBeGreaterThanOrEqual(res.beforeVastuScore);
  });

  it('includes suggested Vastu items cleanly when suggestNewItems is opted in', () => {
    const res = solveRoomArrangement({
      roomType: 'living',
      breadthMm: ft(14),
      lengthMm: ft(16),
      plotFacing: 'east',
      aheadWallCompass: 'north',
      behindCameraDoor: true,
      alignVastu: true,
      suggestNewItems: true,
      confirmedItems: [
        {
          id: 'sofa-1',
          label: '3-Seat Sofa',
          catalogId: 'sofa-3seat',
          photoWall: 'ahead',
          currentOrientationNote: 'On North wall',
          approxSizeNote: '3 seat',
          included: true,
        },
      ],
      detectedOpenings: [],
      optionalNewItems: [
        {
          label: 'Compact Puja Mandir',
          catalogId: 'puja-temple-compact',
          reason: 'Ideal in North-East',
          targetWallNote: 'North-East corner',
        },
      ],
    });

    expect(res.addedItems.length).toBe(1);
    expect(res.arrangedProject.furniture.length).toBe(2);
    expect(
      res.arrangedProject.furniture.some(
        (f) => f.catalogId === 'puja-temple-compact'
      )
    ).toBe(true);
  });

  it('places living room TV opposite the sofa and keeps coffee table unobstructed', () => {
    const res = solveRoomArrangement({
      roomType: 'living',
      breadthMm: ft(14),
      lengthMm: ft(16),
      plotFacing: 'north',
      aheadWallCompass: 'south',
      behindCameraDoor: true,
      alignVastu: true,
      suggestNewItems: false,
      confirmedItems: [
        {
          id: 'sofa-1',
          label: '3-Seat Sofa',
          catalogId: 'sofa-3seat',
          photoWall: 'left',
          currentOrientationNote: 'On East wall',
          approxSizeNote: '3-seat',
          included: true,
        },
        {
          id: 'tv-1',
          label: 'TV Console',
          catalogId: 'tv-console',
          photoWall: 'ahead',
          currentOrientationNote: 'On South wall',
          approxSizeNote: 'standard',
          included: true,
        },
        {
          id: 'ct-1',
          label: 'Coffee Table',
          catalogId: 'coffee-table',
          photoWall: 'center',
          currentOrientationNote: 'Center',
          approxSizeNote: 'standard',
          included: true,
        },
      ],
      detectedOpenings: [
        { kind: 'window', photoWall: 'left', note: 'East window' },
      ],
      optionalNewItems: [],
    });

    expect(res.arrangedProject.furniture).toHaveLength(3);
    expect(res.afterErgoScore).toBeGreaterThanOrEqual(80);
    const sofa = res.arrangedProject.furniture.find(
      (f) => f.catalogId === 'sofa-3seat'
    )!;
    const tv = res.arrangedProject.furniture.find(
      (f) => f.catalogId === 'tv-console'
    )!;
    // Opposite walls should differ in rotation by 180 degrees
    expect(Math.abs(sofa.rotationDeg - tv.rotationDeg)).toBe(180);
  });

  it('avoids blocking windows with wardrobe and faces study desk North or East', () => {
    const res = solveRoomArrangement({
      roomType: 'study',
      breadthMm: ft(11),
      lengthMm: ft(12),
      plotFacing: 'east',
      aheadWallCompass: 'east',
      houseZone: 'North-East',
      behindCameraDoor: true,
      alignVastu: true,
      suggestNewItems: false,
      confirmedItems: [
        {
          id: 'desk-1',
          label: 'Study Desk',
          catalogId: 'study-desk',
          photoWall: 'left',
          currentOrientationNote: 'Facing North',
          approxSizeNote: 'standard',
          included: true,
        },
        {
          id: 'ward-1',
          label: 'Wardrobe',
          catalogId: 'wardrobe',
          photoWall: 'ahead',
          currentOrientationNote: 'Blocking East window',
          approxSizeNote: 'standard',
          included: true,
        },
      ],
      detectedOpenings: [
        { kind: 'window', photoWall: 'ahead', note: 'Large East window' },
      ],
      optionalNewItems: [],
    });

    const deskMove = res.moves.find((m) => m.itemId === 'desk-1')!;
    expect(['North', 'East']).toContain(deskMove.toCompassDir);
    const wardMove = res.moves.find((m) => m.itemId === 'ward-1')!;
    expect(wardMove.toCompassDir).not.toBe('East');
    expect(res.houseZoneAdvice).toContain('Vastu-favorable');
  });

  it('remaps arranged single-room furniture cleanly inside a larger floor plan sub-room', () => {
    const res = solveRoomArrangement({
      roomType: 'bedroom',
      breadthMm: ft(12),
      lengthMm: ft(14),
      plotFacing: 'east',
      aheadWallCompass: 'north',
      behindCameraDoor: true,
      alignVastu: true,
      suggestNewItems: false,
      confirmedItems: [
        {
          id: 'b-1',
          label: 'Queen Bed',
          catalogId: 'bed-queen',
          photoWall: 'ahead',
          currentOrientationNote: 'North wall',
          approxSizeNote: 'queen',
          included: true,
        },
      ],
      detectedOpenings: [],
      optionalNewItems: [],
    });

    const houseConfig = {
      ...res.arrangedProject.config,
      breadthMm: ft(30),
      lengthMm: ft(40),
    };
    let walls = generateBoundaryWalls(houseConfig);
    walls = addWallWithMerge(walls, {
      id: 'iw-horiz',
      start: { x: 0, y: ft(14) },
      end: { x: ft(30), y: ft(14) },
      thicknessMm: 114.3,
      heightMm: 3048,
      role: 'interior',
      alignment: 'center',
    });
    walls = addWallWithMerge(walls, {
      id: 'iw-split',
      start: { x: ft(15), y: 0 },
      end: { x: ft(15), y: ft(14) },
      thicknessMm: 114.3,
      heightMm: 3048,
      role: 'interior',
      alignment: 'center',
    });
    const rooms = detectRooms(walls, []);
    const rightRoom = rooms.find((r) => r.center.x > ft(15))!;
    expect(rightRoom).toBeDefined();

    const remapped = remapArrangedFurnitureToRoom(
      res.arrangedProject,
      rightRoom,
      walls
    );
    expect(remapped).toHaveLength(1);
    expect(remapped[0].x).toBeGreaterThan(ft(15));
    expect(remapped[0].x).toBeLessThan(ft(30));
    expect(remapped[0].y).toBeGreaterThan(0);
    expect(remapped[0].y).toBeLessThan(ft(14));
  });
});
