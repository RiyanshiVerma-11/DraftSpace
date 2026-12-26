import {
  closestPointOnSegment,
  dist,
  dot,
  lerp,
  normalize,
  perpCW,
  sub,
} from './geometry.ts';
import type {
  FloorPlanProject,
  FurnitureItem,
  Point2D,
} from '../types/floorplan.ts';
import {
  distPointToKitchenCabinet,
  isKitchenCabinetItem,
} from './kitchenCabinets.ts';

export type CriticSeverity = 'critical' | 'warning' | 'tip';

export interface SpaceIssue {
  id: string;
  severity: CriticSeverity;
  category:
    | 'Door Clearance'
    | 'Circulation'
    | 'Daylight & Natural Light'
    | 'Ergonomics'
    | 'Ventilation';
  title: string;
  description: string;
  fixSuggestion: string;
  target?: {
    kind: 'opening' | 'furniture' | 'wall' | 'room';
    id: string;
  };
}

export interface SpaceAuditReport {
  score: number;
  criticalCount: number;
  warningCount: number;
  tipCount: number;
  summary: string;
  issues: SpaceIssue[];
}

function getFurnitureCorners(item: FurnitureItem): Point2D[] {
  const rad = (item.rotationDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const hw = item.widthMm / 2;
  const hd = item.depthMm / 2;
  return [
    { x: item.x + (-hw * c - -hd * s), y: item.y + (-hw * s + -hd * c) },
    { x: item.x + (hw * c - -hd * s), y: item.y + (hw * s + -hd * c) },
    { x: item.x + (hw * c - hd * s), y: item.y + (hw * s + hd * c) },
    { x: item.x + (-hw * c - hd * s), y: item.y + (-hw * s + hd * c) },
  ];
}

function distPointToFurniture(pt: Point2D, item: FurnitureItem): number {
  if (isKitchenCabinetItem(item)) {
    return distPointToKitchenCabinet(pt, item);
  }
  const rad = (-item.rotationDeg * Math.PI) / 180;
  const dx = pt.x - item.x;
  const dy = pt.y - item.y;
  const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
  const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
  const ox = Math.max(0, Math.abs(lx) - item.widthMm / 2);
  const oy = Math.max(0, Math.abs(ly) - item.depthMm / 2);
  return Math.hypot(ox, oy);
}

/**
 * Analyzes layout geometry cleanly for door-swing collisions, narrow passages
 * (< 90 cm), tall furniture blocking windows, trapped rooms, and unventilated zones.
 */
export function analyzeSpaceErgonomics(
  project: FloorPlanProject
): SpaceAuditReport {
  const issues: SpaceIssue[] = [];
  const { walls, openings, furniture, rooms } = project;

  // 1. Check hinged doors swinging into placed furniture
  for (const op of openings) {
    if (
      op.type === 'archway' ||
      op.type === 'door-sliding' ||
      op.type.startsWith('window')
    ) {
      continue;
    }
    const host = walls.find((w) => w.id === op.wallId);
    if (!host) continue;
    const len = dist(host.start, host.end);
    if (len < 100) continue;

    const wDir = normalize(sub(host.end, host.start));
    const n = perpCW(wDir);
    const swingSign = op.swingDirection === 'right' ? 1 : -1;
    const swingNormal = { x: n.x * swingSign, y: n.y * swingSign };

    const doorCenter = lerp(host.start, host.end, op.offsetRatio);
    const swingCenter = {
      x: doorCenter.x + swingNormal.x * (op.widthMm * 0.45),
      y: doorCenter.y + swingNormal.y * (op.widthMm * 0.45),
    };
    const clearanceR = op.widthMm * 0.45;

    for (const item of furniture) {
      if (
        item.catalogId.startsWith('stairs') ||
        item.catalogId.startsWith('person-')
      ) {
        continue;
      }
      if (distPointToFurniture(swingCenter, item) < clearanceR - 40) {
        issues.push({
          id: `swing-${op.id}-${item.id}`,
          severity: 'critical',
          category: 'Door Clearance',
          title: `Door swings into ${item.name}`,
          description: `Opening swing radius overlaps ${item.name} (${Math.round(
            op.widthMm / 10
          )} cm swing arc).`,
          fixSuggestion:
            'Flip door swing direction in Inspector or slide furniture away from the doorway.',
          target: { kind: 'furniture', id: item.id },
        });
      }
    }
  }

  // 2. Check Tall Furniture Blocking Natural Light Windows
  for (const op of openings) {
    if (!op.type.startsWith('window')) continue;
    const host = walls.find((w) => w.id === op.wallId);
    if (!host) continue;
    const winCenter = lerp(host.start, host.end, op.offsetRatio);

    for (const item of furniture) {
      if (item.catalogId.startsWith('person-')) continue;
      if (item.heightMm < op.sillHeightMm + 180) continue;
      const d = distPointToFurniture(winCenter, item);
      if (d <= host.thicknessMm / 2 + 260) {
        issues.push({
          id: `win-block-${op.id}-${item.id}`,
          severity: 'warning',
          category: 'Daylight & Natural Light',
          title: `${item.name} blocks exterior window`,
          description: `${item.name} (${Math.round(
            item.heightMm / 10
          )} cm tall) rises above the window sill (${Math.round(
            op.sillHeightMm / 10
          )} cm) and blocks daylight.`,
          fixSuggestion:
            'Move tall units/wardrobes to an interior solid wall or lower console below sill height.',
          target: { kind: 'furniture', id: item.id },
        });
      }
    }
  }

  // 3. Check Narrow Hallways / Parallel Walls < 90 cm (900 mm) clear
  const orthoWalls = walls.filter((w) => w.role !== 'divider');
  const seenPairs = new Set<string>();
  for (let i = 0; i < orthoWalls.length; i++) {
    for (let j = i + 1; j < orthoWalls.length; j++) {
      const a = orthoWalls[i];
      const b = orthoWalls[j];
      const la = dist(a.start, a.end);
      const lb = dist(b.start, b.end);
      if (la < 900 || lb < 900) continue;

      const da = normalize(sub(a.end, a.start));
      const db = normalize(sub(b.end, b.start));
      if (Math.abs(dot(da, db)) < 0.96) continue; // not parallel

      // Check axial overlap
      const p0 = dot(sub(b.start, a.start), da);
      const p1 = dot(sub(b.end, a.start), da);
      const overlap =
        Math.min(la, Math.max(p0, p1)) - Math.max(0, Math.min(p0, p1));
      if (overlap < 800) continue;

      const midB = lerp(b.start, b.end, 0.5);
      const cp = closestPointOnSegment(midB, a.start, a.end);
      const clearDist = cp.distance - a.thicknessMm / 2 - b.thicknessMm / 2;
      if (clearDist > 120 && clearDist < 890) {
        const key = [a.id, b.id].sort().join(':');
        if (seenPairs.has(key)) continue;
        seenPairs.add(key);
        issues.push({
          id: `narrow-${key}`,
          severity: 'warning',
          category: 'Circulation',
          title: `Narrow passage (${Math.round(clearDist / 10)} cm clear)`,
          description: `Parallel walls create a corridor narrower than the recommended 90 cm minimum clear width.`,
          fixSuggestion:
            'Widen spacing between parallel walls to at least 90–105 cm for comfortable movement.',
          target: { kind: 'wall', id: b.id },
        });
      }
    }
  }

  // 4. Check tight furniture-to-wall clearance behind major beds/tables/counters
  for (const item of furniture) {
    if (item.category === 'circulation') continue;
    const corners = getFurnitureCorners(item);
    let minGap = Infinity;
    for (const w of orthoWalls) {
      if (w.role === 'boundary') continue;
      for (const c of corners) {
        const cp = closestPointOnSegment(c, w.start, w.end);
        const gap = cp.distance - w.thicknessMm / 2;
        if (gap > 80 && gap < 500 && gap < minGap) {
          minGap = gap;
        }
      }
    }
    if (minGap < 500 && item.catalogId.startsWith('dining')) {
      issues.push({
        id: `pinch-${item.id}`,
        severity: 'tip',
        category: 'Ergonomics',
        title: `Tight chair pull-out at ${item.name}`,
        description: `Clearance around ${item.name} is ${Math.round(
          minGap / 10
        )} cm; dining chairs typically need at least 75 cm.`,
        fixSuggestion: 'Shift dining table slightly toward center of room.',
        target: { kind: 'furniture', id: item.id },
      });
    }
  }

  // 5. Check enclosed rooms without Doors or exterior Windows
  for (const room of rooms) {
    if (room.areaSqMm < 1_500_000) continue; // skip tiny shafts
    let hasDoor = false;
    let hasWindow = false;
    for (let i = 0; i < room.polygon.length; i++) {
      const p1 = room.polygon[i];
      const p2 = room.polygon[(i + 1) % room.polygon.length];
      for (const w of walls) {
        const midPolyEdge = lerp(p1, p2, 0.5);
        const cp = closestPointOnSegment(midPolyEdge, w.start, w.end);
        if (cp.distance <= w.thicknessMm + 60) {
          if (w.role === 'divider') {
            hasDoor = true;
            continue;
          }
          for (const op of openings) {
            if (op.wallId !== w.id) continue;
            if (op.type.startsWith('window')) hasWindow = true;
            else hasDoor = true;
          }
        }
      }
    }

    if (!hasDoor && room.type !== 'balcony') {
      issues.push({
        id: `nodoor-${room.id}`,
        severity: 'warning',
        category: 'Circulation',
        title: `${room.name} has no doorway`,
        description: `This enclosed room (${(room.areaSqMm / 92903).toFixed(
          0
        )} sq ft) cannot be accessed from adjacent spaces.`,
        fixSuggestion:
          'Place a Single Door or Open Archway on one of its interior walls.',
        target: { kind: 'room', id: room.id },
      });
    }

    if (
      !hasWindow &&
      (room.type === 'bedroom' ||
        room.type === 'living' ||
        room.type === 'kitchen' ||
        room.type === 'bathroom')
    ) {
      issues.push({
        id: `novent-${room.id}`,
        severity: room.type === 'bathroom' ? 'tip' : 'warning',
        category: 'Ventilation',
        title: `${room.name} lacks window or ventilator`,
        description: `No exterior window or exhaust ventilator detected on perimeter walls of ${room.name}.`,
        fixSuggestion:
          room.type === 'bathroom'
            ? 'Add a Bath Ventilator window or MEP exhaust shaft.'
            : 'Add a Standard or Wide Window for cross-ventilation & daylight.',
        target: { kind: 'room', id: room.id },
      });
    }
  }

  // 6. Check Room Proportions: Oversized Bathrooms, Cramped Bedrooms, Boxed Center Space
  const bedrooms = rooms.filter((r) => r.type === 'bedroom');
  const maxBedArea = bedrooms.reduce((m, r) => Math.max(m, r.areaSqMm), 0);

  for (const room of rooms) {
    if (
      room.type === 'bathroom' &&
      (room.areaSqMm > 8_500_000 ||
        (maxBedArea > 0 && room.areaSqMm > maxBedArea * 0.8))
    ) {
      const sqm = (room.areaSqMm / 1_000_000).toFixed(1);
      issues.push({
        id: `bigbath-${room.id}`,
        severity: 'warning',
        category: 'Ergonomics',
        title: `Oversized bathroom: ${room.name} (${sqm} m²)`,
        description: `Standard residential bathrooms are compact (~3.5–5.5 m², ~1.6m × 2.4m); this space currently consumes nearly as much area as a bedroom.`,
        fixSuggestion:
          'Shrink bathroom partitions to ~1.8m × 2.4m to open up central hall or bedroom area.',
        target: { kind: 'room', id: room.id },
      });
    }

    if (room.type === 'bedroom' && room.areaSqMm > 500_000 && room.areaSqMm < 7_500_000) {
      const sqm = (room.areaSqMm / 1_000_000).toFixed(1);
      issues.push({
        id: `smallbed-${room.id}`,
        severity: 'warning',
        category: 'Ergonomics',
        title: `Cramped bedroom: ${room.name} (${sqm} m²)`,
        description: `${room.name} is below comfortable bedroom standards (~9+ m²).`,
        fixSuggestion:
          'Increase plot length or move adjacent partitions outward so bed clearance stays >= 75 cm.',
        target: { kind: 'room', id: room.id },
      });
    }
  }

  const totalRoomArea = rooms.reduce((s, r) => s + r.areaSqMm, 0);
  const largestOpenCommon = rooms
    .filter((r) => r.type === 'living' || r.type === 'dining' || r.type === 'hallway')
    .reduce((m, r) => Math.max(m, r.areaSqMm), 0);
  if (
    rooms.length >= 4 &&
    totalRoomArea > 40_000_000 &&
    largestOpenCommon > 0 &&
    largestOpenCommon < totalRoomArea * 0.16
  ) {
    issues.push({
      id: 'boxed-center-hall',
      severity: 'tip',
      category: 'Circulation',
      title: 'Limited open central living / dining hall',
      description:
        'Partition walls break the floor into small compartments without an open central family lobby.',
      fixSuggestion:
        'Convert kitchen or dining partitions into a Virtual Divider (Open Zone) or remove extra inner walls.',
    });
  }

  const criticalCount = issues.filter((i) => i.severity === 'critical').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;
  const tipCount = issues.filter((i) => i.severity === 'tip').length;

  const penalty = criticalCount * 18 + warningCount * 9 + tipCount * 3;
  const score = Math.max(25, Math.min(100, 100 - penalty));

  const summary =
    issues.length === 0
      ? 'No ergonomic collisions or circulation bottlenecks detected in this layout.'
      : `Found ${criticalCount} critical, ${warningCount} warning, and ${tipCount} optimization items.`;

  return {
    score,
    criticalCount,
    warningCount,
    tipCount,
    summary,
    issues,
  };
}

export function buildProjectSummaryForAi(
  project: FloorPlanProject,
  report: SpaceAuditReport
): Record<string, unknown> {
  return {
    name: project.name,
    facing: project.config.facing,
    plotSizeMm: {
      breadth: Math.round(project.config.breadthMm),
      length: Math.round(project.config.lengthMm),
    },
    rooms: project.rooms.map((r) => ({
      name: r.name,
      type: r.type,
      areaSqFt: Math.round(r.areaSqMm / 92903),
      dimensionsMm: [Math.round(r.widthMm), Math.round(r.heightMm)],
    })),
    openingsCount: {
      doors: project.openings.filter((o) => !o.type.startsWith('window')).length,
      windows: project.openings.filter((o) => o.type.startsWith('window')).length,
    },
    furniture: project.furniture.map((f) => ({
      name: f.name,
      catalogId: f.catalogId,
      xMm: Math.round(f.x),
      yMm: Math.round(f.y),
    })),
    geometricIssuesFound: report.issues.map((i) => i.title),
  };
}
