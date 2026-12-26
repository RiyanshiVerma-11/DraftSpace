import {
  dot,
  getCompassMapping,
  lerp,
  pointInPolygon,
} from './geometry.ts';
import {
  buildKitchenCabinetSpec,
  isKitchenCabinetItem,
} from './kitchenCabinets.ts';
import type {
  FacingDirection,
  FloorPlanProject,
  FurnitureItem,
  Opening,
  Point2D,
  RoomType,
  RoomZone,
  WallSegment,
} from '../types/floorplan.ts';

export type VastuStatus = 'ideal' | 'neutral' | 'warning';
export type VastuLanguage = 'en' | 'hinglish';
export type CompassZone8 =
  | 'North'
  | 'North-East'
  | 'East'
  | 'South-East'
  | 'South'
  | 'South-West'
  | 'West'
  | 'North-West'
  | 'Center';

export type CardinalDir = 'North' | 'South' | 'East' | 'West';

export interface VastuCheckItem {
  id: string;
  label: string;
  category:
    | 'room-zone'
    | 'bed'
    | 'wardrobe'
    | 'toilet'
    | 'stairs'
    | 'puja'
    | 'kitchen'
    | 'door'
    | 'window';
  status: VastuStatus;
  currentDir: string;
  idealDir: string;
  tipEn: string;
  tipHinglish: string;
  itemId?: string;
}

export interface RoomVastuReport {
  roomId: string;
  roomName: string;
  roomType: RoomType;
  plotFacing: FacingDirection;
  plotFacingLabel: string;
  depthZone: 'front' | 'middle' | 'back';
  depthRatio: number; // 0 = front road/entrance, 1 = rear/end of plot
  compassZone: CompassZone8;
  sanskritZone: string;
  score: number; // 0-100
  status: VastuStatus;
  checks: VastuCheckItem[];
  summaryEn: string;
  summaryHinglish: string;
  idealRoomZones: CompassZone8[];
  idealItemsGuideEn: string[];
  idealItemsGuideHinglish: string[];
  furnitureSummary: Array<{
    id: string;
    name: string;
    catalogId: string;
    currentDir: string;
    wallSide: string;
    status: VastuStatus;
  }>;
  doorWalls: string[];
}

export interface LiveVastuHint {
  status: VastuStatus;
  labelEn: string;
  labelHinglish: string;
  direction: string;
  currentDir: string;
  idealDir: string;
  tipEn: string;
  tipHinglish: string;
  zone: CompassZone8;
}

const SANSKRIT_ZONE_MAP: Record<CompassZone8, string> = {
  North: 'Kubera (Wealth)',
  'North-East': 'Ishanya (Water / Divine)',
  East: 'Indra (Sun / Health)',
  'South-East': 'Agni (Fire)',
  South: 'Yama (Strength)',
  'South-West': 'Nairutya (Earth / Stability)',
  West: 'Varuna (Gains)',
  'North-West': 'Vayu (Air / Movement)',
  Center: 'Brahmasthan (Open Core)',
};

const ROOM_IDEAL_ZONES: Record<
  RoomType,
  { ideal: CompassZone8[]; neutral: CompassZone8[] }
> = {
  bedroom: {
    ideal: ['South-West', 'South', 'West'],
    neutral: ['North-West', 'North-East'],
  },
  kitchen: {
    ideal: ['South-East'],
    neutral: ['North-West', 'East', 'South'],
  },
  bathroom: {
    ideal: ['North-West', 'West'],
    neutral: ['South', 'South-East'],
  },
  living: {
    ideal: ['North', 'East', 'North-East'],
    neutral: ['North-West', 'Center', 'West'],
  },
  dining: {
    ideal: ['West', 'East', 'South-East'],
    neutral: ['North-West', 'Center', 'North'],
  },
  study: {
    ideal: ['East', 'North', 'North-East'],
    neutral: ['West', 'North-West'],
  },
  balcony: {
    ideal: ['North', 'East', 'North-East'],
    neutral: ['West'],
  },
  hallway: {
    ideal: ['Center', 'North', 'East'],
    neutral: ['West', 'North-West', 'South'],
  },
  garage: {
    ideal: ['North-West', 'South-East'],
    neutral: ['West', 'North'],
  },
  custom: {
    ideal: ['North-East', 'East', 'North', 'South-West'],
    neutral: ['West', 'North-West', 'South', 'South-East', 'Center'],
  },
};

function capFacing(f: FacingDirection): CardinalDir {
  return (f.charAt(0).toUpperCase() + f.slice(1)) as CardinalDir;
}

/** Rotate a 2D vector clockwise in screen/world canvas coordinates (y down) by deg. */
function rotateVecDeg(vec: Point2D, deg: number): Point2D {
  const rad = (deg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return {
    x: vec.x * c - vec.y * s,
    y: vec.x * s + vec.y * c,
  };
}

/**
 * Resolves a world 2D direction vector into the nearest real Cardinal compass direction
 * (North / South / East / West) using the project's actual facing & orientationMode.
 */
export function vectorToCardinal(
  vec: Point2D,
  project: Pick<FloorPlanProject, 'config'>
): CardinalDir {
  const compass = getCompassMapping(
    project.config.facing,
    project.config.orientationMode
  );
  const dirs: Array<{ name: CardinalDir; v: Point2D }> = [
    { name: 'North', v: compass.directionVectors.north },
    { name: 'South', v: compass.directionVectors.south },
    { name: 'East', v: compass.directionVectors.east },
    { name: 'West', v: compass.directionVectors.west },
  ];
  let best: CardinalDir = 'North';
  let bestDot = -Infinity;
  for (const d of dirs) {
    const score = dot(vec, d.v);
    if (score > bestDot) {
      bestDot = score;
      best = d.name;
    }
  }
  return best;
}

/**
 * Computes the 8-direction + Center Vastu zone of a world point relative to plot center.
 */
export function getCompassZoneForPoint(
  pt: Point2D,
  project: Pick<FloorPlanProject, 'config'>
): CompassZone8 {
  const compass = getCompassMapping(
    project.config.facing,
    project.config.orientationMode
  );
  const cx = project.config.breadthMm / 2;
  const cy = project.config.lengthMm / 2;
  const dx = pt.x - cx;
  const dy = pt.y - cy;
  const deadZone =
    Math.min(project.config.breadthMm, project.config.lengthMm) * 0.14;

  const nsScore = dot({ x: dx, y: dy }, compass.directionVectors.north);
  const ewScore = dot({ x: dx, y: dy }, compass.directionVectors.east);

  const nsLabel =
    nsScore > deadZone ? 'North' : nsScore < -deadZone ? 'South' : '';
  const ewLabel =
    ewScore > deadZone ? 'East' : ewScore < -deadZone ? 'West' : '';

  if (nsLabel && ewLabel) {
    return `${nsLabel}-${ewLabel}` as CompassZone8;
  }
  return (nsLabel || ewLabel || 'Center') as CompassZone8;
}

/** Determines which compass wall (North/South/East/West) a point sits nearest to inside a room. */
function getRoomWallSide(
  pt: Point2D,
  room: RoomZone,
  project: Pick<FloorPlanProject, 'config'>
): CardinalDir {
  const vec = { x: pt.x - room.center.x, y: pt.y - room.center.y };
  return vectorToCardinal(vec, project);
}

/**
 * Returns the exact semantic Vastu direction of a furniture item based on its
 * 2D canvas drawing orientation (`rotationDeg = 0` conventions in renderer2d.ts).
 */
export function getFurnitureSemanticDirection(
  item: Pick<FurnitureItem, 'catalogId' | 'rotationDeg'> &
    Partial<
      Pick<
        FurnitureItem,
        | 'widthMm'
        | 'depthMm'
        | 'heightMm'
        | 'cabinetMirror'
        | 'cabinetCounterDepthMm'
        | 'cabinetWingLengthMm'
        | 'cabinetSinkType'
        | 'cabinetSinkSide'
        | 'cabinetShowHob'
      >
    >,
  project: Pick<FloorPlanProject, 'config'>
): {
  kind: 'bed' | 'toilet' | 'wardrobe' | 'puja' | 'stove' | 'stairs' | 'other';
  dir: CardinalDir;
  roleLabelEn: string;
  roleLabelHinglish: string;
} {
  const id = item.catalogId;
  if (isKitchenCabinetItem(item)) {
    const spec = buildKitchenCabinetSpec({
      catalogId: item.catalogId,
      widthMm: item.widthMm ?? 2438,
      depthMm: item.depthMm ?? 1829,
      heightMm: item.heightMm ?? 860,
      cabinetMirror: item.cabinetMirror,
      cabinetCounterDepthMm: item.cabinetCounterDepthMm,
      cabinetWingLengthMm: item.cabinetWingLengthMm,
      cabinetSinkType: item.cabinetSinkType,
      cabinetSinkSide: item.cabinetSinkSide,
      cabinetShowHob: item.cabinetShowHob,
    });
    if (spec.hob) {
      const cookVec = rotateVecDeg(spec.hob.cookFaceDirLocal, item.rotationDeg);
      return {
        kind: 'stove',
        dir: vectorToCardinal(cookVec, project),
        roleLabelEn: 'Cooking faces',
        roleLabelHinglish: 'Khana banate waqt chehra',
      };
    }
  }
  // Local (0, -1) = top edge (-d/2); (0, +1) = bottom edge (+d/2)
  if (id.startsWith('bed')) {
    const headVec = rotateVecDeg({ x: 0, y: -1 }, item.rotationDeg);
    return {
      kind: 'bed',
      dir: vectorToCardinal(headVec, project),
      roleLabelEn: 'Headboard facing',
      roleLabelHinglish: 'Sir (headboard) ki disha',
    };
  }
  if (id === 'toilet') {
    // Cistern is at -d/2; bowl/person seated faces +d
    const seatedVec = rotateVecDeg({ x: 0, y: 1 }, item.rotationDeg);
    return {
      kind: 'toilet',
      dir: vectorToCardinal(seatedVec, project),
      roleLabelEn: 'Seated facing',
      roleLabelHinglish: 'Baithkar chehra',
    };
  }
  if (id === 'wardrobe') {
    // Doors open toward +d; back sits against wall at -d
    const backWallVec = rotateVecDeg({ x: 0, y: -1 }, item.rotationDeg);
    return {
      kind: 'wardrobe',
      dir: vectorToCardinal(backWallVec, project),
      roleLabelEn: 'Back against wall',
      roleLabelHinglish: 'Almira ki deewar',
    };
  }
  if (id.startsWith('puja-temple')) {
    // Worshipper stands on +d side facing the idol at -d
    const prayVec = rotateVecDeg({ x: 0, y: -1 }, item.rotationDeg);
    return {
      kind: 'puja',
      dir: vectorToCardinal(prayVec, project),
      roleLabelEn: 'Worshipper faces',
      roleLabelHinglish: 'Pooja karte waqt chehra',
    };
  }
  if (id === 'stove-hob') {
    // Cook stands on +d facing -d
    const cookVec = rotateVecDeg({ x: 0, y: -1 }, item.rotationDeg);
    return {
      kind: 'stove',
      dir: vectorToCardinal(cookVec, project),
      roleLabelEn: 'Cooking faces',
      roleLabelHinglish: 'Khana banate waqt chehra',
    };
  }
  if (id.startsWith('stairs')) {
    // Arrow points from +d to -d (ascending direction)
    const ascendVec = rotateVecDeg({ x: 0, y: -1 }, item.rotationDeg);
    return {
      kind: 'stairs',
      dir: vectorToCardinal(ascendVec, project),
      roleLabelEn: 'Ascends toward',
      roleLabelHinglish: 'Seedhi chadhti hai',
    };
  }
  const frontVec = rotateVecDeg({ x: 0, y: 1 }, item.rotationDeg);
  return {
    kind: 'other',
    dir: vectorToCardinal(frontVec, project),
    roleLabelEn: 'Facing',
    roleLabelHinglish: 'Disha',
  };
}

/**
 * Evaluates a single furniture item's Vastu alignment at a given position & rotation.
 * Used both for room reports and live placement/rotation hints on the 2D canvas.
 */
export function evaluateFurnitureVastu(
  item: Pick<FurnitureItem, 'catalogId' | 'x' | 'y' | 'rotationDeg' | 'name'> &
    Partial<FurnitureItem>,
  project: Pick<FloorPlanProject, 'config'>,
  room?: RoomZone | null
): VastuCheckItem | null {
  const sem = getFurnitureSemanticDirection(item, project);
  const zone = getCompassZoneForPoint({ x: item.x, y: item.y }, project);
  const wallSide = room ? getRoomWallSide({ x: item.x, y: item.y }, room, project) : zone;

  if (sem.kind === 'bed') {
    const ideal = sem.dir === 'South' || sem.dir === 'West';
    const warning = sem.dir === 'North';
    const status: VastuStatus = ideal ? 'ideal' : warning ? 'warning' : 'neutral';
    return {
      id: `bed-${item.name}`,
      label: item.name,
      category: 'bed',
      status,
      currentDir: `Head: ${sem.dir} (${wallSide} side)`,
      idealDir: 'Head: South or West',
      tipEn: ideal
        ? `Headboard toward ${sem.dir} supports restful sleep and stability.`
        : warning
          ? 'Avoid keeping headboard toward North — rotate bed so head faces South or West.'
          : 'East headboard is acceptable for students/kids; South or West is best for master bedrooms.',
      tipHinglish: ideal
        ? `${sem.dir} mein sir rakhna sone ke liye shubh aur restful maana jaata hai.`
        : warning
          ? 'North ki taraf sir rakhna avoid karein — bed ko rotate karke South ya West karein.'
          : 'East kids/study ke liye theek hai; Master bedroom mein South ya West best hai.',
    };
  }

  if (sem.kind === 'toilet') {
    const ideal = sem.dir === 'North' || sem.dir === 'South';
    const badZone = zone === 'North-East' || zone === 'Center';
    const status: VastuStatus = badZone
      ? 'warning'
      : ideal
        ? 'ideal'
        : 'warning';
    return {
      id: `toilet-${item.name}`,
      label: `${item.name} (WC)`,
      category: 'toilet',
      status,
      currentDir: `Seated facing: ${sem.dir} · Zone: ${zone}`,
      idealDir: 'Seated facing: North or South · Zone: NW or West',
      tipEn: badZone
        ? `Avoid washroom/WC in ${zone}. Prefer North-West or West zone, and orient seat so you face North or South.`
        : ideal
          ? `Good — while seated on the WC, you face ${sem.dir}. Keep exhaust/drain on North or East.`
          : `Rotate the WC so the person seated faces North or South instead of ${sem.dir}.`,
      tipHinglish: badZone
        ? `${zone} mein WC/washroom avoid karein. North-West ya West best hai aur baithte waqt chehra North ya South ho.`
        : ideal
          ? `Badiya — WC par baithte waqt aapka chehra ${sem.dir} ki taraf hai (Vastu ideal).`
          : `WC ko rotate karein taaki baithte waqt chehra ${sem.dir} ke bajay North ya South ho.`,
    };
  }

  if (sem.kind === 'wardrobe') {
    const ideal = wallSide === 'South' || wallSide === 'West' || sem.dir === 'South' || sem.dir === 'West';
    const warning = wallSide === 'North' || wallSide === 'East';
    const status: VastuStatus = ideal ? 'ideal' : warning ? 'neutral' : 'neutral';
    return {
      id: `wardrobe-${item.name}`,
      label: item.name,
      category: 'wardrobe',
      status,
      currentDir: `On ${wallSide} wall (back: ${sem.dir})`,
      idealDir: 'South or West wall (opens North/East)',
      tipEn: ideal
        ? `Heavy storage on the ${sem.dir} wall grounds the room and lets doors open toward North/East.`
        : 'Place heavy wardrobes along the South or West wall so they open toward North or East (Kubera side).',
      tipHinglish: ideal
        ? `Heavy almira ${sem.dir} deewar par sahi hai — darwaza North/East ki taraf khule to aur shubh.`
        : 'Heavy wardrobe/storage South ya West deewar par rakhein taaki North ya East ki taraf khule.',
    };
  }

  if (sem.kind === 'puja') {
    const goodZone = zone === 'North-East' || zone === 'East' || zone === 'North';
    const badZone = zone === 'South-West' || zone === 'South' || zone === 'South-East';
    const goodFace = sem.dir === 'East' || sem.dir === 'North';
    const status: VastuStatus =
      badZone ? 'warning' : goodZone && goodFace ? 'ideal' : 'neutral';
    return {
      id: `puja-${item.name}`,
      label: item.name,
      category: 'puja',
      status,
      currentDir: `Zone: ${zone} · Worshipper faces: ${sem.dir}`,
      idealDir: 'Zone: North-East · Worshipper faces: East or North',
      tipEn:
        badZone && goodFace
          ? `Facing ${sem.dir} while praying is great! The warning is only because the Mandir is in the ${zone} zone — shifting it toward North-East (Ishanya) is best.`
          : badZone
            ? `Puja Mandir in ${zone} is not ideal. Shift toward North-East (Ishanya) and orient so you face East or North.`
            : goodZone && goodFace
              ? `Auspicious placement in ${zone} with worshipper facing ${sem.dir}. Never place directly under stairs or sharing a WC wall.`
              : `Prefer North-East (Ishanya) corner and rotate Mandir so you face East or North while praying.`,
      tipHinglish:
        badZone && goodFace
          ? `Pooja ke waqt ${sem.dir} ki taraf mukh bilkul sahi hai! Warning sirf isliye hai kyunki Mandir ${zone} zone mein hai — ise North-East (Ishanya) corner mein shift karna best maana jaata hai.`
          : badZone
            ? `${zone} mein Mandir ideal nahi hai. Ise North-East (Ishanya) mein rakhein aur chehra East ya North rakhein.`
            : goodZone && goodFace
              ? `Shubh! ${zone} corner mein Mandir aur pooja karte waqt ${sem.dir} mukh bahut accha hai.`
              : `Mandir ko North-East mein rakhein aur rotate karke pooja ke waqt East ya North face karein.`,
    };
  }

  if (sem.kind === 'stove') {
    const goodZone = zone === 'South-East' || zone === 'East' || zone === 'South';
    const goodFace = sem.dir === 'East';
    const status: VastuStatus =
      zone === 'North-East'
        ? 'warning'
        : goodZone && goodFace
          ? 'ideal'
          : 'neutral';
    return {
      id: `stove-${item.name}`,
      label: item.name,
      category: 'kitchen',
      status,
      currentDir: `Zone: ${zone} · Cooking faces: ${sem.dir}`,
      idealDir: 'Zone: South-East (Agni) · Facing: East',
      tipEn:
        zone === 'North-East'
          ? 'Avoid fire (stove/hob) in the North-East water zone. Place it in South-East facing East.'
          : goodZone && goodFace
            ? 'Ideal Agni placement — cooking while facing East brings health and energy.'
            : 'Best to place the hob in South-East and face East while cooking.',
      tipHinglish:
        zone === 'North-East'
          ? 'North-East (water zone) mein gas/hob avoid karein. South-East mein rakhein.'
          : goodZone && goodFace
            ? 'Shubh Agni position — East ki taraf mukh karke khana banana best maana jaata hai.'
            : 'Hob ko South-East corner mein rakhein aur cooking ke waqt East face karein.',
    };
  }

  if (sem.kind === 'stairs') {
    const badZone = zone === 'North-East' || zone === 'Center';
    const goodZone = zone === 'South' || zone === 'West' || zone === 'South-West';
    const status: VastuStatus = badZone
      ? 'warning'
      : goodZone
        ? 'ideal'
        : 'neutral';
    return {
      id: `stairs-${item.name}`,
      label: item.name,
      category: 'stairs',
      status,
      currentDir: `Zone: ${zone} · Ascends: ${sem.dir}`,
      idealDir: 'Zone: South, West or SW · Clockwise up',
      tipEn: badZone
        ? `Avoid heavy staircase in ${zone} (blocks positive energy). Shift to South, West, or South-West and climb clockwise.`
        : goodZone
          ? `Good heavy-zone placement (${zone}). Keep turns clockwise ascending and never put a Mandir or WC below.`
          : 'South, West, or South-West is preferred for staircases. Always keep step count odd if possible.',
      tipHinglish: badZone
        ? `${zone} mein seedhi (staircase) avoid karein. Ise South, West ya South-West mein rakhein aur clockwise upar chadhein.`
        : goodZone
          ? `Acchi jagah (${zone})! Seedhi clockwise upar chadhe aur iske neeche Mandir ya WC na banayein.`
          : 'Staircase ke liye South, West ya South-West best hai. Ho sake to steps odd number mein rakhein.',
    };
  }

  return null;
}

/**
 * Compact live pill hint while dragging or placing key Vastu-sensitive items on the 2D canvas.
 */
export function getLivePlacementVastuHint(
  item: Pick<FurnitureItem, 'catalogId' | 'x' | 'y' | 'rotationDeg' | 'name'> &
    Partial<FurnitureItem>,
  project: Pick<FloorPlanProject, 'config'>
): LiveVastuHint | null {
  const check = evaluateFurnitureVastu(item, project, null);
  if (!check) return null;
  const sem = getFurnitureSemanticDirection(item, project);
  const zone = getCompassZoneForPoint({ x: item.x, y: item.y }, project);
  const symbol =
    check.status === 'ideal' ? '✓' : check.status === 'warning' ? '⚠' : '•';

  // Make it crystal clear when warning is due to ZONE rather than facing direction
  const isFacingOkForZoneItem =
    (sem.kind === 'puja' && (sem.dir === 'East' || sem.dir === 'North')) ||
    (sem.kind === 'toilet' && (sem.dir === 'North' || sem.dir === 'South')) ||
    (sem.kind === 'stove' && sem.dir === 'East');

  const labelEn =
    check.status === 'warning' && isFacingOkForZoneItem
      ? `${symbol} Facing: ${sem.dir} (OK) · Zone: ${zone} (Adjust)`
      : `${symbol} ${sem.roleLabelEn}: ${sem.dir} (${check.status === 'ideal' ? 'Ideal' : check.status === 'warning' ? 'Adjust' : 'OK'})`;

  const labelHinglish =
    check.status === 'warning' && isFacingOkForZoneItem
      ? `${symbol} Mukh: ${sem.dir} (Sahi) · Zone: ${zone} (Badlein)`
      : `${symbol} ${sem.roleLabelHinglish}: ${sem.dir} (${check.status === 'ideal' ? 'Shubh' : check.status === 'warning' ? 'Badlein' : 'Theek'})`;

  return {
    status: check.status,
    direction: sem.dir,
    currentDir: check.currentDir,
    idealDir: check.idealDir,
    tipEn: check.tipEn,
    tipHinglish: check.tipHinglish,
    zone,
    labelEn,
    labelHinglish,
  };
}

function getIdealGuideForRoom(
  roomType: RoomType,
  plotFacing: FacingDirection
): { en: string[]; hinglish: string[] } {
  const pf = capFacing(plotFacing);
  switch (roomType) {
    case 'bedroom':
      return {
        en: [
          `On a ${pf}-facing plot, place Master Bedroom in South-West (SW).`,
          'Bed headboard against South or West wall (never North).',
          'Heavy wardrobe on South or West wall, opening toward North or East.',
          'Door on the North or East wall of the room if possible.',
        ],
        hinglish: [
          `${pf}-facing plot mein Master Bedroom South-West (SW) mein best hai.`,
          'Bed ka sir (headboard) South ya West deewar par rakhein (North kabhi nahi).',
          'Heavy wardrobe/almira South ya West deewar par rakhein (North/East khule).',
          'Room ka door North ya East wall par hona shubh hai.',
        ],
      };
    case 'bathroom':
      return {
        en: [
          'Best zone for washroom/toilet: North-West (NW) or West.',
          'While seated on the WC, face North or South (avoid facing East).',
          'Place shower, sink, and floor drain toward the North or East side.',
          'Keep the door closed and ensure good exhaust ventilation.',
        ],
        hinglish: [
          'Washroom ke liye North-West (NW) ya West zone best hai.',
          'WC par baithte waqt aapka chehra North ya South ki taraf hona chahiye (East avoid).',
          'Shower, basin aur drain North ya East side par rakhein.',
          'Washroom ka darwaza hamesha band rakhein aur exhaust fan zaroor lagayein.',
        ],
      };
    case 'kitchen':
      return {
        en: [
          'Best zone: South-East (Agni corner); alternative: North-West.',
          'Gas stove/hob on the East platform so you face East while cooking.',
          'Wash sink in North-East of the kitchen (away from the stove).',
          'Heavy fridge & storage in South-West or West.',
        ],
        hinglish: [
          'Kitchen ke liye South-East (Agni corner) best hai; doosra option North-West.',
          'Gas/hob East platform par rakhein taaki khana banate waqt East face karein.',
          'Sink ko stove se door North-East side mein rakhein.',
          'Fridge aur heavy storage South-West ya West mein rakhein.',
        ],
      };
    case 'living':
      return {
        en: [
          'Place Living Room in North, East, or North-East for positivity.',
          'Keep heavy sofas along the South or West wall facing North/East.',
          'TV unit on the South-East wall.',
          'Keep North-East corner light, bright, and clutter-free.',
        ],
        hinglish: [
          'Living Room North, East ya North-East mein hona shubh hota hai.',
          'Heavy sofa South ya West wall par rakhein (North/East ki taraf mukh).',
          'TV unit South-East wall par rakhein.',
          'North-East corner halka, bright aur saaf rakhein.',
        ],
      };
    case 'dining':
      return {
        en: [
          'Best zone for Dining: West or East adjacent to the kitchen.',
          'Face East, North, or West while eating (avoid South).',
        ],
        hinglish: [
          'Dining ke liye West ya East zone (kitchen ke paas) best hai.',
          'Khana khate waqt East, North ya West ki taraf face karein (South avoid).',
        ],
      };
    case 'study':
      return {
        en: [
          'Ideal zone: East, North, or North-East.',
          'Desk facing East or North boosts focus and clarity.',
        ],
        hinglish: [
          'Study ke liye East, North ya North-East ideal hai.',
          'Study desk East ya North face kare to concentration accha rehta hai.',
        ],
      };
    default:
      return {
        en: [
          `On a ${pf}-facing plot, keep North-East light and South-West heavy.`,
          'Place Puja Mandir in North-East (facing East/North).',
          'Locate staircase in South, West, or South-West (ascending clockwise).',
        ],
        hinglish: [
          `${pf}-facing plot mein North-East halka aur South-West bhari rakhein.`,
          'Puja Mandir North-East mein rakhein (East/North mukh).',
          'Staircase South, West ya South-West mein rakhein (clockwise upar).',
        ],
      };
  }
}

function getRoomDoors(
  room: RoomZone,
  walls: WallSegment[],
  openings: Opening[]
): Array<{ opening: Opening; pos: Point2D }> {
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
  const result: Array<{ opening: Opening; pos: Point2D }> = [];
  for (const op of openings) {
    if (!op.type.startsWith('door')) continue;
    const host = walls.find((w) => w.id === op.wallId);
    if (!host) continue;
    const pos = lerp(host.start, host.end, op.offsetRatio);
    if (
      pos.x >= minX - 300 &&
      pos.x <= maxX + 300 &&
      pos.y >= minY - 300 &&
      pos.y <= maxY + 300
    ) {
      result.push({ opening: op, pos });
    }
  }
  return result;
}

/**
 * Computes how deep a point lies from the plot's front road/entrance edge (0 = front, 1 = rear/end).
 */
export function getPlotDepthInfo(
  pt: Point2D,
  project: Pick<FloorPlanProject, 'config'>
): { depthRatio: number; depthZone: 'front' | 'middle' | 'back' } {
  const compass = getCompassMapping(
    project.config.facing,
    project.config.orientationMode
  );
  const frontVec = compass.directionVectors[project.config.facing];
  // Project relative to center along the front-to-back axis
  const cx = project.config.breadthMm / 2;
  const cy = project.config.lengthMm / 2;
  const span =
    Math.abs(frontVec.x) > 0.5
      ? project.config.breadthMm
      : project.config.lengthMm;
  const alongFront = dot({ x: pt.x - cx, y: pt.y - cy }, frontVec);
  // +span/2 is front edge (ratio 0), -span/2 is rear edge (ratio 1)
  const raw = 0.5 - alongFront / Math.max(1, span);
  const depthRatio = Math.max(0, Math.min(1, raw));
  const depthZone =
    depthRatio < 0.34 ? 'front' : depthRatio > 0.66 ? 'back' : 'middle';
  return { depthRatio, depthZone };
}

/**
 * Generates a complete, instant Vastu Shastra report for a specific room,
 * incorporating plot facing, front/middle/back zoning, room compass zone, doors,
 * and every piece of furniture inside.
 */
export function buildRoomVastuReport(
  room: RoomZone,
  project: Pick<FloorPlanProject, 'config' | 'walls' | 'openings' | 'furniture'>
): RoomVastuReport {
  const plotFacing = project.config.facing;
  const plotFacingLabel = `${capFacing(plotFacing)}-Facing`;
  const { depthRatio, depthZone } = getPlotDepthInfo(room.center, project);
  const compassZone = getCompassZoneForPoint(room.center, project);
  const sanskritZone = SANSKRIT_ZONE_MAP[compassZone];
  const rule = ROOM_IDEAL_ZONES[room.type] ?? ROOM_IDEAL_ZONES.custom;

  const zoneStatus: VastuStatus = rule.ideal.includes(compassZone)
    ? 'ideal'
    : rule.neutral.includes(compassZone)
      ? 'neutral'
      : 'warning';

  const checks: VastuCheckItem[] = [
    {
      id: `room-zone-${room.id}`,
      label: `${room.name} Zone`,
      category: 'room-zone',
      status: zoneStatus,
      currentDir: `${compassZone} (${sanskritZone}) · ${depthZone} of plot`,
      idealDir: rule.ideal.join(' / '),
      tipEn:
        zoneStatus === 'ideal'
          ? `${room.name} is ideally located in the ${compassZone} zone for a ${plotFacingLabel} plot.`
          : zoneStatus === 'neutral'
            ? `${room.name} in ${compassZone} is acceptable; ${rule.ideal.join(' or ')} is traditionally strongest.`
            : `${room.name} is currently in ${compassZone}. Traditionally ${rule.ideal.join(' or ')} is preferred — check AI Guru for non-destructive remedies (Upay).`,
      tipHinglish:
        zoneStatus === 'ideal'
          ? `${plotFacingLabel} ghar mein ${room.name} ka ${compassZone} zone bilkul shubh hai.`
          : zoneStatus === 'neutral'
            ? `${compassZone} zone theek hai; par ${rule.ideal.join(' ya ')} sabse best maana jaata hai.`
            : `${room.name} abhi ${compassZone} mein hai. Best zone ${rule.ideal.join(' ya ')} hai — Upay ke liye AI Vastu Guru se poochein.`,
    },
  ];

  // Context-aware front-vs-rear privacy zoning check (Indian home planning)
  if (room.type === 'bedroom' && depthZone === 'front') {
    checks.push({
      id: `flow-bedroom-${room.id}`,
      label: 'Privacy Flow (Front vs Rear)',
      category: 'room-zone',
      status: 'warning',
      currentDir: `Front / entrance side of ${plotFacingLabel} plot`,
      idealDir: 'Middle or rear (private) end of the house',
      tipEn: `On a ${plotFacingLabel} plot, keep the Drawing/Living Room near the front entrance and place bedrooms toward the rear/private end for privacy and Vastu flow.`,
      tipHinglish: `${plotFacingLabel} ghar mein aage entrance par Drawing/Living Room rakhein aur Bedroom peeche (end/private zone) mein dein — ye Indian planning aur Vastu dono ke hisaab se best hai.`,
    });
  } else if (room.type === 'living' && depthZone === 'back') {
    checks.push({
      id: `flow-living-${room.id}`,
      label: 'Entry Flow (Front vs Rear)',
      category: 'room-zone',
      status: 'warning',
      currentDir: `Rear/back side of ${plotFacingLabel} plot`,
      idealDir: 'Front entrance side (public zone)',
      tipEn: `For a ${plotFacingLabel} plot, place the Living/Drawing Room near the front entrance so guests don't walk through private bedrooms.`,
      tipHinglish: `${plotFacingLabel} ghar mein Living/Drawing Room front entrance ke paas hona chahiye, peeche nahi, taaki guests ko private rooms se na guzarna pade.`,
    });
  } else if (room.type === 'bathroom' && depthZone === 'front') {
    checks.push({
      id: `flow-bath-${room.id}`,
      label: 'Entrance Privacy Check',
      category: 'room-zone',
      status: 'warning',
      currentDir: `Front entrance zone of ${plotFacingLabel} plot`,
      idealDir: 'Middle/rear or NW/West corner away from main door',
      tipEn: 'Avoid placing a washroom right at the front entrance of the house; shift it slightly inward toward North-West or West.',
      tipHinglish: 'Ghar ke main entrance ke bilkul aage washroom avoid karein — ise thoda andar NW ya West side mein shift karein.',
    });
  }

  // Doors touching this room
  const doors = getRoomDoors(room, project.walls, project.openings);
  const doorWalls: string[] = [];
  doors.forEach((d, idx) => {
    const side = getRoomWallSide(d.pos, room, project);
    doorWalls.push(side);
    const doorIdeal =
      room.type === 'bathroom'
        ? side === 'East' || side === 'North' || side === 'West'
        : side === 'North' || side === 'East';
    const doorStatus: VastuStatus = doorIdeal ? 'ideal' : 'neutral';
    checks.push({
      id: `door-${d.opening.id}`,
      label: doors.length > 1 ? `Door ${idx + 1}` : 'Room Door',
      category: 'door',
      status: doorStatus,
      currentDir: `${side} wall`,
      idealDir:
        room.type === 'bathroom' ? 'North / East / West wall' : 'North or East wall',
      tipEn: doorIdeal
        ? `Door on the ${side} wall encourages positive flow.`
        : `Door sits on the ${side} wall. Shifting it toward the North or East wall is preferred when possible.`,
      tipHinglish: doorIdeal
        ? `${side} wall par door positive energy ke liye accha hai.`
        : `Door ${side} wall par hai; agar possible ho to North ya East wall par shift karein.`,
    });
  });

  // Furniture inside this room
  const insideItems = project.furniture.filter((item) =>
    pointInPolygon({ x: item.x, y: item.y }, room.polygon)
  );
  const furnitureSummary: RoomVastuReport['furnitureSummary'] = [];

  for (const item of insideItems) {
    if (item.catalogId.startsWith('person-')) continue;
    const itemCheck = evaluateFurnitureVastu(item, project, room);
    const wallSide = getRoomWallSide({ x: item.x, y: item.y }, room, project);
    const sem = getFurnitureSemanticDirection(item, project);
    furnitureSummary.push({
      id: item.id,
      name: item.name,
      catalogId: item.catalogId,
      currentDir: `${sem.roleLabelEn}: ${sem.dir}`,
      wallSide,
      status: itemCheck?.status ?? 'neutral',
    });
    if (itemCheck) {
      checks.push({ ...itemCheck, itemId: item.id });
    }
  }

  // Compute score (0..100)
  const total = checks.reduce((acc, c) => {
    if (c.status === 'ideal') return acc + 100;
    if (c.status === 'neutral') return acc + 65;
    return acc + 30;
  }, 0);
  const score = Math.round(total / Math.max(1, checks.length));
  const status: VastuStatus =
    score >= 80 ? 'ideal' : score >= 55 ? 'neutral' : 'warning';

  const guides = getIdealGuideForRoom(room.type, plotFacing);

  const summaryEn =
    status === 'ideal'
      ? `Strong Vastu alignment (${score}/100) for ${room.name} in the ${compassZone} zone.`
      : status === 'neutral'
        ? `Balanced placement (${score}/100). Small furniture rotations can boost Vastu further.`
        : `Needs attention (${score}/100). Review the warnings below or ask AI Vastu Guru for remedies.`;

  const summaryHinglish =
    status === 'ideal'
      ? `${room.name} ka Vastu bahut shubh hai (${score}/100) — ${compassZone} zone perfect hai.`
      : status === 'neutral'
        ? `Theek-thaak Vastu (${score}/100). Thodi furniture rotation se aur behtar ho sakta hai.`
        : `Dhyan dene ki zaroorat hai (${score}/100). Neeche warnings dekhein ya AI Vastu Guru se upay poochein.`;

  return {
    roomId: room.id,
    roomName: room.name,
    roomType: room.type,
    plotFacing,
    plotFacingLabel,
    depthZone,
    depthRatio,
    compassZone,
    sanskritZone,
    score,
    status,
    checks,
    summaryEn,
    summaryHinglish,
    idealRoomZones: rule.ideal,
    idealItemsGuideEn: guides.en,
    idealItemsGuideHinglish: guides.hinglish,
    furnitureSummary,
    doorWalls,
  };
}
