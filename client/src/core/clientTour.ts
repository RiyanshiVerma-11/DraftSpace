import { formatInrLakhs, getBuiltUpAreaSqFt } from './budgetOptimizer.ts';
import { buildRoomVastuReport } from './vastuRules.ts';
import type { FloorPlanProject } from '../types/floorplan.ts';

export interface ClientTourStop {
  roomId: string;
  roomName: string;
  roomType: string;
  areaSqM: number;
  widthM: number;
  lengthM: number;
  compassZone: string;
  vastuScore: number;
  estCostLabel: string;
  centerMm: { x: number; y: number };
  narration: string;
}

const TOUR_ORDER: Record<string, number> = {
  living: 1,
  dining: 2,
  kitchen: 3,
  study: 4,
  bedroom: 5,
  bathroom: 6,
  balcony: 7,
  hallway: 8,
  garage: 9,
  custom: 10,
};

/**
 * Generates an ordered, pitch-ready Client Tour script covering every detected room
 * with real dimensions, Vastu zone & score, and estimated pro-rata build cost.
 */
export function buildClientTourStops(
  project: Pick<
    FloorPlanProject,
    'config' | 'walls' | 'openings' | 'rooms' | 'furniture'
  >
): ClientTourStop[] {
  const totalSqFt = getBuiltUpAreaSqFt(project);
  const totalEstInr = totalSqFt * 1650; // Standard Indian home baseline
  const totalAreaMm2 = Math.max(
    1,
    project.rooms.reduce((a, r) => a + r.areaSqMm, 0)
  );

  const sorted = [...project.rooms].sort(
    (a, b) => (TOUR_ORDER[a.type] ?? 99) - (TOUR_ORDER[b.type] ?? 99)
  );

  return sorted.map((room, idx) => {
    const vastu = buildRoomVastuReport(room, project);
    const areaSqM = room.areaSqMm / 1_000_000;
    const widthM = room.widthMm / 1000;
    const lengthM = room.heightMm / 1000;
    const shareInr = (room.areaSqMm / totalAreaMm2) * totalEstInr;
    const estCostLabel = formatInrLakhs(shareInr);

    const intro = idx === 0 ? 'Welcome to your home tour. First, ' : 'Next, ';
    const narration = `${intro}${room.name} — ${widthM.toFixed(1)} by ${lengthM.toFixed(1)} meters (${areaSqM.toFixed(1)} square meters). Located in the ${vastu.compassZone} zone with a Vastu score of ${vastu.score} out of 100. Estimated finish allocation is ${estCostLabel}.`;

    return {
      roomId: room.id,
      roomName: room.name,
      roomType: room.type,
      areaSqM,
      widthM,
      lengthM,
      compassZone: vastu.compassZone,
      vastuScore: vastu.score,
      estCostLabel,
      centerMm: { x: room.center.x, y: room.center.y },
      narration,
    };
  });
}
