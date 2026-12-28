import { pointInPolygon } from './geometry.ts';
import {
  getEffectiveFootprint,
  getRoomInnerBounds,
  swapRoomsInFloor,
} from './roomSwap.ts';
import {
  buildRoomVastuReport,
  getCompassZoneForPoint,
  getFurnitureSemanticDirection,
  type CardinalDir,
} from './vastuRules.ts';
import type {
  FloorPlanProject,
  FurnitureItem,
  RoomType,
  RoomZone,
} from '../types/floorplan.ts';

export interface VastuFixChange {
  itemId: string;
  itemName: string;
  roomName: string;
  fromDesc: string;
  toDesc: string;
  kind?: 'furniture' | 'room-swap';
  roomIds?: string[];
}

export interface VastuAutoFixResult {
  fixedProject: FloorPlanProject;
  changes: VastuFixChange[];
  beforeScore: number;
  afterScore: number;
}

function findRotationForDirs(
  item: FurnitureItem,
  project: Pick<FloorPlanProject, 'config'>,
  preferredDirs: CardinalDir[]
): number | null {
  const candidates = [0, 90, 180, 270];
  for (const target of preferredDirs) {
    for (const deg of candidates) {
      const sem = getFurnitureSemanticDirection(
        { ...item, rotationDeg: deg },
        project
      );
      if (sem.dir === target) {
        return deg;
      }
    }
  }
  return null;
}

function cloneProject(project: FloorPlanProject): FloorPlanProject {
  return JSON.parse(JSON.stringify(project)) as FloorPlanProject;
}

function findHostingRoom(
  item: FurnitureItem,
  rooms: RoomZone[]
): RoomZone | null {
  return (
    rooms.find((r) => pointInPolygon({ x: item.x, y: item.y }, r.polygon)) ??
    null
  );
}

function clampItemInsideRoomAfterRotate(
  item: FurnitureItem,
  room: RoomZone | null,
  walls: FloorPlanProject['walls']
): void {
  if (!room || walls.length === 0) return;
  const box = getRoomInnerBounds(room, walls);
  const { effW, effD } = getEffectiveFootprint(
    item.widthMm,
    item.depthMm,
    item.rotationDeg
  );
  if (effW <= box.width - 20) {
    item.x = Math.round(
      Math.max(box.minX + effW / 2, Math.min(box.maxX - effW / 2, item.x))
    );
  }
  if (effD <= box.height - 20) {
    item.y = Math.round(
      Math.max(box.minY + effD / 2, Math.min(box.maxY - effD / 2, item.y))
    );
  }
}

function applyFurnitureFixesInPlace(
  fixedProject: FloorPlanProject,
  targetRoomId?: string
): VastuFixChange[] {
  const targetRooms = targetRoomId
    ? fixedProject.rooms.filter((r) => r.id === targetRoomId)
    : fixedProject.rooms;
  const changes: VastuFixChange[] = [];

  for (const item of fixedProject.furniture) {
    if (item.catalogId.startsWith('person-')) continue;
    const room = findHostingRoom(item, fixedProject.rooms);
    if (targetRoomId && (!room || room.id !== targetRoomId)) continue;
    if (!room && targetRooms.length > 0) continue;

    const sem = getFurnitureSemanticDirection(item, fixedProject);
    const roomName = room?.name ?? 'Floor Plan';

    if (sem.kind === 'bed') {
      if (sem.dir === 'South' || sem.dir === 'West') continue;
      const nextRot = findRotationForDirs(item, fixedProject, ['South', 'West']);
      if (nextRot !== null && nextRot !== item.rotationDeg) {
        const nextSem = getFurnitureSemanticDirection(
          { ...item, rotationDeg: nextRot },
          fixedProject
        );
        changes.push({
          itemId: item.id,
          itemName: item.name,
          roomName,
          fromDesc: `Headboard facing ${sem.dir}`,
          toDesc: `Headboard facing ${nextSem.dir}`,
          kind: 'furniture',
        });
        item.rotationDeg = nextRot;
        clampItemInsideRoomAfterRotate(item, room, fixedProject.walls);
      }
      continue;
    }

    if (sem.kind === 'toilet') {
      if (sem.dir === 'North' || sem.dir === 'South') continue;
      const nextRot = findRotationForDirs(item, fixedProject, ['North', 'South']);
      if (nextRot !== null && nextRot !== item.rotationDeg) {
        const nextSem = getFurnitureSemanticDirection(
          { ...item, rotationDeg: nextRot },
          fixedProject
        );
        changes.push({
          itemId: item.id,
          itemName: item.name,
          roomName,
          fromDesc: `Seated facing ${sem.dir}`,
          toDesc: `Seated facing ${nextSem.dir}`,
          kind: 'furniture',
        });
        item.rotationDeg = nextRot;
        clampItemInsideRoomAfterRotate(item, room, fixedProject.walls);
      }
      continue;
    }

    if (sem.kind === 'puja') {
      if (sem.dir === 'East' || sem.dir === 'North') continue;
      const nextRot = findRotationForDirs(item, fixedProject, ['East', 'North']);
      if (nextRot !== null && nextRot !== item.rotationDeg) {
        const nextSem = getFurnitureSemanticDirection(
          { ...item, rotationDeg: nextRot },
          fixedProject
        );
        changes.push({
          itemId: item.id,
          itemName: item.name,
          roomName,
          fromDesc: `Worshipper facing ${sem.dir}`,
          toDesc: `Worshipper facing ${nextSem.dir}`,
          kind: 'furniture',
        });
        item.rotationDeg = nextRot;
        clampItemInsideRoomAfterRotate(item, room, fixedProject.walls);
      }
      continue;
    }

    if (sem.kind === 'stove') {
      if (sem.dir === 'East') continue;
      const nextRot = findRotationForDirs(item, fixedProject, ['East']);
      if (nextRot !== null && nextRot !== item.rotationDeg) {
        changes.push({
          itemId: item.id,
          itemName: item.name,
          roomName,
          fromDesc: `Cooking facing ${sem.dir}`,
          toDesc: 'Cooking facing East',
          kind: 'furniture',
        });
        item.rotationDeg = nextRot;
        clampItemInsideRoomAfterRotate(item, room, fixedProject.walls);
      }
      continue;
    }

    if (sem.kind === 'wardrobe') {
      if (sem.dir === 'South' || sem.dir === 'West') continue;
      const nextRot = findRotationForDirs(item, fixedProject, ['West', 'South']);
      if (nextRot !== null && nextRot !== item.rotationDeg) {
        const nextSem = getFurnitureSemanticDirection(
          { ...item, rotationDeg: nextRot },
          fixedProject
        );
        changes.push({
          itemId: item.id,
          itemName: item.name,
          roomName,
          fromDesc: `Back facing ${sem.dir}`,
          toDesc: `Back facing ${nextSem.dir} (opens N/E)`,
          kind: 'furniture',
        });
        item.rotationDeg = nextRot;
        clampItemInsideRoomAfterRotate(item, room, fixedProject.walls);
      }
      continue;
    }

    if (
      sem.kind === 'stairs' &&
      (item.catalogId === 'stairs-l' || item.catalogId === 'stairs-u') &&
      item.stairTurn === 'left'
    ) {
      changes.push({
        itemId: item.id,
        itemName: item.name,
        roomName,
        fromDesc: 'Counter-clockwise turn',
        toDesc: 'Clockwise turn (Vastu)',
        kind: 'furniture',
      });
      item.stairTurn = 'right';
    }
  }

  return changes;
}

const NON_SWAPPABLE_ROOM_TYPES = new Set<RoomType>([
  'hallway',
  'balcony',
  'garage',
]);

function minViableAreaForRole(type: RoomType): number {
  switch (type) {
    case 'bathroom':
      return 1_600_000;
    case 'kitchen':
    case 'study':
    case 'custom':
      return 3_600_000;
    case 'dining':
    case 'bedroom':
      return 6_200_000;
    case 'living':
      return 7_200_000;
    default:
      return 2_000_000;
  }
}

function canRoomsSwapForVastu(a: RoomZone, b: RoomZone): boolean {
  if (NON_SWAPPABLE_ROOM_TYPES.has(a.type) || NON_SWAPPABLE_ROOM_TYPES.has(b.type)) {
    return false;
  }
  if (a.type === b.type) {
    // Allow Puja custom room vs non-Puja custom room, otherwise identical types don't need swapping
    const aPuja = /\b(?:puja|pooja|mandir|temple|prayer)\b/i.test(a.name);
    const bPuja = /\b(?:puja|pooja|mandir|temple|prayer)\b/i.test(b.name);
    if (aPuja === bPuja) return false;
  }
  if (a.areaSqMm < 1_500_000 || b.areaSqMm < 1_500_000) return false;

  // Never force a large living/bedroom into a cramped bathroom slot or vice versa
  if (b.areaSqMm < minViableAreaForRole(a.type)) return false;
  if (a.areaSqMm < minViableAreaForRole(b.type)) return false;

  const minA = Math.min(a.areaSqMm, b.areaSqMm);
  const maxA = Math.max(a.areaSqMm, b.areaSqMm);
  if (maxA / Math.max(1, minA) > 2.2) return false;

  if (
    (a.type === 'bathroom' && (b.type === 'living' || b.type === 'bedroom') && maxA > 7_500_000) ||
    (b.type === 'bathroom' && (a.type === 'living' || a.type === 'bedroom') && maxA > 7_500_000)
  ) {
    return false;
  }

  return true;
}

function totalHouseScore(p: FloorPlanProject): number {
  return p.rooms.reduce((sum, r) => sum + buildRoomVastuReport(r, p).score, 0);
}

/**
 * Safely duplicates `project` and applies deterministic Vastu fixes:
 * - When `targetRoomId` is omitted (Whole House), evaluates safe room-zone swaps
 *   between size-compatible rooms to align rooms with Vastu zones & front/rear flow.
 * - Rotates Vastu-sensitive furniture (bed, WC, mandir, hob/kitchen, wardrobe, stairs).
 *
 * The original `project` is NEVER mutated.
 */
export function applyDeterministicVastuFixesOnCopy(
  project: FloorPlanProject,
  targetRoomId?: string
): VastuAutoFixResult {
  const avgScore = (p: FloorPlanProject) => {
    const rooms = targetRoomId
      ? p.rooms.filter((r) => r.id === targetRoomId)
      : p.rooms;
    if (rooms.length === 0) return 0;
    const sum = rooms.reduce(
      (acc, r) => acc + buildRoomVastuReport(r, p).score,
      0
    );
    return Math.round(sum / rooms.length);
  };

  const beforeScore = avgScore(project);
  const fixedProject = cloneProject(project);
  fixedProject.name = `${project.name} (Vastu Copy)`;

  const swapChanges: VastuFixChange[] = [];

  // 1. Whole-House Safe Room-Zone Swaps (only when operating on whole house & rooms exist)
  if (!targetRoomId && fixedProject.rooms.length >= 2) {
    const maxSwaps = 3;
    for (let pass = 0; pass < maxSwaps; pass++) {
      const baseWithFurn = cloneProject(fixedProject);
      applyFurnitureFixesInPlace(baseWithFurn);
      const baseTotal = totalHouseScore(baseWithFurn);

      let bestGain = 14; // require meaningful >= 15pt house improvement
      let bestPair: [number, number] | null = null;

      for (let i = 0; i < fixedProject.rooms.length; i++) {
        for (let j = i + 1; j < fixedProject.rooms.length; j++) {
          const rA = fixedProject.rooms[i];
          const rB = fixedProject.rooms[j];
          if (!canRoomsSwapForVastu(rA, rB)) continue;

          const swapped = swapRoomsInFloor({
            rooms: fixedProject.rooms,
            walls: fixedProject.walls,
            openings: fixedProject.openings,
            furniture: fixedProject.furniture,
            mepItems: fixedProject.mepItems,
            mepRuns: fixedProject.mepRuns,
            sourceRoomId: rA.id,
            targetRoomId: rB.id,
          });
          if (!swapped.swapped) continue;

          const candidate: FloorPlanProject = {
            ...cloneProject(fixedProject),
            rooms: swapped.rooms,
            furniture: swapped.furniture,
            mepItems: swapped.mepItems,
            mepRuns: swapped.mepRuns,
          };
          applyFurnitureFixesInPlace(candidate);
          const gain = totalHouseScore(candidate) - baseTotal;
          if (gain > bestGain) {
            bestGain = gain;
            bestPair = [i, j];
          }
        }
      }

      if (!bestPair) break;

      const rA = fixedProject.rooms[bestPair[0]];
      const rB = fixedProject.rooms[bestPair[1]];
      const zA = getCompassZoneForPoint(rA.center, fixedProject);
      const zB = getCompassZoneForPoint(rB.center, fixedProject);
      const nameA = rA.name;
      const nameB = rB.name;

      const swapped = swapRoomsInFloor({
        rooms: fixedProject.rooms,
        walls: fixedProject.walls,
        openings: fixedProject.openings,
        furniture: fixedProject.furniture,
        mepItems: fixedProject.mepItems,
        mepRuns: fixedProject.mepRuns,
        sourceRoomId: rA.id,
        targetRoomId: rB.id,
      });
      if (!swapped.swapped) break;

      fixedProject.rooms = swapped.rooms;
      fixedProject.furniture = swapped.furniture;
      fixedProject.mepItems = swapped.mepItems;
      fixedProject.mepRuns = swapped.mepRuns;

      swapChanges.push({
        itemId: `swap-${rA.id}-${rB.id}`,
        itemName: `${nameA} ↔ ${nameB}`,
        roomName: 'Room Zones',
        fromDesc: `${nameA} (${zA}) & ${nameB} (${zB})`,
        toDesc: `${nameA} → ${zB}, ${nameB} → ${zA}`,
        kind: 'room-swap',
        roomIds: [rA.id, rB.id],
      });
    }
  }

  // 2. Furniture Orientation & Alignment Fixes
  const furnitureChanges = applyFurnitureFixesInPlace(fixedProject, targetRoomId);
  const changes = [...swapChanges, ...furnitureChanges];

  // Keep active floor snapshot in sync so loadProject() opens the corrected floor plan
  if (Array.isArray(fixedProject.floors) && fixedProject.floors.length > 0) {
    const activeIdx = Math.max(
      0,
      Math.min(fixedProject.activeFloorIndex ?? 0, fixedProject.floors.length - 1)
    );
    fixedProject.floors = fixedProject.floors.map((fl, idx) =>
      idx === activeIdx
        ? {
            ...fl,
            rooms: JSON.parse(JSON.stringify(fixedProject.rooms)),
            furniture: JSON.parse(JSON.stringify(fixedProject.furniture)),
            mepItems: fixedProject.mepItems
              ? JSON.parse(JSON.stringify(fixedProject.mepItems))
              : fl.mepItems,
            mepRuns: fixedProject.mepRuns
              ? JSON.parse(JSON.stringify(fixedProject.mepRuns))
              : fl.mepRuns,
          }
        : fl
    );
  }

  const afterScore = avgScore(fixedProject);
  return { fixedProject, changes, beforeScore, afterScore };
}
