import { pointInPolygon } from './geometry.ts';
import {
  buildRoomVastuReport,
  getFurnitureSemanticDirection,
  type CardinalDir,
} from './vastuRules.ts';
import type {
  FloorPlanProject,
  FurnitureItem,
  RoomZone,
} from '../types/floorplan.ts';

export interface VastuFixChange {
  itemId: string;
  itemName: string;
  roomName: string;
  fromDesc: string;
  toDesc: string;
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
        { catalogId: item.catalogId, rotationDeg: deg },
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

/**
 * Safely duplicates `project` and applies deterministic Vastu orientation fixes
 * inside a target room (or across all rooms if `targetRoomId` is omitted).
 *
 * The original `project` is NEVER mutated.
 */
export function applyDeterministicVastuFixesOnCopy(
  project: FloorPlanProject,
  targetRoomId?: string
): VastuAutoFixResult {
  const targetRooms = targetRoomId
    ? project.rooms.filter((r) => r.id === targetRoomId)
    : project.rooms;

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
          { catalogId: item.catalogId, rotationDeg: nextRot },
          fixedProject
        );
        changes.push({
          itemId: item.id,
          itemName: item.name,
          roomName,
          fromDesc: `Headboard facing ${sem.dir}`,
          toDesc: `Headboard facing ${nextSem.dir}`,
        });
        item.rotationDeg = nextRot;
      }
      continue;
    }

    if (sem.kind === 'toilet') {
      if (sem.dir === 'North' || sem.dir === 'South') continue;
      const nextRot = findRotationForDirs(item, fixedProject, ['North', 'South']);
      if (nextRot !== null && nextRot !== item.rotationDeg) {
        const nextSem = getFurnitureSemanticDirection(
          { catalogId: item.catalogId, rotationDeg: nextRot },
          fixedProject
        );
        changes.push({
          itemId: item.id,
          itemName: item.name,
          roomName,
          fromDesc: `Seated facing ${sem.dir}`,
          toDesc: `Seated facing ${nextSem.dir}`,
        });
        item.rotationDeg = nextRot;
      }
      continue;
    }

    if (sem.kind === 'puja') {
      if (sem.dir === 'East' || sem.dir === 'North') continue;
      const nextRot = findRotationForDirs(item, fixedProject, ['East', 'North']);
      if (nextRot !== null && nextRot !== item.rotationDeg) {
        const nextSem = getFurnitureSemanticDirection(
          { catalogId: item.catalogId, rotationDeg: nextRot },
          fixedProject
        );
        changes.push({
          itemId: item.id,
          itemName: item.name,
          roomName,
          fromDesc: `Worshipper facing ${sem.dir}`,
          toDesc: `Worshipper facing ${nextSem.dir}`,
        });
        item.rotationDeg = nextRot;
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
        });
        item.rotationDeg = nextRot;
      }
      continue;
    }

    if (sem.kind === 'wardrobe') {
      if (sem.dir === 'South' || sem.dir === 'West') continue;
      const nextRot = findRotationForDirs(item, fixedProject, ['West', 'South']);
      if (nextRot !== null && nextRot !== item.rotationDeg) {
        const nextSem = getFurnitureSemanticDirection(
          { catalogId: item.catalogId, rotationDeg: nextRot },
          fixedProject
        );
        changes.push({
          itemId: item.id,
          itemName: item.name,
          roomName,
          fromDesc: `Back facing ${sem.dir}`,
          toDesc: `Back facing ${nextSem.dir} (opens N/E)`,
        });
        item.rotationDeg = nextRot;
      }
    }
  }

  // Keep active floor snapshot in sync so loadProject() opens the corrected furniture
  if (Array.isArray(fixedProject.floors) && fixedProject.floors.length > 0) {
    const activeIdx = Math.max(
      0,
      Math.min(fixedProject.activeFloorIndex ?? 0, fixedProject.floors.length - 1)
    );
    fixedProject.floors = fixedProject.floors.map((fl, idx) =>
      idx === activeIdx
        ? {
            ...fl,
            furniture: JSON.parse(JSON.stringify(fixedProject.furniture)),
          }
        : fl
    );
  }

  const afterScore = avgScore(fixedProject);
  return { fixedProject, changes, beforeScore, afterScore };
}
