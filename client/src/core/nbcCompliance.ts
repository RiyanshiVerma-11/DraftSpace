import { lerp } from './geometry.ts';
import type {
  FloorPlanProject,
  Opening,
  RoomZone,
  WallSegment,
} from '../types/floorplan.ts';

export type ComplianceStatus = 'pass' | 'warn' | 'fail';

export interface NbcCheckItem {
  id: string;
  clause: string;
  title: string;
  status: ComplianceStatus;
  actual: string;
  required: string;
  suggestion: string;
  roomId?: string;
}

export interface NbcRoomAudit {
  roomId: string;
  roomName: string;
  roomType: string;
  areaSqM: number;
  minDimM: number;
  windowAreaSqM: number;
  ventRatioPct: number;
  status: ComplianceStatus;
  checks: NbcCheckItem[];
}

export interface NbcComplianceReport {
  overallScore: number; // 0..100
  status: ComplianceStatus;
  plotAreaSqM: number;
  groundCoverageSqM: number;
  groundCoveragePct: number;
  farRatio: number;
  maxGroundCoveragePct: number;
  maxFar: number;
  floorCount: number;
  passCount: number;
  warnCount: number;
  failCount: number;
  globalChecks: NbcCheckItem[];
  roomAudits: NbcRoomAudit[];
  nonCompliantRoomIds: string[];
}

function getRoomWindows(
  room: RoomZone,
  walls: WallSegment[],
  openings: Opening[]
): Opening[] {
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
  const found: Opening[] = [];
  for (const op of openings) {
    if (!op.type.startsWith('window') && op.type !== 'door-sliding') continue;
    const host = walls.find((w) => w.id === op.wallId);
    if (!host) continue;
    const pos = lerp(host.start, host.end, op.offsetRatio);
    if (
      pos.x >= minX - 300 &&
      pos.x <= maxX + 300 &&
      pos.y >= minY - 300 &&
      pos.y <= maxY + 300
    ) {
      found.push(op);
    }
  }
  return found;
}

/**
 * Evaluates a FloorPlanProject against core National Building Code (NBC) India 2016
 * Part 3 residential standards (minimum room dimensions, ventilation ratios,
 * ground coverage %, and Floor Area Ratio / FAR).
 */
export function auditNbcIndiaCompliance(
  project: Pick<
    FloorPlanProject,
    'config' | 'walls' | 'openings' | 'rooms' | 'furniture' | 'floors'
  >
): NbcComplianceReport {
  const plotAreaSqM =
    (project.config.breadthMm * project.config.lengthMm) / 1_000_000;
  const groundCoverageSqM = project.rooms.reduce(
    (acc, r) => acc + r.areaSqMm / 1_000_000,
    0
  );
  const groundCoveragePct =
    plotAreaSqM > 0 ? Math.min(100, (groundCoverageSqM / plotAreaSqM) * 100) : 0;

  const floorCount = Math.max(1, project.floors?.length ?? 1);
  const totalBuiltUpSqM =
    project.floors && project.floors.length > 0
      ? project.floors.reduce(
          (acc, fl) =>
            acc +
            fl.rooms.reduce((rs, r) => rs + r.areaSqMm / 1_000_000, 0),
          0
        )
      : groundCoverageSqM;
  const farRatio = plotAreaSqM > 0 ? totalBuiltUpSqM / plotAreaSqM : 0;

  // Typical Indian residential bye-law thresholds by plot size
  const maxGroundCoveragePct = plotAreaSqM <= 200 ? 75 : 65;
  const maxFar = plotAreaSqM <= 200 ? 2.5 : 2.0;

  const globalChecks: NbcCheckItem[] = [
    {
      id: 'nbc-coverage',
      clause: 'NBC Pt.3 §8.2',
      title: 'Ground Coverage',
      status:
        groundCoveragePct <= maxGroundCoveragePct
          ? 'pass'
          : groundCoveragePct <= maxGroundCoveragePct + 10
            ? 'warn'
            : 'fail',
      actual: `${groundCoveragePct.toFixed(1)}% (${groundCoverageSqM.toFixed(1)} m²)`,
      required: `≤ ${maxGroundCoveragePct}%`,
      suggestion:
        groundCoveragePct <= maxGroundCoveragePct
          ? 'Within typical residential ground coverage limit.'
          : 'Leave slightly wider open setbacks around the boundary for light & drainage.',
    },
    {
      id: 'nbc-far',
      clause: 'NBC Pt.3 §8.3',
      title: `Floor Area Ratio (FAR · ${floorCount}F)`,
      status:
        farRatio <= maxFar ? 'pass' : farRatio <= maxFar + 0.3 ? 'warn' : 'fail',
      actual: `${farRatio.toFixed(2)}`,
      required: `≤ ${maxFar.toFixed(1)}`,
      suggestion:
        farRatio <= maxFar
          ? 'Built-up ratio complies with standard residential FAR.'
          : 'Reduce built-up footprint or verify local municipal FAR relaxation.',
    },
  ];

  const roomAudits: NbcRoomAudit[] = project.rooms.map((room) => {
    const areaSqM = room.areaSqMm / 1_000_000;
    const minDimM = Math.min(room.widthMm, room.heightMm) / 1000;
    const wins = getRoomWindows(room, project.walls, project.openings);
    const windowAreaSqM = wins.reduce(
      (acc, w) => acc + (w.widthMm * w.heightMm) / 1_000_000,
      0
    );
    const ventRatioPct = areaSqM > 0 ? (windowAreaSqM / areaSqM) * 100 : 0;
    const checks: NbcCheckItem[] = [];

    if (
      room.type === 'bedroom' ||
      room.type === 'living' ||
      room.type === 'dining' ||
      room.type === 'study'
    ) {
      checks.push({
        id: `area-${room.id}`,
        clause: 'NBC Pt.3 §12.1',
        title: `${room.name} Area`,
        status: areaSqM >= 9.5 ? 'pass' : areaSqM >= 7.5 ? 'warn' : 'fail',
        actual: `${areaSqM.toFixed(1)} m²`,
        required: '≥ 9.5 m²',
        suggestion:
          areaSqM >= 9.5
            ? 'Meets minimum habitable room area.'
            : 'Increase room area to at least 9.5 m² (102 sq ft) for comfortable occupancy.',
        roomId: room.id,
      });
      checks.push({
        id: `width-${room.id}`,
        clause: 'NBC Pt.3 §12.1',
        title: `${room.name} Min Width`,
        status: minDimM >= 2.4 ? 'pass' : minDimM >= 2.1 ? 'warn' : 'fail',
        actual: `${minDimM.toFixed(2)} m`,
        required: '≥ 2.40 m',
        suggestion:
          minDimM >= 2.4
            ? 'Clear minimum width meets NBC guidelines.'
            : 'Widen narrow dimension to at least 2.4 m (8 ft).',
        roomId: room.id,
      });
      checks.push({
        id: `vent-${room.id}`,
        clause: 'NBC Pt.3 §15.1',
        title: `${room.name} Ventilation`,
        status:
          ventRatioPct >= 10
            ? 'pass'
            : ventRatioPct >= 6
              ? 'warn'
              : 'fail',
        actual: `${ventRatioPct.toFixed(1)}% (${wins.length} win)`,
        required: '≥ 10% floor area',
        suggestion:
          ventRatioPct >= 10
            ? 'Adequate daylight & natural ventilation.'
            : 'Add or widen an exterior window to reach 10% of floor area.',
        roomId: room.id,
      });
    } else if (room.type === 'kitchen') {
      checks.push({
        id: `area-${room.id}`,
        clause: 'NBC Pt.3 §12.2',
        title: `${room.name} Area`,
        status: areaSqM >= 5.0 ? 'pass' : areaSqM >= 4.0 ? 'warn' : 'fail',
        actual: `${areaSqM.toFixed(1)} m²`,
        required: '≥ 5.0 m²',
        suggestion:
          areaSqM >= 5.0
            ? 'Meets minimum kitchen area.'
            : 'Expand kitchen to ≥ 5.0 m² (54 sq ft).',
        roomId: room.id,
      });
      checks.push({
        id: `width-${room.id}`,
        clause: 'NBC Pt.3 §12.2',
        title: `${room.name} Min Width`,
        status: minDimM >= 1.8 ? 'pass' : 'fail',
        actual: `${minDimM.toFixed(2)} m`,
        required: '≥ 1.80 m',
        suggestion:
          minDimM >= 1.8
            ? 'Adequate cooking aisle width.'
            : 'Widen kitchen to ≥ 1.8 m (6 ft).',
        roomId: room.id,
      });
    } else if (room.type === 'bathroom') {
      const minArea = 2.8;
      checks.push({
        id: `area-${room.id}`,
        clause: 'NBC Pt.3 §12.3',
        title: `${room.name} Area`,
        status: areaSqM >= minArea ? 'pass' : areaSqM >= 1.8 ? 'warn' : 'fail',
        actual: `${areaSqM.toFixed(1)} m²`,
        required: '≥ 2.8 m² (Bath+WC)',
        suggestion:
          areaSqM >= minArea
            ? 'Meets combined Bath + WC standard.'
            : 'Keep at least 2.8 m² for combined Bath+WC (1.8 m² for bath only).',
        roomId: room.id,
      });
      checks.push({
        id: `width-${room.id}`,
        clause: 'NBC Pt.3 §12.3',
        title: `${room.name} Min Width`,
        status: minDimM >= 1.2 ? 'pass' : 'fail',
        actual: `${minDimM.toFixed(2)} m`,
        required: '≥ 1.20 m',
        suggestion:
          minDimM >= 1.2
            ? 'Meets minimum bathroom width.'
            : 'Widen bathroom to at least 1.2 m (4 ft).',
        roomId: room.id,
      });
    }

    const hasFail = checks.some((c) => c.status === 'fail');
    const hasWarn = checks.some((c) => c.status === 'warn');
    const status: ComplianceStatus = hasFail ? 'fail' : hasWarn ? 'warn' : 'pass';

    return {
      roomId: room.id,
      roomName: room.name,
      roomType: room.type,
      areaSqM,
      minDimM,
      windowAreaSqM,
      ventRatioPct,
      status,
      checks,
    };
  });

  const allChecks = [
    ...globalChecks,
    ...roomAudits.flatMap((r) => r.checks),
  ];
  const passCount = allChecks.filter((c) => c.status === 'pass').length;
  const warnCount = allChecks.filter((c) => c.status === 'warn').length;
  const failCount = allChecks.filter((c) => c.status === 'fail').length;
  const totalPts = allChecks.reduce(
    (acc, c) => acc + (c.status === 'pass' ? 100 : c.status === 'warn' ? 60 : 20),
    0
  );
  const overallScore =
    allChecks.length > 0 ? Math.round(totalPts / allChecks.length) : 100;
  const status: ComplianceStatus =
    failCount > 0 ? 'fail' : warnCount > 0 ? 'warn' : 'pass';

  return {
    overallScore,
    status,
    plotAreaSqM,
    groundCoverageSqM,
    groundCoveragePct,
    farRatio,
    maxGroundCoveragePct,
    maxFar,
    floorCount,
    passCount,
    warnCount,
    failCount,
    globalChecks,
    roomAudits,
    nonCompliantRoomIds: roomAudits
      .filter((r) => r.status === 'fail')
      .map((r) => r.roomId),
  };
}
