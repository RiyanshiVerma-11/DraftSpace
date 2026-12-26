import { FURNITURE_CATALOG, OPENING_CATALOG } from './furnitureCatalog.ts';
import { addWallWithMerge } from './wallOps.ts';
import { generateBoundaryWalls, getPlotOuterVertices } from './plotGenerator.ts';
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
  defaultDoorHeightMm: number
): void {
  if (!wall) return;
  const len = dist(wall.start, wall.end);
  const entry = OPENING_CATALOG.find((o) => o.type === type) ?? OPENING_CATALOG[0];
  const widthMm = Math.min(entry.widthMm, Math.max(550, len - 240));
  if (len < widthMm + 160) return;

  const dx = wall.end.x - wall.start.x;
  const dy = wall.end.y - wall.start.y;
  const tRaw =
    ((targetWorldPt.x - wall.start.x) * dx +
      (targetWorldPt.y - wall.start.y) * dy) /
    (len * len);
  const halfRatio = (widthMm / 2 + 90) / len;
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

/**
 * Deterministically compiles a natural-language architectural brief into an
 * inward-bounded DraftSpace floor plan with rooms, doors, windows, and furniture.
 */
export function generateFloorPlanFromPrompt(
  prompt: string,
  baseConfig?: Partial<ProjectConfig>
): GeneratedFloorPlanResult {
  const parsed = parseFloorPlanPrompt(prompt, baseConfig);
  const W = parsed.breadthMm;
  const L = parsed.lengthMm;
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
  const outer = getPlotOuterVertices(nextConfig);
  void outer;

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

  // Horizontal structural bands from rear (y=0) to front road (y=L):
  // Band C (Rear): Main Bedrooms / Master Suite
  // Band B (Middle): Dining + Kitchen + Second Bath / Hallway / Bedroom 2-3
  // Band A (Front near y=L): Living Hall + optional Car Parking Porch
  const frontDepth = parsed.carParking
    ? Math.max(3800, Math.min(L * 0.38, 5200))
    : Math.max(3400, L * 0.34);
  const yFrontSplit = Math.round(L - frontDepth);
  const yRearSplit = parsed.bhk >= 2 ? Math.round(L * 0.34) : Math.round(L * 0.38);

  const openings: Opening[] = [];
  const furniture: FurnitureItem[] = [];
  const roomHints: AiRoomHint[] = [];

  // 1) Front Zone (Drawing / Living + optional Car Parking at front-right)
  const parkingW = parsed.carParking
    ? Math.max(2700, Math.min(W * 0.38, 3600))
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

  pushWall({ x: 0, y: yFrontSplit }, { x: W, y: yFrontSplit });
  if (parsed.carParking) {
    pushWall({ x: xPark, y: yFrontSplit }, { x: xPark, y: L });
  }

  // Living Furniture
  const sofa = makeCatalogFurn('sofa-3seat', livingCx - 150, livingCy + 350, 180);
  if (sofa && xPark > 3200) furniture.push(sofa);
  const coffee = makeCatalogFurn('coffee-table', livingCx - 150, livingCy - 550, 0);
  if (coffee && xPark > 3200) furniture.push(coffee);
  const tv = makeCatalogFurn('tv-console', livingCx - 150, yFrontSplit + 420, 0);
  if (tv && frontDepth > 3200) furniture.push(tv);

  // 2) Kitchen & Dining / Middle Band (between yRearSplit and yFrontSplit)
  const kitchenW = Math.max(2400, Math.min(W * 0.36, 3600));
  const xKit = Math.round(kitchenW);
  const midHeight = yFrontSplit - yRearSplit;

  if (parsed.bhk === 1) {
    // 1BHK: Rear split into Bedroom (left 65%) + Bathroom (right 35%),
    // Mid-Front split into Living (left) + Open/Closed Kitchen (right)
    const xBed = Math.round(W * 0.66);
    pushWall({ x: xBed, y: 0 }, { x: xBed, y: yFrontSplit });

    // Kitchen partition inside Mid-Right or Front-Right
    const xKitFront = Math.round(W * 0.62);
    pushWall(
      { x: xKitFront, y: yFrontSplit },
      { x: xKitFront, y: L },
      parsed.openKitchen ? 'divider' : 'interior'
    );

    const bed1 = makeCatalogFurn('bed-queen', xBed / 2, yFrontSplit / 2, 0);
    if (bed1) furniture.push(bed1);
    const ward1 = makeCatalogFurn('wardrobe', bw + 420, yFrontSplit - 550, 0);
    if (ward1 && xBed > 2800) furniture.push(ward1);

    const toilet = makeCatalogFurn('toilet', xBed + (W - xBed) / 2, 560, 0);
    const sink = makeCatalogFurn('vanity-sink', W - bw - 480, yFrontSplit / 2, 90);
    if (toilet) furniture.push(toilet);
    if (sink) furniture.push(sink);

    const counter = makeCatalogFurn(
      'kitchen-counter',
      xKitFront + (W - xKitFront) / 2,
      yFrontSplit + 520,
      0
    );
    const fridge = makeCatalogFurn('fridge', W - bw - 500, L - bw - 550, 180);
    if (counter && W - xKitFront > 2500) furniture.push(counter);
    if (fridge) furniture.push(fridge);
  } else {
    // 2BHK / 3BHK / 4BHK
    pushWall({ x: 0, y: yRearSplit }, { x: W, y: yRearSplit });

    // Middle band: Kitchen on left (x=0..xKit), Dining / Hallway in center,
    // and either Common Bath or Bedroom 3 / Study on right!
    pushWall(
      { x: xKit, y: yRearSplit },
      { x: xKit, y: yFrontSplit },
      parsed.openKitchen ? 'divider' : 'interior'
    );

    const rightRoomW =
      parsed.bhk >= 3 || parsed.studyRoom
        ? Math.max(2600, Math.min(W * 0.34, 3800))
        : Math.max(1800, Math.min(W * 0.24, 2400));
    const xRightMid = Math.round(W - rightRoomW);
    if (xRightMid > xKit + 1800) {
      pushWall({ x: xRightMid, y: yRearSplit }, { x: xRightMid, y: yFrontSplit });
    }

    // Rear band: 2 bedrooms (or 3 for 4BHK) + attached bath in middle/corner
    const xMasterSplit = Math.round(W * 0.5);
    pushWall({ x: xMasterSplit, y: 0 }, { x: xMasterSplit, y: yRearSplit });

    if (parsed.bhk >= 4) {
      const xB4 = Math.round(W * 0.25);
      const xB5 = Math.round(W * 0.75);
      pushWall({ x: xB4, y: 0 }, { x: xB4, y: yRearSplit });
      pushWall({ x: xB5, y: 0 }, { x: xB5, y: yRearSplit });
    } else if (xMasterSplit > 3600) {
      // Compact attached bath off Master Bedroom on rear-center
      const bathW = Math.min(1800, xMasterSplit * 0.34);
      pushWall({ x: xMasterSplit - bathW, y: 0 }, { x: xMasterSplit - bathW, y: yRearSplit });
    }

    // Place Kitchen Fixtures
    const kCx = xKit / 2;
    const kCy = yRearSplit + midHeight / 2;
    const counter = makeCatalogFurn('kitchen-counter', kCx, yRearSplit + 480, 0);
    const hob = makeCatalogFurn('stove-hob', kCx, kCy + 350, 0);
    if (counter && xKit >= 2500) furniture.push(counter);
    else if (hob) furniture.push(hob);

    // Place Dining Table in center hall
    const diningX = (xKit + Math.min(xRightMid, W)) / 2;
    const dining = makeCatalogFurn('dining-4', diningX, kCy, 0);
    if (dining && xRightMid - xKit > 2200) furniture.push(dining);

    // Place Bedrooms Furniture
    const bed1 = makeCatalogFurn('bed-king', xMasterSplit * 0.36, yRearSplit / 2, 0);
    if (bed1) furniture.push(bed1);
    const bed2 = makeCatalogFurn('bed-queen', (xMasterSplit + W) / 2, yRearSplit / 2, 0);
    if (bed2) furniture.push(bed2);

    // Right mid room (Bath or Bedroom 3 / Study)
    const rCx = (xRightMid + W) / 2;
    if (parsed.bhk >= 3 || parsed.studyRoom) {
      const f = makeCatalogFurn(
        parsed.bhk >= 3 ? 'bed-single' : 'study-desk',
        rCx,
        kCy,
        0
      );
      if (f) furniture.push(f);
    } else if (xRightMid > xKit + 1800) {
      const toilet = makeCatalogFurn('toilet', rCx - 350, kCy, 0);
      const basin = makeCatalogFurn('vanity-sink', rCx + 350, kCy - 350, 0);
      if (toilet) furniture.push(toilet);
      if (basin) furniture.push(basin);
    }
  }

  // Car Parking Gate or Staircase? If balcony/stair not added, leave clear driveway space in parking zone.

  // 3) Place Doors & Windows cleanly on finalized merged walls
  // Front Entrance Main Door into Living room
  const frontWall = findWallMatching(
    walls,
    (w) =>
      Math.abs(w.start.y - L) < 20 &&
      Math.abs(w.end.y - L) < 20 &&
      Math.min(w.start.x, w.end.x) < livingCx &&
      Math.max(w.start.x, w.end.x) > livingCx
  );
  addOpeningOnWall(openings, frontWall, 'door-main', { x: livingCx, y: L }, doorH);

  // Rear Exterior Windows
  for (const w of walls) {
    if (w.role !== 'boundary') continue;
    const len = dist(w.start, w.end);
    if (len < 1600) continue;
    const mid = { x: (w.start.x + w.end.x) / 2, y: (w.start.y + w.end.y) / 2 };
    if (Math.abs(w.start.y - L) < 20 && Math.abs(w.end.y - L) < 20) {
      // Front edge: wide window near living side if long enough
      if (len > 3600 && !parsed.carParking) {
        addOpeningOnWall(openings, w, 'window-wide', { x: W * 0.25, y: L }, doorH);
      }
    } else if (Math.abs(w.start.y) < 20 && Math.abs(w.end.y) < 20) {
      addOpeningOnWall(openings, w, 'window-wide', mid, doorH);
    } else {
      addOpeningOnWall(openings, w, 'window-standard', mid, doorH);
    }
  }

  // Interior Doors along major horizontal split walls & vertical bedroom/bath splits
  for (const w of walls) {
    if (w.role !== 'interior') continue;
    const len = dist(w.start, w.end);
    if (len < 1300) continue;
    const mid = { x: (w.start.x + w.end.x) / 2, y: (w.start.y + w.end.y) / 2 };
    // Avoid blocking open-kitchen wall if already divider; place doors into bedrooms/baths
    addOpeningOnWall(openings, w, 'door-single', mid, doorH);
  }

  // Run room detector and apply roomHints so names & types reflect the brief immediately
  detectRooms(walls, []);

  // Populate kitchen, bedroom, study, and bathroom roomHints matching the structural layout
  const kitchenWEst = Math.max(2400, Math.min(W * 0.36, 3600));
  if (parsed.bhk === 1) {
    const xBed = Math.round(W * 0.66);
    roomHints.push({ x: xBed / 2, y: yFrontSplit / 2, name: 'Bedroom 1', type: 'bedroom' });
    roomHints.push({ x: (xBed + W) / 2, y: yFrontSplit / 2, name: 'Bathroom 1', type: 'bathroom' });
    roomHints.push({
      x: (W * 0.62 + xPark) / 2,
      y: (yFrontSplit + L) / 2,
      name: parsed.openKitchen ? 'Open Kitchen' : 'Kitchen',
      type: 'kitchen',
    });
  } else {
    roomHints.push({
      x: kitchenWEst / 2,
      y: (yRearSplit + yFrontSplit) / 2,
      name: parsed.openKitchen ? 'Open Kitchen' : 'Kitchen',
      type: 'kitchen',
    });
    const xRightMid = Math.round(
      W -
        (parsed.bhk >= 3 || parsed.studyRoom
          ? Math.max(2600, Math.min(W * 0.34, 3800))
          : Math.max(1800, Math.min(W * 0.24, 2400)))
    );
    roomHints.push({
      x: (kitchenWEst + Math.min(xRightMid, W)) / 2,
      y: (yRearSplit + yFrontSplit) / 2,
      name: parsed.diningArea ? 'Dining Hall' : 'Family Hall',
      type: 'dining',
    });
    roomHints.push({
      x: (xRightMid + W) / 2,
      y: (yRearSplit + yFrontSplit) / 2,
      name:
        parsed.bhk >= 3
          ? 'Bedroom 3'
          : parsed.studyRoom
            ? 'Study Room'
            : parsed.pujaRoom
              ? 'Puja & Utility'
              : 'Common Bath',
      type: parsed.bhk >= 3 ? 'bedroom' : parsed.studyRoom ? 'study' : 'bathroom',
    });
    roomHints.push({
      x: W * 0.22,
      y: yRearSplit / 2,
      name: 'Master Bedroom',
      type: 'bedroom',
    });
    roomHints.push({
      x: W * 0.76,
      y: yRearSplit / 2,
      name: 'Bedroom 2',
      type: 'bedroom',
    });
  }

  if (parsed.staircase && frontDepth > 3200) {
    const stair = makeCatalogFurn(
      'stairs-straight',
      Math.max(bw + 700, livingCx + 950),
      yFrontSplit + frontDepth * 0.52,
      90
    );
    if (stair) furniture.push(stair);
  }

  const features: string[] = [`${parsed.bhk}BHK`];
  if (parsed.openKitchen) features.push('Open Kitchen');
  if (parsed.carParking) features.push('Car Parking');
  if (parsed.studyRoom) features.push('Study');
  if (parsed.balcony) features.push('Balcony');
  if (parsed.pujaRoom) features.push('Puja');
  if (parsed.staircase) features.push('Stairs');

  return {
    parsed,
    summary: `${Math.round((parsed.breadthMm / 304.8) * 10) / 10}×${Math.round((parsed.lengthMm / 304.8) * 10) / 10} ft · ${parsed.facing.toUpperCase()} facing · ${features.join(' · ')}`,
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
  const lengthMm =
    spec.lengthVal && spec.lengthVal > 0
      ? Math.max(toMm(spec.lengthVal, unit), 4800)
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
    if (w.role === 'boundary' && w.id !== frontWall?.id && len > 1600) {
      addOpeningOnWall(openings, w, 'window-standard', mid, doorH);
    } else if (w.role === 'interior' && len > 1250) {
      addOpeningOnWall(openings, w, 'door-single', mid, doorH);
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
    roomsTagged,
  };
}
