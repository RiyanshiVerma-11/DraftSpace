import { FURNITURE_CATALOG, OPENING_CATALOG } from './furnitureCatalog.ts';
import { addWallWithMerge } from './wallOps.ts';
import { generateBoundaryWalls } from './plotGenerator.ts';
import { detectRooms, getRoomFill } from './roomDetector.ts';
import { fromMm, roundForUnit, toMm } from './units.ts';
import { createWallId } from './shapes.ts';
import { dist } from './geometry.ts';
import type {
  FacingDirection,
  FurnitureItem,
  Opening,
  OpeningType,
  Point2D,
  ProjectConfig,
  RoomType,
  UnitType,
  WallSegment,
} from '../types/floorplan.ts';

export interface ParsedFloorPlanPrompt {
  breadthMm: number;
  lengthMm: number;
  unit: UnitType;
  facing: FacingDirection;
  bhk: number;
  bathrooms: number;
  livingRooms: number;
  kitchens: number;
  openKitchen: boolean;
  carParking: boolean;
  diningArea: boolean;
  studyRoom: boolean;
  pujaRoom: boolean;
  balcony: boolean;
  staircase: boolean;
  vastuPriority: boolean;
  openCenterHall: boolean;
  autoExtendLength: boolean;
}

export interface AiRoomHint {
  x: number;
  y: number;
  name: string;
  type: RoomType;
}

export interface GeneratedFloorPlanResult {
  parsed: ParsedFloorPlanPrompt;
  summary: string;
  config: Partial<ProjectConfig>;
  walls: WallSegment[];
  openings: Opening[];
  furniture: FurnitureItem[];
  roomHints?: AiRoomHint[];
}

export interface AiFloorPlanBrief {
  breadthVal: number;
  lengthVal: number;
  unit: UnitType;
  facing: FacingDirection;
  bedrooms: number;
  bathrooms: number;
  livingRooms: number;
  kitchens: number;
  openKitchen: boolean;
  carParking: boolean;
  diningArea: boolean;
  studyRoom: boolean;
  pujaRoom: boolean;
  balcony: boolean;
  staircase: boolean;
  vastuPriority: boolean;
  openCenterHall: boolean;
  autoExtendLength: boolean;
  notes: string;
}

export function createDefaultAiBrief(
  baseConfig?: Partial<ProjectConfig>
): AiFloorPlanBrief {
  const unit: UnitType = baseConfig?.unit ?? 'ft';
  const breadthVal = baseConfig?.breadthMm
    ? roundForUnit(fromMm(baseConfig.breadthMm, unit), unit)
    : unit === 'm'
      ? 9
      : unit === 'cm'
        ? 900
        : 30;
  const lengthVal = baseConfig?.lengthMm
    ? roundForUnit(fromMm(baseConfig.lengthMm, unit), unit)
    : unit === 'm'
      ? 15
      : unit === 'cm'
        ? 1500
        : 50;
  return {
    breadthVal,
    lengthVal,
    unit,
    facing: baseConfig?.facing ?? 'west',
    bedrooms: 2,
    bathrooms: 2,
    livingRooms: 1,
    kitchens: 1,
    openKitchen: true,
    carParking: true,
    diningArea: true,
    studyRoom: false,
    pujaRoom: false,
    balcony: false,
    staircase: false,
    vastuPriority: true,
    openCenterHall: true,
    autoExtendLength: true,
    notes: '',
  };
}

export function briefFromPrompt(
  prompt: string,
  baseConfig?: Partial<ProjectConfig>
): AiFloorPlanBrief {
  const p = parseFloorPlanPrompt(prompt, baseConfig);
  const breadthVal = roundForUnit(fromMm(p.breadthMm, p.unit), p.unit);
  const lengthVal = roundForUnit(fromMm(p.lengthMm, p.unit), p.unit);
  return {
    breadthVal,
    lengthVal,
    unit: p.unit,
    facing: p.facing,
    bedrooms: p.bhk,
    bathrooms: p.bathrooms,
    livingRooms: p.livingRooms,
    kitchens: p.kitchens,
    openKitchen: p.openKitchen,
    carParking: p.carParking,
    diningArea: p.diningArea,
    studyRoom: p.studyRoom,
    pujaRoom: p.pujaRoom,
    balcony: p.balcony,
    staircase: p.staircase,
    vastuPriority: p.vastuPriority,
    openCenterHall: p.openCenterHall,
    autoExtendLength: p.autoExtendLength,
    notes: '',
  };
}

export function buildDetailedAiPrompt(brief: AiFloorPlanBrief): string {
  const extras: string[] = [];
  if (brief.kitchens > 0) {
    extras.push(
      brief.openKitchen
        ? `${brief.kitchens} open kitchen (virtual divider to living/dining)`
        : `${brief.kitchens} closed kitchen`
    );
  }
  if (brief.diningArea) extras.push('dedicated dining area');
  if (brief.carParking) extras.push('front car parking / porch');
  if (brief.studyRoom) extras.push('study / home office');
  if (brief.pujaRoom) extras.push('puja / prayer room');
  if (brief.balcony) extras.push('balcony / veranda');
  if (brief.staircase) extras.push('interior staircase (duplex ready)');
  if (brief.vastuPriority) extras.push('follow Vastu quadrant principles');
  if (brief.openCenterHall) {
    extras.push(
      'keep an open spacious central family/dining hall (compact side bathrooms <= 5 sq m, avoid cramped center walls)'
    );
  } else {
    extras.push('partitioned central rooms');
  }
  if (brief.autoExtendLength) {
    extras.push(
      'you may extend plot length (+10% to +25%) if tight for comfortable room & open hall sizes'
    );
  }

  const lines = [
    `${brief.breadthVal}x${brief.lengthVal} ${brief.unit} ${brief.facing}-facing plot.`,
    `Rooms required: ${brief.bedrooms} bedrooms (${brief.bedrooms}BHK), ${brief.livingRooms} drawing/living room${brief.livingRooms > 1 ? 's' : ''}, ${brief.bathrooms} bathroom${brief.bathrooms > 1 ? 's' : ''}.`,
    extras.length > 0 ? `Includes: ${extras.join(', ')}.` : '',
    brief.notes.trim() ? `Additional notes: ${brief.notes.trim()}` : '',
  ].filter(Boolean);

  return lines.join(' ');
}

function normalizePromptUnit(raw?: string): UnitType {
  const s = (raw ?? '').toLowerCase().trim();
  if (s.startsWith('m') && !s.startsWith('mm')) return 'm';
  if (s === 'mm') return 'mm';
  if (s === 'cm') return 'cm';
  if (s === 'in' || s.startsWith('inch')) return 'in';
  return 'ft';
}

export function parseFloorPlanPrompt(
  prompt: string,
  baseConfig?: Partial<ProjectConfig>
): ParsedFloorPlanPrompt {
  const lower = prompt.toLowerCase();

  // Extract dimensions e.g. "30x50 ft", "30 x 50 feet", "10x15 m", "9 by 12m"
  let unit: UnitType = baseConfig?.unit ?? 'ft';
  let breadthMm = baseConfig?.breadthMm ?? toMm(30, 'ft');
  let lengthMm = baseConfig?.lengthMm ?? toMm(50, 'ft');

  const dimMatch = lower.match(
    /(\d+(?:\.\d+)?)\s*(?:ft|feet|'|m|meter|meters|cm|mm|in)?\s*(?:x|×|by|\*)\s*(\d+(?:\.\d+)?)\s*(ft|feet|'|m|meters|meter|cm|mm|in|inches)?/i
  );
  if (dimMatch) {
    const n1 = parseFloat(dimMatch[1]);
    const n2 = parseFloat(dimMatch[2]);
    if (dimMatch[3]) {
      unit = normalizePromptUnit(dimMatch[3]);
    } else {
      const unitHint = lower.match(/\b(ft|feet|meters|meter|m|cm|mm)\b/);
      if (unitHint) unit = normalizePromptUnit(unitHint[1]);
    }
    if (Number.isFinite(n1) && Number.isFinite(n2) && n1 > 0 && n2 > 0) {
      breadthMm = Math.max(toMm(n1, unit), 3600);
      lengthMm = Math.max(toMm(n2, unit), 4800);
    }
  }

  let facing: FacingDirection = baseConfig?.facing ?? 'west';
  if (/\beast\b/.test(lower)) facing = 'east';
  else if (/\bwest\b/.test(lower)) facing = 'west';
  else if (/\bnorth\b/.test(lower)) facing = 'north';
  else if (/\bsouth\b/.test(lower)) facing = 'south';

  let bhk = 2;
  const bhkMatch = lower.match(/([1-5])\s*(?:bhk|bed|bedrooms?|br)\b/);
  if (bhkMatch) {
    bhk = Math.max(1, Math.min(5, Number(bhkMatch[1])));
  } else if (/\bstudio\b/.test(lower)) {
    bhk = 1;
  }

  let bathrooms = bhk;
  const bathMatch = lower.match(/([1-4])\s*(?:bath|bathrooms?|toilets?|wc)\b/);
  if (bathMatch) bathrooms = Math.max(1, Math.min(4, Number(bathMatch[1])));

  let livingRooms = 1;
  const livMatch = lower.match(/([1-2])\s*(?:drawing|living|hall)\b/);
  if (livMatch) livingRooms = Math.max(1, Math.min(2, Number(livMatch[1])));

  let kitchens = 1;
  const kitMatch = lower.match(/([0-2])\s*(?:open\s+|closed\s+)?kitchen/);
  if (kitMatch) kitchens = Math.max(0, Math.min(2, Number(kitMatch[1])));

  const openKitchen =
    /\bopen\s*kitchen\b|\bkitchen\s*island\b|\bamerican\s*kitchen\b/.test(lower);
  const carParking = /\b(?:car\s*)?parking\b|\bgarage\b|\bcarport\b|\bporch\b/.test(
    lower
  );
  const diningArea = /\bdining\b/.test(lower);
  const studyRoom = /\bstudy\b|\boffice\b|\bwork\s*room\b/.test(lower);
  const pujaRoom = /\bpuja\b|\bpooja\b|\bprayer\b/.test(lower);
  const balcony = /\bbalcony\b|\bveranda\b|\bdeck\b/.test(lower);
  const staircase = /\bstair(?:s|case)?\b|\bduplex\b/.test(lower);
  const vastuPriority = /\bvastu\b/.test(lower);
  const openCenterHall =
    !/\b(?:partitioned\s*central|closed\s*corridor|no\s*open\s*hall|small\s*middle\s*boxes)\b/.test(
      lower
    );
  const autoExtendLength =
    /\b(?:may\s*extend|auto-?extend|extend\s*(?:plot\s*)?length|adjust\s*length|increase\s*length|expand\s*length)\b/.test(
      lower
    );

  return {
    breadthMm,
    lengthMm,
    unit,
    facing,
    bhk,
    bathrooms,
    livingRooms,
    kitchens,
    openKitchen,
    carParking,
    diningArea,
    studyRoom,
    pujaRoom,
    balcony,
    staircase,
    vastuPriority,
    openCenterHall,
    autoExtendLength,
  };
}

function makeCatalogFurn(
  catalogId: string,
  x: number,
  y: number,
  rotationDeg = 0
): FurnitureItem | null {
  const cat = FURNITURE_CATALOG.find((c) => c.catalogId === catalogId);
  if (!cat) return null;
  return {
    id: createWallId('ai-furn'),
    catalogId: cat.catalogId,
    name: cat.name,
    category: cat.category,
    x: Math.round(x),
    y: Math.round(y),
    widthMm: cat.widthMm,
    depthMm: cat.depthMm,
    heightMm: cat.heightMm,
    rotationDeg,
  };
}

function findWallMatching(
  walls: WallSegment[],
  predicate: (w: WallSegment) => boolean
): WallSegment | undefined {
  return walls.find((w) => w.role !== 'divider' && predicate(w));
}

function addOpeningOnWall(
  openings: Opening[],
  wall: WallSegment | undefined,
  type: OpeningType,
  targetWorldPt: Point2D,
  defaultDoorHeightMm: number,
  customWidthMm?: number
): void {
  if (!wall) return;
  const len = dist(wall.start, wall.end);
  const entry = OPENING_CATALOG.find((o) => o.type === type) ?? OPENING_CATALOG[0];
  const desiredWidth = customWidthMm ?? entry.widthMm;
  const widthMm = Math.min(desiredWidth, Math.max(550, len - 220));
  if (len < widthMm + 140) return;

  const dx = wall.end.x - wall.start.x;
  const dy = wall.end.y - wall.start.y;
  const tRaw =
    ((targetWorldPt.x - wall.start.x) * dx +
      (targetWorldPt.y - wall.start.y) * dy) /
    (len * len);
  const halfRatio = (widthMm / 2 + 80) / len;
  const offsetRatio = Math.max(halfRatio, Math.min(1 - halfRatio, tRaw));
  const isDoor = !type.startsWith('window');

  openings.push({
    id: createWallId('ai-op'),
    wallId: wall.id,
    type,
    offsetRatio,
    widthMm,
    heightMm: isDoor ? defaultDoorHeightMm : entry.heightMm,
    sillHeightMm: entry.sillHeightMm,
    swingDirection: 'right',
    hingeSide: 'start',
  });
}

function roundExtendedLengthMm(minMm: number, unit: UnitType): number {
  const val = fromMm(minMm, unit);
  if (unit === 'm') return Math.round(toMm(Math.ceil(val * 2) / 2, 'm'));
  if (unit === 'ft') return Math.round(toMm(Math.ceil(val), 'ft'));
  return Math.ceil(minMm / 100) * 100;
}

/**
 * Deterministically compiles a natural-language architectural brief into an
 * inward-bounded DraftSpace floor plan with rooms, doors, windows, and furniture.
 */
export function generateFloorPlanFromPrompt(
  prompt: string,
  baseConfig?: Partial<ProjectConfig>
): GeneratedFloorPlanResult {
  const parsedRaw = parseFloorPlanPrompt(prompt, baseConfig);
  const W = parsedRaw.breadthMm;
  const minComfortLengthMm =
    (parsedRaw.carParking ? 4200 : 3500) +
    (parsedRaw.bhk >= 3 && W < 9000
      ? 6400
      : parsedRaw.openCenterHall
        ? 5000
        : 3900) +
    (parsedRaw.bhk >= 1 ? 3500 : 3000);

  let L = parsedRaw.lengthMm;
  let wasExtended = false;
  if (parsedRaw.autoExtendLength && L < minComfortLengthMm) {
    L = roundExtendedLengthMm(minComfortLengthMm, parsedRaw.unit);
    wasExtended = L > parsedRaw.lengthMm;
  }
  const parsed: ParsedFloorPlanPrompt = { ...parsedRaw, lengthMm: L };
  const bw = baseConfig?.boundaryWallWidthMm ?? 230;
  const iw = baseConfig?.innerWallWidthMm ?? 115;
  const wallH = baseConfig?.defaultWallHeightMm ?? 3000;
  const doorH = baseConfig?.defaultDoorHeightMm ?? 2133.6;

  const nextConfig: ProjectConfig = {
    unit: parsed.unit,
    useFeetInches: baseConfig?.useFeetInches ?? false,
    lengthMm: L,
    breadthMm: W,
    facing: parsed.facing,
    orientationMode: 'front-bottom', // Bottom edge = Front Road
    showSunlight: true,
    sunHour: baseConfig?.sunHour ?? 9.5,
    plotShape: Math.abs(W - L) < 50 ? 'square' : 'rectangle',
    lShapeCutout: baseConfig?.lShapeCutout ?? {
      widthMm: Math.round(W * 0.35),
      depthMm: Math.round(L * 0.35),
      corner: 'tr',
    },
    boundaryWallWidthMm: bw,
    innerWallWidthMm: iw,
    defaultWallHeightMm: wallH,
    defaultDoorHeightMm: doorH,
    ...(baseConfig?.boqRates ? { boqRates: baseConfig.boqRates } : {}),
  };

  let walls = generateBoundaryWalls(nextConfig, 'ai-bw');

  const pushWall = (
    p1: Point2D,
    p2: Point2D,
    role: 'interior' | 'divider' = 'interior'
  ) => {
    walls = addWallWithMerge(walls, {
      id: createWallId(role === 'divider' ? 'ai-div' : 'ai-iw'),
      start: { x: Math.round(p1.x), y: Math.round(p1.y) },
      end: { x: Math.round(p2.x), y: Math.round(p2.y) },
      thicknessMm: role === 'divider' ? 80 : iw,
      heightMm: wallH,
      role,
      alignment: 'center',
    });
  };

  // Horizontal structural zones from rear (y=0) to front road (y=L):
  // Band C (Rear): Main Bedrooms / Master Suite
  // Band B (Middle): Compact Service Wing (Baths <= 5 sq m + Kitchen) + WIDE Open Central Hall
  // Band A (Front near y=L): Drawing / Living Room + optional Car Parking Porch
  const frontDepth =
    L >= 15000
      ? parsed.carParking
        ? Math.round(Math.min(4800, Math.max(4100, L * 0.27)))
        : Math.round(Math.min(4400, Math.max(3600, L * 0.26)))
      : parsed.carParking
        ? Math.round(Math.max(3800, Math.min(L * 0.34, 4600)))
        : Math.round(Math.max(3300, Math.min(L * 0.32, 4100)));
  const yFrontSplit = Math.round(L - frontDepth);
  const yRearSplit =
    parsed.bhk === 1
      ? Math.round(Math.min(4200, Math.max(3300, L * 0.34)))
      : L >= 14500
        ? Math.round(Math.max(3600, Math.min(4350, L * 0.255)))
        : Math.round(Math.max(3200, Math.min(4000, L * 0.31)));

  const furniture: FurnitureItem[] = [];
  const roomHints: AiRoomHint[] = [];
  const intentionalDoors: Array<{
    axis: 'h' | 'v';
    coord: number;
    minSpan: number;
    maxSpan: number;
    target: Point2D;
    widthMm?: number;
  }> = [];
  const bathVentHints: Array<{ x: number; y: number; side: 'left' | 'right' }> = [];

  // 1) Front Zone (Drawing / Living + optional Car Parking at front-right)
  const parkingW = parsed.carParking
    ? Math.round(Math.max(2650, Math.min(W * 0.42, 3400)))
    : 0;
  const xPark = parsed.carParking ? Math.round(W - parkingW) : W;
  const livingCx = xPark / 2;
  const livingCy = (yFrontSplit + L) / 2;

  roomHints.push({
    x: livingCx,
    y: livingCy,
    name: 'Drawing / Living Room',
    type: 'living',
  });
  if (parsed.carParking) {
    roomHints.push({
      x: xPark + parkingW / 2,
      y: livingCy,
      name: 'Car Parking',
      type: 'garage',
    });
  }

  // Service wing width along left edge (shared by compact baths & kitchen so walls stay crisp)
  const serviceW = Math.round(
    Math.max(1950, Math.min(parsed.bhk === 1 ? 2250 : 2450, W * 0.32))
  );

  // Front partition: kitchen backing wall stays solid (0..serviceW), center hall opening
  // into Drawing Room uses open divider when openCenterHall is active, and parking wall is solid!
  if (parsed.bhk >= 2 && parsed.openCenterHall && xPark > serviceW + 1000) {
    pushWall({ x: 0, y: yFrontSplit }, { x: serviceW, y: yFrontSplit }, 'interior');
    pushWall({ x: serviceW, y: yFrontSplit }, { x: xPark, y: yFrontSplit }, 'divider');
    if (parsed.carParking) {
      pushWall({ x: xPark, y: yFrontSplit }, { x: W, y: yFrontSplit }, 'interior');
    }
  } else {
    pushWall({ x: 0, y: yFrontSplit }, { x: W, y: yFrontSplit }, 'interior');
    if (parsed.bhk === 1 || !parsed.openCenterHall) {
      intentionalDoors.push({
        axis: 'h',
        coord: yFrontSplit,
        minSpan: serviceW,
        maxSpan: xPark,
        target: { x: livingCx, y: yFrontSplit },
      });
    }
  }
  if (parsed.carParking) {
    pushWall({ x: xPark, y: yFrontSplit }, { x: xPark, y: L }, 'interior');
    // Internal entry door from Car Parking porch into Drawing Room
    if (frontDepth >= 3400) {
      intentionalDoors.push({
        axis: 'v',
        coord: xPark,
        minSpan: yFrontSplit,
        maxSpan: L,
        target: { x: xPark, y: yFrontSplit + frontDepth * 0.32 },
        widthMm: 850,
      });
    }
  }

  // Front Living / Drawing Furniture (centered comfortably away from divider/front door)
  if (xPark >= 3200) {
    const sofa = makeCatalogFurn('sofa-3seat', livingCx - 100, livingCy + 350, 180);
    if (sofa) furniture.push(sofa);
    const coffee = makeCatalogFurn('coffee-table', livingCx - 100, livingCy - 450, 0);
    if (coffee) furniture.push(coffee);
  }
  if (frontDepth >= 3400 && xPark >= 3200) {
    const tv = makeCatalogFurn('tv-console', bw + 420, livingCy, 90);
    if (tv) furniture.push(tv);
  }

  const midHeight = yFrontSplit - yRearSplit;

  if (parsed.bhk === 1) {
    // 1BHK: Rear split into Spacious Bedroom 1 + Compact Bathroom (~4 sq m) + Study/Dressing nook
    const bathW = Math.round(Math.max(1850, Math.min(2200, W * 0.3)));
    const xBed = W - bathW;
    const bathH = Math.round(Math.min(2300, Math.max(1850, yRearSplit * 0.56)));

    pushWall({ x: 0, y: yRearSplit }, { x: W, y: yRearSplit });
    pushWall({ x: xBed, y: 0 }, { x: xBed, y: yRearSplit });
    if (yRearSplit - bathH >= 1300) {
      pushWall({ x: xBed, y: bathH }, { x: W, y: bathH });
      intentionalDoors.push({
        axis: 'v',
        coord: xBed,
        minSpan: 0,
        maxSpan: bathH,
        target: { x: xBed, y: bathH / 2 },
        widthMm: 762,
      });
      roomHints.push({
        x: xBed + bathW / 2,
        y: bathH / 2,
        name: 'Bathroom 1',
        type: 'bathroom',
      });
      roomHints.push({
        x: xBed + bathW / 2,
        y: (bathH + yRearSplit) / 2,
        name: 'Dressing / Utility',
        type: 'hallway',
      });
    } else {
      intentionalDoors.push({
        axis: 'v',
        coord: xBed,
        minSpan: 0,
        maxSpan: yRearSplit,
        target: { x: xBed, y: yRearSplit * 0.45 },
        widthMm: 762,
      });
      roomHints.push({
        x: xBed + bathW / 2,
        y: yRearSplit / 2,
        name: 'Bathroom 1',
        type: 'bathroom',
      });
    }
    bathVentHints.push({ x: W, y: bathH / 2, side: 'right' });

    // Door from middle hall into Bedroom 1
    intentionalDoors.push({
      axis: 'h',
      coord: yRearSplit,
      minSpan: 0,
      maxSpan: xBed,
      target: { x: xBed * 0.58, y: yRearSplit },
    });

    // Kitchen along left mid wing opening right into Dining / Family Hall
    if (midHeight >= 2600 && parsed.kitchens > 0) {
      pushWall(
        { x: serviceW, y: yRearSplit },
        { x: serviceW, y: yFrontSplit },
        parsed.openKitchen ? 'divider' : 'interior'
      );
      if (!parsed.openKitchen) {
        intentionalDoors.push({
          axis: 'v',
          coord: serviceW,
          minSpan: yRearSplit,
          maxSpan: yFrontSplit,
          target: { x: serviceW, y: yRearSplit + midHeight / 2 },
        });
      }
      roomHints.push({
        x: serviceW / 2,
        y: yRearSplit + midHeight / 2,
        name: parsed.openKitchen ? 'Open Kitchen' : 'Kitchen',
        type: 'kitchen',
      });
      roomHints.push({
        x: (serviceW + W) / 2,
        y: yRearSplit + midHeight / 2,
        name: parsed.diningArea ? 'Dining & Family Hall' : 'Family Hall',
        type: 'dining',
      });

      const counter = makeCatalogFurn(
        'kitchen-counter',
        bw + 340,
        yRearSplit + midHeight * 0.48,
        90
      );
      if (counter && midHeight >= 2700) furniture.push(counter);
      if (parsed.openKitchen && serviceW >= 2200 && midHeight >= 2800) {
        const slabW = Math.min(1829, Math.max(1100, midHeight - 1300));
        const openSlab = makeCatalogFurn(
          'kitchen-open-slab',
          serviceW - 420,
          yRearSplit + slabW / 2 + 200,
          270
        );
        if (openSlab) {
          openSlab.widthMm = slabW;
          furniture.push(openSlab);
        }
      }
      const dining = makeCatalogFurn(
        'dining-4',
        serviceW + (W - serviceW) * 0.52,
        yRearSplit + midHeight * 0.5,
        0
      );
      if (dining && W - serviceW >= 2400) furniture.push(dining);
    }

    const bed1 = makeCatalogFurn('bed-queen', xBed * 0.46, 1280, 0);
    if (bed1) furniture.push(bed1);
    const ward1 = makeCatalogFurn('wardrobe', bw + 400, yRearSplit - 1050, 90);
    if (ward1 && yRearSplit >= 3400) furniture.push(ward1);

    const toilet = makeCatalogFurn('toilet', W - bw - 380, 560, 270);
    const sink = makeCatalogFurn('vanity-sink', W - bw - 320, Math.min(bathH - 420, 1500), 270);
    if (toilet) furniture.push(toilet);
    if (sink) furniture.push(sink);

    roomHints.push({ x: xBed / 2, y: yRearSplit / 2, name: 'Bedroom 1', type: 'bedroom' });
  } else {
    // 2BHK / 3BHK / 4BHK
    pushWall({ x: 0, y: yRearSplit }, { x: W, y: yRearSplit });

    // Rear bedroom layout: Master (left) + Bedroom 2 (right), or 3 across on very wide 4BHK
    const xMasterSplit =
      parsed.bhk >= 4 && W >= 10500
        ? Math.round(W * 0.36)
        : Math.round(
            Math.min(
              W - 2600,
              Math.max(W * 0.5, serviceW + 1180)
            )
          );
    pushWall({ x: xMasterSplit, y: 0 }, { x: xMasterSplit, y: yRearSplit });

    let xBed2RightSplit = W;
    if (parsed.bhk >= 4 && W >= 10500) {
      xBed2RightSplit = Math.round(W * 0.68);
      pushWall({ x: xBed2RightSplit, y: 0 }, { x: xBed2RightSplit, y: yRearSplit });
    }

    // Master & Bedroom 2 furniture (headboards against top rear wall, clean side clearance)
    const masterId = xMasterSplit >= 3900 ? 'bed-king' : 'bed-queen';
    const bed1 = makeCatalogFurn(masterId, Math.max(bw + 1000, xMasterSplit * 0.48), bw + 1120, 0);
    if (bed1) furniture.push(bed1);
    if (yRearSplit >= 3600) {
      const ward = makeCatalogFurn('wardrobe', bw + 380, yRearSplit - 1020, 90);
      if (ward) furniture.push(ward);
    }

    const bed2Center = (xMasterSplit + xBed2RightSplit) / 2;
    const bed2 = makeCatalogFurn('bed-queen', bed2Center, bw + 1120, 0);
    if (bed2) furniture.push(bed2);

    if (xBed2RightSplit < W) {
      const bed4 = makeCatalogFurn('bed-single', (xBed2RightSplit + W) / 2, bw + 1080, 0);
      if (bed4) furniture.push(bed4);
    }

    // Left Service Wing (Compact Baths <= 5 sq m + Open Kitchen)
    const bathD = Math.round(Math.max(1950, Math.min(2250, midHeight * 0.275)));
    const wantSecondBath = parsed.bathrooms >= 2;
    const stackTwoBathsOnLeft =
      wantSecondBath && midHeight >= bathD * 2 + (parsed.kitchens > 0 ? 2700 : 1200);
    const hasPujaNiche =
      parsed.pujaRoom &&
      midHeight >= bathD * (stackTwoBathsOnLeft ? 2 : 1) + 4300;

    // Continuous left service wing vertical spine
    const needKitchenBelowBaths = parsed.kitchens > 0;
    const yBath1End = Math.round(yRearSplit + bathD);
    const yBath2End = stackTwoBathsOnLeft ? Math.round(yBath1End + bathD) : yBath1End;
    const yPujaEnd = hasPujaNiche ? Math.round(yBath2End + 1450) : yBath2End;
    const yKitchenStart = yPujaEnd;

    // Vertical wall for Baths (solid) and Kitchen (divider if openKitchen, else solid)
    pushWall({ x: serviceW, y: yRearSplit }, { x: serviceW, y: yPujaEnd }, 'interior');
    if (needKitchenBelowBaths && yFrontSplit > yKitchenStart + 800) {
      pushWall(
        { x: serviceW, y: yKitchenStart },
        { x: serviceW, y: yFrontSplit },
        parsed.openKitchen ? 'divider' : 'interior'
      );
      if (!parsed.openKitchen) {
        intentionalDoors.push({
          axis: 'v',
          coord: serviceW,
          minSpan: yKitchenStart,
          maxSpan: yFrontSplit,
          target: { x: serviceW, y: (yKitchenStart + yFrontSplit) / 2 },
        });
      }
    }

    // Bath 1 horizontal divider (enclosed compact wet room)
    pushWall({ x: 0, y: yBath1End }, { x: serviceW, y: yBath1End }, 'interior');
    roomHints.push({
      x: serviceW / 2,
      y: (yRearSplit + yBath1End) / 2,
      name: 'Attached Bath',
      type: 'bathroom',
    });
    // Attached Bath 1 door opens straight from Master Bedroom on top!
    intentionalDoors.push({
      axis: 'h',
      coord: yRearSplit,
      minSpan: 0,
      maxSpan: serviceW,
      target: { x: serviceW * 0.52, y: yRearSplit },
      widthMm: 762,
    });
    bathVentHints.push({ x: 0, y: (yRearSplit + yBath1End) / 2, side: 'left' });

    const toilet1 = makeCatalogFurn('toilet', bw + 400, yRearSplit + 560, 90);
    const sink1 = makeCatalogFurn('vanity-sink', bw + 340, yBath1End - 480, 90);
    if (toilet1) furniture.push(toilet1);
    if (sink1) furniture.push(sink1);

    // Master Bedroom main door into Central Hall (clear right of Bath 1!)
    intentionalDoors.push({
      axis: 'h',
      coord: yRearSplit,
      minSpan: serviceW,
      maxSpan: xMasterSplit,
      target: { x: (serviceW + xMasterSplit) / 2, y: yRearSplit },
      widthMm: 850,
    });

    // Optional Right-Mid Room (Bedroom 3 or Study) when needed
    const hasMidRightRoom = parsed.bhk >= 3 || parsed.studyRoom;
    const rightRoomW = hasMidRightRoom
      ? Math.round(Math.max(2550, Math.min(3400, W * 0.36)))
      : 0;
    const xRightMid = hasMidRightRoom ? Math.round(W - rightRoomW) : W;
    const midRightEndY =
      hasMidRightRoom && midHeight >= 5600
        ? Math.round(yRearSplit + Math.min(3600, Math.max(3000, midHeight * 0.46)))
        : yFrontSplit;

    let bath2CornerW = 0;
    let bath2CornerD = 0;

    if (stackTwoBathsOnLeft) {
      pushWall({ x: 0, y: yBath2End }, { x: serviceW, y: yBath2End }, 'interior');
      roomHints.push({
        x: serviceW / 2,
        y: (yBath1End + yBath2End) / 2,
        name: 'Common Bath',
        type: 'bathroom',
      });
      // Common Bath 2 opens RIGHT into Central Family Hall (zero door to Bath 1!)
      intentionalDoors.push({
        axis: 'v',
        coord: serviceW,
        minSpan: yBath1End,
        maxSpan: yBath2End,
        target: { x: serviceW, y: (yBath1End + yBath2End) / 2 },
        widthMm: 762,
      });
      bathVentHints.push({ x: 0, y: (yBath1End + yBath2End) / 2, side: 'left' });

      const toilet2 = makeCatalogFurn('toilet', bw + 400, yBath1End + 560, 90);
      const sink2 = makeCatalogFurn('vanity-sink', bw + 340, yBath2End - 480, 90);
      if (toilet2) furniture.push(toilet2);
      if (sink2) furniture.push(sink2);
    } else if (wantSecondBath && !hasMidRightRoom && midHeight >= 3200) {
      // Short plot fallback: tuck compact Bath 2 cleanly in top-right mid corner
      bath2CornerW = Math.round(Math.max(1750, Math.min(2050, (W - serviceW) * 0.34)));
      bath2CornerD = Math.round(Math.max(1900, Math.min(2150, midHeight * 0.44)));
      const xB2 = Math.round(W - bath2CornerW);
      const yB2 = Math.round(yRearSplit + bath2CornerD);
      pushWall({ x: xB2, y: yRearSplit }, { x: xB2, y: yB2 }, 'interior');
      pushWall({ x: xB2, y: yB2 }, { x: W, y: yB2 }, 'interior');
      roomHints.push({
        x: xB2 + bath2CornerW / 2,
        y: yRearSplit + bath2CornerD / 2,
        name: 'Common Bath',
        type: 'bathroom',
      });
      intentionalDoors.push({
        axis: 'v',
        coord: xB2,
        minSpan: yRearSplit,
        maxSpan: yB2,
        target: { x: xB2, y: yRearSplit + bath2CornerD / 2 },
        widthMm: 762,
      });
      bathVentHints.push({ x: W, y: yRearSplit + bath2CornerD / 2, side: 'right' });

      const toilet2 = makeCatalogFurn('toilet', W - bw - 400, yRearSplit + 560, 270);
      const sink2 = makeCatalogFurn('vanity-sink', W - bw - 340, yB2 - 480, 270);
      if (toilet2) furniture.push(toilet2);
      if (sink2) furniture.push(sink2);
    }

    // Bedroom 2 door into Central Hall (avoid top-right Bath 2 if tucked there!)
    const bed2DoorMaxX = bath2CornerW > 0 ? W - bath2CornerW : xBed2RightSplit;
    intentionalDoors.push({
      axis: 'h',
      coord: yRearSplit,
      minSpan: xMasterSplit,
      maxSpan: Math.max(xMasterSplit + 1200, bed2DoorMaxX),
      target: { x: (xMasterSplit + bed2DoorMaxX) * 0.5, y: yRearSplit },
      widthMm: 914.4,
    });

    if (hasPujaNiche) {
      pushWall({ x: 0, y: yPujaEnd }, { x: serviceW, y: yPujaEnd }, 'interior');
      roomHints.push({
        x: serviceW / 2,
        y: (yBath2End + yPujaEnd) / 2,
        name: 'Puja Room',
        type: 'custom',
      });
      intentionalDoors.push({
        axis: 'v',
        coord: serviceW,
        minSpan: yBath2End,
        maxSpan: yPujaEnd,
        target: { x: serviceW, y: (yBath2End + yPujaEnd) / 2 },
        widthMm: 762,
      });
      const mandir = makeCatalogFurn(
        'puja-temple-compact',
        bw + 340,
        (yBath2End + yPujaEnd) / 2,
        270
      );
      if (mandir) furniture.push(mandir);
    }

    // Kitchen fixtures cleanly tucked vertically along left wall inside Kitchen zone
    if (needKitchenBelowBaths && yFrontSplit - yKitchenStart >= 2200) {
      roomHints.push({
        x: serviceW / 2,
        y: (yKitchenStart + yFrontSplit) / 2,
        name: parsed.openKitchen ? 'Open Kitchen' : 'Kitchen',
        type: 'kitchen',
      });
      const kSpan = yFrontSplit - yKitchenStart;
      if (kSpan >= 2850) {
        const counter = makeCatalogFurn(
          'kitchen-counter',
          bw + 340,
          yKitchenStart + 1320,
          90
        );
        const fridge = makeCatalogFurn(
          'fridge',
          bw + 420,
          yFrontSplit - 500,
          90
        );
        if (counter) furniture.push(counter);
        if (fridge && kSpan >= 3650) furniture.push(fridge);
        if (parsed.openKitchen && serviceW >= 2300 && kSpan >= 2900) {
          const slabW = Math.min(1829, Math.max(1100, kSpan - 1300));
          const openSlab = makeCatalogFurn(
            'kitchen-open-slab',
            serviceW - 420,
            yKitchenStart + slabW / 2 + 200,
            270
          );
          if (openSlab) {
            openSlab.widthMm = slabW;
            furniture.push(openSlab);
          }
        }
      } else {
        const hob = makeCatalogFurn(
          'stove-hob',
          bw + 340,
          (yKitchenStart + yFrontSplit) / 2,
          90
        );
        if (hob) furniture.push(hob);
      }
    }

    // Mid-Right Bedroom 3 / Study (leaves central corridor & lower open hall roomy!)
    if (hasMidRightRoom && xRightMid > serviceW + 1700) {
      pushWall({ x: xRightMid, y: yRearSplit }, { x: xRightMid, y: midRightEndY }, 'interior');
      if (midRightEndY < yFrontSplit - 300) {
        pushWall({ x: xRightMid, y: midRightEndY }, { x: W, y: midRightEndY }, 'interior');
      }
      const rm3Name =
        parsed.bhk >= 3
          ? xBed2RightSplit < W
            ? 'Bedroom 4'
            : 'Bedroom 3'
          : 'Study Room';
      roomHints.push({
        x: (xRightMid + W) / 2,
        y: (yRearSplit + midRightEndY) / 2,
        name: rm3Name,
        type: parsed.bhk >= 3 ? 'bedroom' : 'study',
      });
      intentionalDoors.push({
        axis: 'v',
        coord: xRightMid,
        minSpan: yRearSplit,
        maxSpan: midRightEndY,
        target: { x: xRightMid, y: midRightEndY - 950 },
        widthMm: 860,
      });
      const r3Furn = makeCatalogFurn(
        parsed.bhk >= 3 ? 'bed-single' : 'study-desk',
        W - bw - (parsed.bhk >= 3 ? 650 : 520),
        yRearSplit + (midRightEndY - yRearSplit) * 0.45,
        parsed.bhk >= 3 ? 90 : 270
      );
      if (r3Furn) furniture.push(r3Furn);
    }

    // Central Open Dining & Family Hall ("beech mein khula space")
    const centralSpanRight =
      hasMidRightRoom && midRightEndY >= yFrontSplit - 300 ? xRightMid : W;
    const hallCx =
      hasMidRightRoom && midRightEndY < yFrontSplit - 300
        ? (serviceW + W) * 0.48
        : (serviceW + centralSpanRight) / 2;
    const hallCy =
      hasMidRightRoom && midRightEndY < yFrontSplit - 300
        ? (midRightEndY + yFrontSplit) / 2
        : yRearSplit + midHeight * 0.56;

    roomHints.push({
      x: hallCx,
      y: hallCy,
      name: parsed.diningArea ? 'Central Dining & Family Hall' : 'Central Family Hall',
      type: 'dining',
    });

    if (centralSpanRight - serviceW >= 2400 || midHeight >= 4500) {
      const dining = makeCatalogFurn(
        W >= 9500 ? 'dining-6' : 'dining-4',
        serviceW + Math.min(1850, (centralSpanRight - serviceW) * 0.46),
        yKitchenStart + Math.min(1750, Math.max(950, (yFrontSplit - yKitchenStart) * 0.48)),
        0
      );
      if (dining) furniture.push(dining);
    }

    roomHints.push({
      x: xMasterSplit / 2,
      y: yRearSplit / 2,
      name: 'Master Bedroom',
      type: 'bedroom',
    });
    roomHints.push({
      x: (xMasterSplit + xBed2RightSplit) / 2,
      y: yRearSplit / 2,
      name: 'Bedroom 2',
      type: 'bedroom',
    });
    if (xBed2RightSplit < W) {
      roomHints.push({
        x: (xBed2RightSplit + W) / 2,
        y: yRearSplit / 2,
        name: 'Bedroom 3',
        type: 'bedroom',
      });
    }
  }

  // Optional Staircase along rear of parking or open central hall edge without blocking walkways
  if (parsed.staircase && frontDepth >= 3400) {
    const stairX = parsed.carParking ? Math.max(bw + 700, serviceW + 650) : W - bw - 700;
    const stairY = parsed.carParking ? yFrontSplit - 1700 : yFrontSplit + frontDepth * 0.5;
    const stair = makeCatalogFurn('stairs-straight', stairX, stairY, 0);
    if (stair && W - serviceW >= 3200) furniture.push(stair);
  }

  // 3) Place Doors & Windows cleanly using explicit architectural targets
  const openings: Opening[] = [];

  // Front Entrance Main Door into Drawing / Living room
  const frontWall = findWallMatching(
    walls,
    (w) =>
      Math.abs(w.start.y - L) < 20 &&
      Math.abs(w.end.y - L) < 20 &&
      Math.min(w.start.x, w.end.x) < livingCx &&
      Math.max(w.start.x, w.end.x) > livingCx
  );
  addOpeningOnWall(openings, frontWall, 'door-main', { x: livingCx, y: L }, doorH);

  // Explicit Interior Doors (no doors between adjacent bathrooms or adjacent bedrooms!)
  for (const dSpec of intentionalDoors) {
    const hostWall = findWallMatching(walls, (w) => {
      if (w.role !== 'interior') return false;
      if (dSpec.axis === 'h') {
        const wMinX = Math.min(w.start.x, w.end.x);
        const wMaxX = Math.max(w.start.x, w.end.x);
        return (
          Math.abs(w.start.y - dSpec.coord) < 25 &&
          Math.abs(w.end.y - dSpec.coord) < 25 &&
          wMaxX > dSpec.minSpan + 200 &&
          wMinX < dSpec.maxSpan - 200 &&
          wMaxX - wMinX >= 850
        );
      } else {
        const wMinY = Math.min(w.start.y, w.end.y);
        const wMaxY = Math.max(w.start.y, w.end.y);
        return (
          Math.abs(w.start.x - dSpec.coord) < 25 &&
          Math.abs(w.end.x - dSpec.coord) < 25 &&
          wMaxY > dSpec.minSpan + 200 &&
          wMinY < dSpec.maxSpan - 200 &&
          wMaxY - wMinY >= 850
        );
      }
    });
    addOpeningOnWall(openings, hostWall, 'door-single', dSpec.target, doorH, dSpec.widthMm);
  }

  // Exterior Windows & Bathroom Ventilators
  for (const w of walls) {
    if (w.role !== 'boundary') continue;
    const len = dist(w.start, w.end);
    if (len < 1300) continue;
    const mid = { x: (w.start.x + w.end.x) / 2, y: (w.start.y + w.end.y) / 2 };
    const isBottom = Math.abs(w.start.y - L) < 25 && Math.abs(w.end.y - L) < 25;
    const isTop = Math.abs(w.start.y) < 25 && Math.abs(w.end.y) < 25;
    if (isBottom) {
      if (len > 3400 && !parsed.carParking) {
        addOpeningOnWall(openings, w, 'window-wide', { x: W * 0.25, y: L }, doorH);
      }
      continue;
    }
    if (isTop) {
      addOpeningOnWall(openings, w, 'window-wide', mid, doorH);
      continue;
    }

    // Check if this exterior side wall segment sits beside a compact bathroom
    const matchingVent = bathVentHints.find((vh) => {
      const sideMatch =
        vh.side === 'left'
          ? Math.abs(w.start.x) < 25 && Math.abs(w.end.x) < 25
          : Math.abs(w.start.x - W) < 25 && Math.abs(w.end.x - W) < 25;
      if (!sideMatch) return false;
      const minY = Math.min(w.start.y, w.end.y);
      const maxY = Math.max(w.start.y, w.end.y);
      return vh.y >= minY + 250 && vh.y <= maxY - 250;
    });
    if (matchingVent) {
      addOpeningOnWall(
        openings,
        w,
        'window-vent',
        { x: matchingVent.x, y: matchingVent.y },
        doorH
      );
    } else if (len >= 1600) {
      addOpeningOnWall(openings, w, 'window-standard', mid, doorH);
    }
  }

  detectRooms(walls, []);

  const features: string[] = [`${parsed.bhk}BHK`];
  if (parsed.openKitchen) features.push('Open Kitchen');
  if (parsed.openCenterHall) features.push('Open Center Hall');
  if (parsed.carParking) features.push('Car Parking');
  if (parsed.studyRoom) features.push('Study');
  if (parsed.balcony) features.push('Balcony');
  if (parsed.pujaRoom) features.push('Puja');
  if (parsed.staircase) features.push('Stairs');
  if (wasExtended) {
    features.push(
      `Length Adjusted (${roundForUnit(fromMm(parsedRaw.lengthMm, parsed.unit), parsed.unit)}→${roundForUnit(fromMm(L, parsed.unit), parsed.unit)} ${parsed.unit})`
    );
  }

  return {
    parsed,
    summary: `${roundForUnit(fromMm(parsed.breadthMm, parsed.unit), parsed.unit)}×${roundForUnit(fromMm(parsed.lengthMm, parsed.unit), parsed.unit)} ${parsed.unit} · ${parsed.facing.toUpperCase()} facing · ${features.join(' · ')}`,
    config: nextConfig,
    walls,
    openings,
    furniture,
    roomHints,
  };
}

export interface RemoteLayoutSpecInput {
  name?: string;
  unit?: UnitType;
  breadthVal?: number;
  lengthVal?: number;
  facing?: FacingDirection;
  splits: Array<{
    axis: 'h' | 'v';
    posRatio: number;
    startRatio: number;
    endRatio: number;
    role?: 'interior' | 'divider';
  }>;
  rooms: Array<{
    name: string;
    type: string;
    xRatio: number;
    yRatio: number;
  }>;
  furniture: Array<{
    catalogId: string;
    xRatio: number;
    yRatio: number;
    rotationDeg?: number;
  }>;
}

const VALID_ROOM_TYPES = new Set([
  'living',
  'bedroom',
  'kitchen',
  'bathroom',
  'dining',
  'balcony',
  'hallway',
  'study',
  'garage',
  'custom',
]);

/**
 * Compiles structured LLM architectural splits/rooms/furniture safely into
 * watertight DraftSpace walls, openings, rooms, and catalog furniture.
 */
export function compileAiLayoutSpec(
  spec: RemoteLayoutSpecInput,
  fallbackPrompt: string,
  baseConfig?: Partial<ProjectConfig>
): GeneratedFloorPlanResult & {
  roomsTagged: Array<{
    id: string;
    name: string;
    type: import('../types/floorplan.ts').RoomType;
  }>;
} {
  const parsed = parseFloorPlanPrompt(fallbackPrompt, baseConfig);
  const unit: UnitType = spec.unit ?? parsed.unit;
  const breadthMm =
    spec.breadthVal && spec.breadthVal > 0
      ? Math.max(toMm(spec.breadthVal, unit), 3600)
      : parsed.breadthMm;
  const rawLengthMm =
    spec.lengthVal && spec.lengthVal > 0
      ? Math.max(toMm(spec.lengthVal, unit), 4800)
      : parsed.lengthMm;
  const lengthMm = parsed.autoExtendLength
    ? Math.min(rawLengthMm, Math.round(parsed.lengthMm * 1.45))
    : parsed.lengthMm;
  const facing: FacingDirection = spec.facing ?? parsed.facing;

  const bw = baseConfig?.boundaryWallWidthMm ?? 230;
  const iw = baseConfig?.innerWallWidthMm ?? 115;
  const wallH = baseConfig?.defaultWallHeightMm ?? 3000;
  const doorH = baseConfig?.defaultDoorHeightMm ?? 2133.6;

  const nextConfig: ProjectConfig = {
    unit,
    useFeetInches: baseConfig?.useFeetInches ?? false,
    lengthMm,
    breadthMm,
    facing,
    orientationMode: 'front-bottom',
    showSunlight: true,
    sunHour: baseConfig?.sunHour ?? 9.5,
    plotShape: Math.abs(breadthMm - lengthMm) < 50 ? 'square' : 'rectangle',
    lShapeCutout: baseConfig?.lShapeCutout ?? {
      widthMm: Math.round(breadthMm * 0.35),
      depthMm: Math.round(lengthMm * 0.35),
      corner: 'tr',
    },
    boundaryWallWidthMm: bw,
    innerWallWidthMm: iw,
    defaultWallHeightMm: wallH,
    defaultDoorHeightMm: doorH,
    ...(baseConfig?.boqRates ? { boqRates: baseConfig.boqRates } : {}),
  };

  let walls = generateBoundaryWalls(nextConfig, 'ai-bw');

  // Collect candidate orthogonal anchors to snap near-miss T-junction endpoints cleanly
  const xAnchors = [0, 1];
  const yAnchors = [0, 1];
  for (const s of spec.splits ?? []) {
    const pos = Math.max(0.08, Math.min(0.92, Number(s.posRatio) || 0.5));
    if (s.axis === 'v') xAnchors.push(pos);
    else yAnchors.push(pos);
  }
  const snapCoord = (v: number, anchors: number[]): number => {
    const cl = Math.max(0, Math.min(1, v));
    for (const a of anchors) {
      if (Math.abs(cl - a) <= 0.03) return a;
    }
    return cl;
  };

  for (const s of spec.splits ?? []) {
    const pos = Math.max(0.08, Math.min(0.92, Number(s.posRatio) || 0.5));
    const role = s.role === 'divider' ? 'divider' : 'interior';
    if (s.axis === 'h') {
      const a0 = snapCoord(Number(s.startRatio) || 0, xAnchors);
      const a1 = snapCoord(Number(s.endRatio) || 1, xAnchors);
      if (Math.abs(a1 - a0) < 0.08) continue;
      walls = addWallWithMerge(walls, {
        id: createWallId(role === 'divider' ? 'ai-div' : 'ai-iw'),
        start: { x: Math.round(a0 * breadthMm), y: Math.round(pos * lengthMm) },
        end: { x: Math.round(a1 * breadthMm), y: Math.round(pos * lengthMm) },
        thicknessMm: role === 'divider' ? 80 : iw,
        heightMm: wallH,
        role,
        alignment: 'center',
      });
    } else {
      const a0 = snapCoord(Number(s.startRatio) || 0, yAnchors);
      const a1 = snapCoord(Number(s.endRatio) || 1, yAnchors);
      if (Math.abs(a1 - a0) < 0.08) continue;
      walls = addWallWithMerge(walls, {
        id: createWallId(role === 'divider' ? 'ai-div' : 'ai-iw'),
        start: { x: Math.round(pos * breadthMm), y: Math.round(a0 * lengthMm) },
        end: { x: Math.round(pos * breadthMm), y: Math.round(a1 * lengthMm) },
        thicknessMm: role === 'divider' ? 80 : iw,
        heightMm: wallH,
        role,
        alignment: 'center',
      });
    }
  }

  const detected = detectRooms(walls, []);
  const roomsTagged: Array<{
    id: string;
    name: string;
    type: import('../types/floorplan.ts').RoomType;
  }> = [];

  for (const r of detected) {
    let bestLabel: RemoteLayoutSpecInput['rooms'][number] | null = null;
    let bestD = Infinity;
    for (const lr of spec.rooms ?? []) {
      const d = dist(r.center, {
        x: (Number(lr.xRatio) || 0.5) * breadthMm,
        y: (Number(lr.yRatio) || 0.5) * lengthMm,
      });
      if (d < bestD) {
        bestD = d;
        bestLabel = lr;
      }
    }
    if (bestLabel && bestD < Math.max(breadthMm, lengthMm) * 0.35) {
      const normType = (VALID_ROOM_TYPES.has(bestLabel.type)
        ? bestLabel.type
        : 'custom') as import('../types/floorplan.ts').RoomType;
      r.name = bestLabel.name;
      r.type = normType;
      r.fill = getRoomFill(normType);
      roomsTagged.push({ id: r.id, name: r.name, type: r.type });
    }
  }

  // Architectural Sanity Quality Gate on remote LLM layout:
  // Rejects unrealistic >7.5 sq m bathrooms, cramped bedrooms on spacious plots, or missing open center hall.
  const plotAreaSqM = (breadthMm * lengthMm) / 1_000_000;
  const maxBedSqM = detected
    .filter((r) => r.type === 'bedroom')
    .reduce((m, r) => Math.max(m, r.areaSqMm / 1_000_000), 0);
  const badBathroom = detected.some((r) => {
    if (r.type !== 'bathroom') return false;
    const sqm = r.areaSqMm / 1_000_000;
    return sqm > 7.5 || (maxBedSqM > 0 && sqm > maxBedSqM * 0.85);
  });
  const crampedBedroom =
    plotAreaSqM >= 65 &&
    detected.some((r) => r.type === 'bedroom' && r.areaSqMm / 1_000_000 < 6.5);
  const maxCommonSqM = detected
    .filter((r) => r.type === 'living' || r.type === 'dining' || r.type === 'hallway')
    .reduce((m, r) => Math.max(m, r.areaSqMm / 1_000_000), 0);
  const largestUntaggedSqM = detected.reduce(
    (m, r) => Math.max(m, r.areaSqMm / 1_000_000),
    0
  );
  const missingOpenCenter =
    parsed.openCenterHall &&
    plotAreaSqM >= 80 &&
    detected.length >= 6 &&
    maxCommonSqM < 11 &&
    largestUntaggedSqM < 13;

  if (badBathroom || crampedBedroom || missingOpenCenter || detected.length < 3) {
    const localPlan = generateFloorPlanFromPrompt(fallbackPrompt, baseConfig);
    return {
      ...localPlan,
      roomsTagged: [],
    };
  }

  const pointInPoly = (pt: Point2D, poly: Point2D[]) => {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i].x;
      const yi = poly[i].y;
      const xj = poly[j].x;
      const yj = poly[j].y;
      if (yi > pt.y !== yj > pt.y && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-9) + xi) {
        inside = !inside;
      }
    }
    return inside;
  };

  const findRoomAt = (pt: Point2D) =>
    detected.find((r) => pointInPoly(pt, r.polygon));

  const openings: Opening[] = [];
  // Front door near bottom edge
  const frontWall = walls.find(
    (w) =>
      w.role === 'boundary' &&
      Math.abs(w.start.y - lengthMm) < 25 &&
      Math.abs(w.end.y - lengthMm) < 25 &&
      dist(w.start, w.end) > 1400
  );
  if (frontWall) {
    addOpeningOnWall(
      openings,
      frontWall,
      'door-main',
      { x: (frontWall.start.x + frontWall.end.x) / 2, y: lengthMm },
      doorH
    );
  }
  for (const w of walls) {
    const len = dist(w.start, w.end);
    const mid = { x: (w.start.x + w.end.x) / 2, y: (w.start.y + w.end.y) / 2 };
    const nx = -(w.end.y - w.start.y) / (len || 1);
    const ny = (w.end.x - w.start.x) / (len || 1);
    const rA = findRoomAt({ x: mid.x + nx * 320, y: mid.y + ny * 320 });
    const rB = findRoomAt({ x: mid.x - nx * 320, y: mid.y - ny * 320 });

    if (w.role === 'boundary' && w.id !== frontWall?.id && len > 1300) {
      const isBathWall = rA?.type === 'bathroom' || rB?.type === 'bathroom';
      addOpeningOnWall(
        openings,
        w,
        isBathWall ? 'window-vent' : 'window-standard',
        mid,
        doorH
      );
    } else if (w.role === 'interior' && len > 1050) {
      // Never put doors between two bedrooms, two bathrooms, or bathroom & kitchen
      if (
        (rA?.type === 'bedroom' && rB?.type === 'bedroom') ||
        (rA?.type === 'bathroom' && rB?.type === 'bathroom') ||
        (rA?.type === 'bathroom' && rB?.type === 'kitchen') ||
        (rA?.type === 'kitchen' && rB?.type === 'bathroom')
      ) {
        continue;
      }
      const touchesBath = rA?.type === 'bathroom' || rB?.type === 'bathroom';
      addOpeningOnWall(
        openings,
        w,
        'door-single',
        mid,
        doorH,
        touchesBath ? 762 : undefined
      );
    }
  }

  const furniture: FurnitureItem[] = [];
  for (const f of spec.furniture ?? []) {
    const fx = Math.max(bw + 400, Math.min(breadthMm - bw - 400, (Number(f.xRatio) || 0.5) * breadthMm));
    const fy = Math.max(bw + 400, Math.min(lengthMm - bw - 400, (Number(f.yRatio) || 0.5) * lengthMm));
    const item = makeCatalogFurn(f.catalogId, fx, fy, Number(f.rotationDeg) || 0);
    if (item) furniture.push(item);
  }

  return {
    parsed,
    summary: spec.name || `${facing.toUpperCase()} facing · ${detected.length} rooms`,
    config: nextConfig,
    walls,
    openings,
    furniture,
    roomHints: detected.map((r) => ({
      x: r.center.x,
      y: r.center.y,
      name: r.name,
      type: r.type,
    })),
    roomsTagged,
  };
}
