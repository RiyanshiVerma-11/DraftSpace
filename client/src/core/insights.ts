import { dot, getCompassMapping, lerp, normalize, perpCW, scale, sub } from './geometry.ts';
import type {
  FacingDirection,
  FloorPlanProject,
  RoomZone,
} from '../types/floorplan.ts';

export interface RoomInsight {
  roomId: string;
  roomName: string;
  roomType: string;
  compassZone: string; // e.g. "North-East", "South-West", "Center"
  sunlightExposure: 'Morning Sun' | 'Midday Sun' | 'Afternoon Heat' | 'Diffused / Interior';
  windowCount: number;
  hasCrossVentilation: boolean;
  vastuStatus: 'ideal' | 'neutral' | 'warning';
  vastuNote: string;
}

/**
 * Evaluates real directional zone, window sunlight exposure, cross-ventilation,
 * and Vastu/architectural placement notes for every detected room.
 */
export function analyzeProjectInsights(project: FloorPlanProject): {
  rooms: RoomInsight[];
  overallScore: number;
  summaryHighlights: string[];
} {
  const { config, walls, openings, rooms } = project;
  const compass = getCompassMapping(config.facing, config.orientationMode);
  const cx = config.breadthMm / 2;
  const cy = config.lengthMm / 2;
  const deadZone = Math.min(config.breadthMm, config.lengthMm) * 0.12;

  const insights: RoomInsight[] = rooms.map((room: RoomZone) => {
    const dx = room.center.x - cx;
    const dy = room.center.y - cy;

    // Project centroid onto real North-South and East-West axes
    const nsScore = dot({ x: dx, y: dy }, compass.directionVectors.north);
    const ewScore = dot({ x: dx, y: dy }, compass.directionVectors.east);

    const nsLabel =
      nsScore > deadZone ? 'North' : nsScore < -deadZone ? 'South' : '';
    const ewLabel =
      ewScore > deadZone ? 'East' : ewScore < -deadZone ? 'West' : '';

    const compassZone =
      nsLabel && ewLabel
        ? `${nsLabel}-${ewLabel}`
        : nsLabel || ewLabel || 'Center';

    // Find windows touching this room's bounding region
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

    const windowDirs: Array<{ x: number; y: number }> = [];
    for (const op of openings) {
      if (!op.type.startsWith('window') && op.type !== 'door-sliding') continue;
      const host = walls.find((w) => w.id === op.wallId);
      if (!host) continue;
      const pos = lerp(host.start, host.end, op.offsetRatio);
      if (
        pos.x >= minX - 280 &&
        pos.x <= maxX + 280 &&
        pos.y >= minY - 280 &&
        pos.y <= maxY + 280
      ) {
        const wDir = normalize(sub(host.end, host.start));
        windowDirs.push(scale(perpCW(wDir), -1));
      }
    }

    // Check cross ventilation (windows oriented along >= 2 distinct angles)
    let hasCrossVentilation = false;
    for (let i = 0; i < windowDirs.length; i++) {
      for (let j = i + 1; j < windowDirs.length; j++) {
        if (Math.abs(dot(windowDirs[i], windowDirs[j])) < 0.75) {
          hasCrossVentilation = true;
        }
      }
    }

    let sunlightExposure: RoomInsight['sunlightExposure'] = 'Diffused / Interior';
    if (windowDirs.length > 0) {
      if (compassZone.includes('East')) sunlightExposure = 'Morning Sun';
      else if (compassZone.includes('West')) sunlightExposure = 'Afternoon Heat';
      else if (compassZone.includes('South')) sunlightExposure = 'Midday Sun';
      else sunlightExposure = 'Diffused / Interior';
    }

    const vastuMeta = buildVastuAndLightNote(room.type, compassZone, windowDirs.length);

    return {
      roomId: room.id,
      roomName: room.name,
      roomType: room.type,
      compassZone,
      sunlightExposure,
      windowCount: windowDirs.length,
      hasCrossVentilation,
      vastuStatus: vastuMeta.status,
      vastuNote: vastuMeta.note,
    };
  });

  const litRooms = insights.filter((r) => r.windowCount > 0).length;
  const crossVentRooms = insights.filter((r) => r.hasCrossVentilation).length;
  const overallScore =
    insights.length === 0
      ? 0
      : Math.min(
          100,
          Math.round(
            (litRooms / insights.length) * 70 +
              (crossVentRooms / Math.max(1, insights.length)) * 30
          )
        );

  const summaryHighlights: string[] = [
    `${litRooms}/${insights.length} detected rooms have direct exterior window daylight.`,
    `${crossVentRooms} rooms have multi-aspect cross ventilation.`,
    facingSummary(config.facing),
  ];

  return {
    rooms: insights,
    overallScore,
    summaryHighlights,
  };
}

function facingSummary(facing: FacingDirection): string {
  switch (facing) {
    case 'east':
      return 'East facing invites gentle morning light into front rooms while shielding front entry from harsh afternoon heat.';
    case 'north':
      return 'North facing provides steady glare-free daylight across front rooms throughout the day.';
    case 'west':
      return 'West facing receives strong afternoon sun on the front facade; shading overhangs or deeper glazing help comfort.';
    case 'south':
      return 'South facing maximizes winter midday warmth across front spaces.';
  }
}

function buildVastuAndLightNote(
  roomType: string,
  zone: string,
  windowCount: number
): { note: string; status: 'ideal' | 'neutral' | 'warning' } {
  const needsLight =
    windowCount === 0 &&
    roomType !== 'bathroom' &&
    roomType !== 'hallway' &&
    roomType !== 'garage';
  const lightWarning = needsLight
    ? ' Add an exterior window or light shaft for natural daylight.'
    : '';

  if (roomType === 'kitchen') {
    if (zone === 'South-East' || zone === 'North-West') {
      return {
        note: `Ideal kitchen quadrant (${zone}).${lightWarning}`,
        status: needsLight ? 'neutral' : 'ideal',
      };
    }
    return {
      note: `South-East is traditionally favored for kitchens; ensure exhaust ventilation.${lightWarning}`,
      status: 'warning',
    };
  }
  if (roomType === 'bedroom') {
    if (zone === 'South-West' || zone === 'South' || zone === 'West') {
      return {
        note: `Great master bedroom placement (${zone}) for quiet stability.${lightWarning}`,
        status: needsLight ? 'neutral' : 'ideal',
      };
    }
    if (zone === 'North-East') {
      return {
        note: `Placed in North-East; better suited for living/prayer than master bedroom.${lightWarning}`,
        status: 'warning',
      };
    }
    return {
      note: `Comfortable bedroom zone (${zone}).${lightWarning}`,
      status: needsLight ? 'warning' : 'neutral',
    };
  }
  if (roomType === 'living' || roomType === 'study' || roomType === 'dining') {
    if (zone.includes('North') || zone.includes('East')) {
      return {
        note: `Excellent ${zone} placement for bright natural light.${lightWarning}`,
        status: needsLight ? 'neutral' : 'ideal',
      };
    }
    return {
      note: `Positioned in ${zone}.${lightWarning}`,
      status: needsLight ? 'warning' : 'neutral',
    };
  }
  if (roomType === 'bathroom') {
    if (zone === 'North-West' || zone === 'West' || zone === 'South-East') {
      return {
        note: `Standard wet-zone placement (${zone}); add ventilator window.`,
        status: windowCount === 0 ? 'neutral' : 'ideal',
      };
    }
    if (zone === 'North-East' || zone === 'Center') {
      return {
        note: `Placed in ${zone}; avoid North-East or Center for toilets where possible.`,
        status: 'warning',
      };
    }
    return {
      note: `Placed in ${zone}; ensure exhaust ventilation.`,
      status: 'neutral',
    };
  }
  return {
    note: `Located in ${zone} quadrant.${lightWarning}`,
    status: needsLight ? 'warning' : 'neutral',
  };
}
