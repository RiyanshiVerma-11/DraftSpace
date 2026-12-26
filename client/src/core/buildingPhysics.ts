import { dot, lerp, normalize, perpCW, scale, sub } from './geometry.ts';
import { getCompassZoneForPoint } from './vastuRules.ts';
import type {
  FloorPlanProject,
  Opening,
  Point2D,
  RoomZone,
  WallSegment,
} from '../types/floorplan.ts';

export interface AirflowPath {
  from: Point2D;
  to: Point2D;
  roomId: string;
}

export interface RoomPhysicsAudit {
  roomId: string;
  roomName: string;
  compassZone: string;
  ventilationStatus: 'good' | 'moderate' | 'dead-air';
  hasCrossVentilation: boolean;
  openingCount: number;
  thermalLevel: 'cool' | 'comfortable' | 'warm' | 'hot';
  thermalScore: number; // 0 (hottest) -> 100 (coolest/most comfortable)
  tip: string;
}

export interface BuildingPhysicsReport {
  overallComfortScore: number;
  crossVentRoomCount: number;
  deadAirRoomCount: number;
  hotRoomCount: number;
  rooms: RoomPhysicsAudit[];
  airflowPaths: AirflowPath[];
}

function getRoomOpenings(
  room: RoomZone,
  walls: WallSegment[],
  openings: Opening[]
): Array<{ opening: Opening; pos: Point2D; normal: Point2D }> {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of room.polygon) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  const found: Array<{ opening: Opening; pos: Point2D; normal: Point2D }> = [];
  for (const op of openings) {
    if (op.type === 'archway') continue;
    const host = walls.find((w) => w.id === op.wallId);
    if (!host) continue;
    const pos = lerp(host.start, host.end, op.offsetRatio);
    if (
      pos.x >= minX - 300 &&
      pos.x <= maxX + 300 &&
      pos.y >= minY - 300 &&
      pos.y <= maxY + 300
    ) {
      const dir = normalize(sub(host.end, host.start));
      found.push({ opening: op, pos, normal: scale(perpCW(dir), -1) });
    }
  }
  return found;
}

/**
 * Computes Indian-climate cross-ventilation paths, dead-air pockets, and
 * summer thermal comfort scores for every room in the plan.
 */
export function analyzeBuildingPhysics(
  project: Pick<FloorPlanProject, 'config' | 'walls' | 'openings' | 'rooms'>
): BuildingPhysicsReport {
  const airflowPaths: AirflowPath[] = [];

  const rooms: RoomPhysicsAudit[] = project.rooms.map((room) => {
    const ops = getRoomOpenings(room, project.walls, project.openings);
    const compassZone = getCompassZoneForPoint(room.center, project);

    // Detect opposing or perpendicular openings for cross-ventilation
    let hasCrossVentilation = false;
    let bestPair: [Point2D, Point2D] | null = null;
    for (let i = 0; i < ops.length; i++) {
      for (let j = i + 1; j < ops.length; j++) {
        const d = Math.abs(dot(ops[i].normal, ops[j].normal));
        // Distinct wall angles or opposing walls separated across the room
        const distBetween = Math.hypot(
          ops[i].pos.x - ops[j].pos.x,
          ops[i].pos.y - ops[j].pos.y
        );
        if (d < 0.78 || distBetween > Math.min(room.widthMm, room.heightMm) * 0.7) {
          hasCrossVentilation = true;
          bestPair = [ops[i].pos, ops[j].pos];
        }
      }
    }
    if (bestPair) {
      airflowPaths.push({
        from: bestPair[0],
        to: bestPair[1],
        roomId: room.id,
      });
    }

    const ventilationStatus: RoomPhysicsAudit['ventilationStatus'] =
      hasCrossVentilation
        ? 'good'
        : ops.length >= 2
          ? 'moderate'
          : 'dead-air';

    // Indian Summer Thermal Comfort Heuristic by Compass Zone
    let thermalScore = 72;
    if (compassZone === 'North-East' || compassZone === 'North') {
      thermalScore = 90;
    } else if (compassZone === 'East' || compassZone === 'North-West') {
      thermalScore = 80;
    } else if (compassZone === 'Center') {
      thermalScore = 74;
    } else if (compassZone === 'South-East' || compassZone === 'South') {
      thermalScore = 58;
    } else if (compassZone === 'West' || compassZone === 'South-West') {
      thermalScore = 44; // Peak Indian afternoon heat gain
    }

    // Cross-ventilation significantly cools interior temperature
    if (hasCrossVentilation) thermalScore = Math.min(98, thermalScore + 14);
    else if (ventilationStatus === 'dead-air') thermalScore = Math.max(20, thermalScore - 18);

    const thermalLevel: RoomPhysicsAudit['thermalLevel'] =
      thermalScore >= 82
        ? 'cool'
        : thermalScore >= 65
          ? 'comfortable'
          : thermalScore >= 48
            ? 'warm'
            : 'hot';

    let tip = 'Balanced airflow and comfortable Indian-summer heat profile.';
    if (thermalLevel === 'hot') {
      tip =
        'High afternoon heat gain (West/SW). Add a 600mm chajja overhang, solar film, or cross-ventilate.';
    } else if (ventilationStatus === 'dead-air') {
      tip =
        'Dead-air pocket (≤1 opening). Add an opposite ventilator or window to trigger cross-ventilation.';
    } else if (hasCrossVentilation && thermalLevel === 'cool') {
      tip = 'Ideal cool microclimate with active cross-ventilation!';
    }

    return {
      roomId: room.id,
      roomName: room.name,
      compassZone,
      ventilationStatus,
      hasCrossVentilation,
      openingCount: ops.length,
      thermalLevel,
      thermalScore,
      tip,
    };
  });

  const overallComfortScore =
    rooms.length > 0
      ? Math.round(rooms.reduce((a, r) => a + r.thermalScore, 0) / rooms.length)
      : 100;

  return {
    overallComfortScore,
    crossVentRoomCount: rooms.filter((r) => r.hasCrossVentilation).length,
    deadAirRoomCount: rooms.filter((r) => r.ventilationStatus === 'dead-air').length,
    hotRoomCount: rooms.filter((r) => r.thermalLevel === 'hot').length,
    rooms,
    airflowPaths,
  };
}
