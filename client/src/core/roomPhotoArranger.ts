import type {
  DetectedPhotoFurniture,
  DetectedPhotoOpening,
  OptionalSuggestedItem,
  PhotoWallPosition,
} from '../api/client.ts';
import type {
  FacingDirection,
  FloorPlanProject,
  FurnitureCategory,
  FurnitureItem,
  Opening,
  Point2D,
  ProjectConfig,
  RoomType,
  RoomZone,
  WallSegment,
} from '../types/floorplan.ts';
import {
  FURNITURE_CATALOG,
  type FurnitureCatalogEntry,
} from './furnitureCatalog.ts';
import { dist, getCompassMapping, lerp } from './geometry.ts';
import { generateBoundaryWalls } from './plotGenerator.ts';
import { detectRooms, getRoomFill } from './roomDetector.ts';
import { getEffectiveFootprint, getRoomInnerBounds } from './roomSwap.ts';
import { analyzeSpaceErgonomics } from './spaceCritic.ts';
import {
  buildRoomVastuReport,
  evaluateFurnitureVastu,
  getCompassZoneForPoint,
  vectorToCardinal,
  type CardinalDir,
  type CompassZone8,
} from './vastuRules.ts';

export type WallEdge = 'top' | 'right' | 'bottom' | 'left';

export interface ConfirmedPhotoFurniture extends DetectedPhotoFurniture {
  id: string;
  included: boolean;
}

export interface RoomArrangementInput {
  roomName?: string;
  roomType: RoomType;
  breadthMm: number;
  lengthMm: number;
  plotFacing: FacingDirection;
  roomGateFacing?: FacingDirection;
  aheadWallCompass?: FacingDirection;
  houseZone?: CompassZone8 | 'Unknown';
  behindCameraDoor?: boolean;
  alignVastu: boolean;
  suggestNewItems: boolean;
  confirmedItems: ConfirmedPhotoFurniture[];
  detectedOpenings: DetectedPhotoOpening[];
  optionalNewItems: OptionalSuggestedItem[];
}

export interface ArrangementMoveStep {
  itemId: string;
  catalogId: string;
  label: string;
  fromWallLabel: string;
  toWallLabel: string;
  toCompassDir: CardinalDir;
  rotationDeg: number;
  reason: string;
  isNewSuggestion: boolean;
  moved: boolean;
}

export interface RoomArrangementResult {
  beforeProject: FloorPlanProject;
  arrangedProject: FloorPlanProject;
  moves: ArrangementMoveStep[];
  addedItems: ArrangementMoveStep[];
  beforeVastuScore: number;
  afterVastuScore: number;
  beforeErgoScore: number;
  afterErgoScore: number;
  roomCompassEdges: {
    top: FacingDirection;
    right: FacingDirection;
    bottom: FacingDirection;
    left: FacingDirection;
  };
  houseZoneAdvice: string | null;
}

export function oppositeDirection(dir: FacingDirection): FacingDirection {
  switch (dir) {
    case 'north':
      return 'south';
    case 'south':
      return 'north';
    case 'east':
      return 'west';
    case 'west':
    default:
      return 'east';
  }
}

function capDir(dir: FacingDirection): CardinalDir {
  return (dir.charAt(0).toUpperCase() + dir.slice(1)) as CardinalDir;
}

function wallEdgeFromPhotoWall(photoWall: PhotoWallPosition): WallEdge {
  switch (photoWall) {
    case 'left':
      return 'left';
    case 'right':
      return 'right';
    case 'foreground':
      return 'bottom';
    case 'ahead':
    case 'center':
    default:
      return 'top';
  }
}

function wallIndexForEdge(edge: WallEdge): number {
  switch (edge) {
    case 'top':
      return 0;
    case 'right':
      return 1;
    case 'bottom':
      return 2;
    case 'left':
      return 3;
  }
}

function rotationForWallBack(edge: WallEdge): number {
  switch (edge) {
    case 'top':
      return 0;
    case 'right':
      return 90;
    case 'bottom':
      return 180;
    case 'left':
      return 270;
  }
}

function resolveCatalogEntry(
  catalogId: string,
  label: string
): FurnitureCatalogEntry {
  const exact = FURNITURE_CATALOG.find((c) => c.catalogId === catalogId);
  if (exact) return exact;

  const lower = `${catalogId} ${label}`.toLowerCase();
  let category: FurnitureCategory = 'living';
  let w = 1200;
  let d = 600;
  let h = 760;

  if (/bed/.test(lower)) {
    category = 'bedroom';
    w = 1524;
    d = 2032;
    h = 550;
  } else if (/wardrobe|closet|almirah|almira|cabinet/.test(lower)) {
    category = 'bedroom';
    w = 1524;
    d = 610;
    h = 2134;
  } else if (/desk|study|table/.test(lower)) {
    category = 'bedroom';
    w = 1219;
    d = 610;
    h = 750;
  } else if (/sofa|couch/.test(lower)) {
    category = 'living';
    w = 2134;
    d = 914;
    h = 820;
  } else if (/tv|console|media/.test(lower)) {
    category = 'living';
    w = 1600;
    d = 450;
    h = 520;
  } else if (/puja|pooja|mandir|temple/.test(lower)) {
    category = 'puja';
    w = 762;
    d = 457;
    h = 1372;
  } else if (/dining/.test(lower)) {
    category = 'dining-kitchen';
    w = 1372;
    d = 914;
    h = 760;
  }

  return {
    catalogId: catalogId === 'custom' ? 'study-desk' : catalogId,
    name: label || 'Furniture Item',
    category,
    widthMm: w,
    depthMm: d,
    heightMm: h,
  };
}

function buildSingleRoomShell(input: RoomArrangementInput): {
  config: ProjectConfig;
  walls: WallSegment[];
  openings: Opening[];
  room: RoomZone;
  roomCompassEdges: RoomArrangementResult['roomCompassEdges'];
} {
  const bw = 228.6;
  const iw = 114.3;
  const minDim = 1800;
  const breadthMm = Math.max(minDim, Math.round(input.breadthMm));
  const lengthMm = Math.max(minDim, Math.round(input.lengthMm));

  // In front-bottom mode, edges.bottom === config.facing (the room gate wall behind camera)
  // and edges.top === opposite(config.facing) (the wall straight ahead in the photo).
  const roomConfigFacing =
    input.roomGateFacing ??
    oppositeDirection(input.aheadWallCompass ?? 'north');

  const config: ProjectConfig = {
    unit: 'ft',
    useFeetInches: false,
    breadthMm,
    lengthMm,
    facing: roomConfigFacing,
    orientationMode: 'front-bottom',
    showSunlight: true,
    sunHour: 9.5,
    plotShape: 'rectangle',
    lShapeCutout: {
      widthMm: Math.round(breadthMm * 0.3),
      depthMm: Math.round(lengthMm * 0.3),
      corner: 'tr',
    },
    boundaryWallWidthMm: bw,
    innerWallWidthMm: iw,
    defaultWallHeightMm: 3048,
    defaultDoorHeightMm: 2133.6,
  };

  const walls = generateBoundaryWalls(config, 'room-wall');
  const compass = getCompassMapping(config.facing, config.orientationMode);

  // Distribute openings along each wall cleanly without overlap
  const openingsByEdge: Record<WallEdge, DetectedPhotoOpening[]> = {
    top: [],
    right: [],
    bottom: [],
    left: [],
  };

  for (const op of input.detectedOpenings) {
    const edge = wallEdgeFromPhotoWall(op.photoWall);
    openingsByEdge[edge].push(op);
  }

  if (
    input.behindCameraDoor &&
    !openingsByEdge.bottom.some((o) => o.kind === 'door')
  ) {
    openingsByEdge.bottom.push({
      kind: 'door',
      photoWall: 'foreground',
      note: 'Entry door behind camera',
    });
  }

  // Ensure at least one doorway exists if none detected so room feels realistic
  const totalDoors = Object.values(openingsByEdge)
    .flat()
    .filter((o) => o.kind === 'door').length;
  if (totalDoors === 0) {
    openingsByEdge.bottom.push({
      kind: 'door',
      photoWall: 'foreground',
      note: 'Assumed entry door behind camera',
    });
  }

  const openings: Opening[] = [];
  let opSeq = 1;
  (Object.keys(openingsByEdge) as WallEdge[]).forEach((edge) => {
    const list = openingsByEdge[edge];
    if (list.length === 0) return;
    const host = walls[wallIndexForEdge(edge)];
    if (!host) return;
    const wallLen = dist(host.start, host.end);

    list.forEach((entry, idx) => {
      const isDoor = entry.kind === 'door';
      const defaultW = isDoor ? 914.4 : 1219.2;
      const widthMm = Math.min(defaultW, Math.max(600, wallLen * 0.45));
      const ratio =
        list.length === 1
          ? isDoor
            ? 0.28
            : 0.5
          : (idx + 1) / (list.length + 1);
      const minR = (widthMm / 2 + 120) / Math.max(1, wallLen);
      const clampedR = Math.max(minR, Math.min(1 - minR, ratio));

      openings.push({
        id: `room-op-${opSeq++}`,
        wallId: host.id,
        type: isDoor ? 'door-single' : 'window-standard',
        offsetRatio: clampedR,
        widthMm,
        heightMm: isDoor ? 2133.6 : 1219.2,
        sillHeightMm: isDoor ? 0 : 914.4,
        swingDirection: 'right',
        hingeSide: 'start',
      });
    });
  });

  const detected = detectRooms(walls, []);
  const room: RoomZone = detected[0] ?? {
    id: 'room-photo-1',
    name: input.roomName?.trim() || `${input.roomType.toUpperCase()} Room`,
    type: input.roomType,
    polygon: [
      { x: bw, y: bw },
      { x: breadthMm - bw, y: bw },
      { x: breadthMm - bw, y: lengthMm - bw },
      { x: bw, y: lengthMm - bw },
    ],
    areaSqMm: (breadthMm - 2 * bw) * (lengthMm - 2 * bw),
    center: { x: breadthMm / 2, y: lengthMm / 2 },
    fill: getRoomFill(input.roomType),
  };
  room.name = input.roomName?.trim() || roomDisplayLabel(input.roomType);
  room.type = input.roomType;
  room.fill = getRoomFill(input.roomType);

  return {
    config,
    walls,
    openings,
    room,
    roomCompassEdges: compass.edges,
  };
}

function roomDisplayLabel(t: RoomType): string {
  switch (t) {
    case 'bedroom':
      return 'Bedroom';
    case 'living':
      return 'Living Room';
    case 'study':
      return 'Study Room';
    case 'dining':
      return 'Dining Room';
    case 'kitchen':
      return 'Kitchen';
    case 'bathroom':
      return 'Bathroom';
    default:
      return 'Analyzed Room';
  }
}

function fitDimensionsToRoom(
  wMm: number,
  dMm: number,
  rotDeg: number,
  innerW: number,
  innerH: number
): { widthMm: number; depthMm: number } {
  const { effW, effD } = getEffectiveFootprint(wMm, dMm, rotDeg);
  const maxW = Math.max(400, innerW - 140);
  const maxD = Math.max(400, innerH - 140);
  if (effW <= maxW && effD <= maxD) {
    return { widthMm: wMm, depthMm: dMm };
  }
  const s = Math.min(maxW / Math.max(1, effW), maxD / Math.max(1, effD), 1);
  return {
    widthMm: Math.max(350, Math.round(wMm * s)),
    depthMm: Math.max(350, Math.round(dMm * s)),
  };
}

function boxesOverlap(
  a: Pick<FurnitureItem, 'x' | 'y' | 'widthMm' | 'depthMm' | 'rotationDeg'>,
  b: Pick<FurnitureItem, 'x' | 'y' | 'widthMm' | 'depthMm' | 'rotationDeg'>,
  gapMm = 120
): boolean {
  const fa = getEffectiveFootprint(a.widthMm, a.depthMm, a.rotationDeg);
  const fb = getEffectiveFootprint(b.widthMm, b.depthMm, b.rotationDeg);
  const dx = Math.abs(a.x - b.x);
  const dy = Math.abs(a.y - b.y);
  return (
    dx < (fa.effW + fb.effW) / 2 + gapMm &&
    dy < (fa.effD + fb.effD) / 2 + gapMm
  );
}

function getOpeningPoints(
  walls: WallSegment[],
  openings: Opening[]
): Array<{ kind: 'door' | 'window'; pos: Point2D; wallId: string; widthMm: number; sillHeightMm: number }> {
  const pts: Array<{
    kind: 'door' | 'window';
    pos: Point2D;
    wallId: string;
    widthMm: number;
    sillHeightMm: number;
  }> = [];
  for (const op of openings) {
    const host = walls.find((w) => w.id === op.wallId);
    if (!host) continue;
    pts.push({
      kind: op.type.startsWith('window') ? 'window' : 'door',
      pos: lerp(host.start, host.end, op.offsetRatio),
      wallId: host.id,
      widthMm: op.widthMm,
      sillHeightMm: op.sillHeightMm,
    });
  }
  return pts;
}

function itemMinDistToPoint(
  item: Pick<FurnitureItem, 'x' | 'y' | 'widthMm' | 'depthMm' | 'rotationDeg'>,
  pt: Point2D
): number {
  const rad = (-item.rotationDeg * Math.PI) / 180;
  const dx = pt.x - item.x;
  const dy = pt.y - item.y;
  const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
  const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
  const ox = Math.max(0, Math.abs(lx) - item.widthMm / 2);
  const oy = Math.max(0, Math.abs(ly) - item.depthMm / 2);
  return Math.hypot(ox, oy);
}

function buildInitialPhotoItems(
  items: ConfirmedPhotoFurniture[],
  room: RoomZone,
  walls: WallSegment[]
): FurnitureItem[] {
  const box = getRoomInnerBounds(room, walls);
  const pad = 120;
  const placed: FurnitureItem[] = [];

  items.forEach((raw, idx) => {
    const cat = resolveCatalogEntry(raw.catalogId, raw.label);
    const edge: WallEdge =
      raw.photoWall === 'center' ? 'top' : wallEdgeFromPhotoWall(raw.photoWall);
    const rot = raw.photoWall === 'center' ? 0 : rotationForWallBack(edge);
    const fitted = fitDimensionsToRoom(
      cat.widthMm,
      cat.depthMm,
      rot,
      box.width,
      box.height
    );
    const { effW, effD } = getEffectiveFootprint(
      fitted.widthMm,
      fitted.depthMm,
      rot
    );

    let x = (box.minX + box.maxX) / 2;
    let y = (box.minY + box.maxY) / 2;
    const stagger = ((idx % 3) - 1) * 350;

    if (raw.photoWall === 'ahead') {
      y = box.minY + effD / 2 + pad;
      x = Math.max(
        box.minX + effW / 2 + pad,
        Math.min(box.maxX - effW / 2 - pad, x + stagger)
      );
    } else if (raw.photoWall === 'foreground') {
      y = box.maxY - effD / 2 - pad;
      x = Math.max(
        box.minX + effW / 2 + pad,
        Math.min(box.maxX - effW / 2 - pad, x + stagger)
      );
    } else if (raw.photoWall === 'left') {
      x = box.minX + effW / 2 + pad;
      y = Math.max(
        box.minY + effD / 2 + pad,
        Math.min(box.maxY - effD / 2 - pad, y + stagger)
      );
    } else if (raw.photoWall === 'right') {
      x = box.maxX - effW / 2 - pad;
      y = Math.max(
        box.minY + effD / 2 + pad,
        Math.min(box.maxY - effD / 2 - pad, y + stagger)
      );
    }

    placed.push({
      id: raw.id,
      catalogId: cat.catalogId,
      name: raw.label || cat.name,
      category: cat.category,
      x: Math.round(x),
      y: Math.round(y),
      widthMm: fitted.widthMm,
      depthMm: fitted.depthMm,
      heightMm: cat.heightMm,
      rotationDeg: rot,
    });
  });

  return placed;
}

function itemPriority(item: FurnitureItem): number {
  const id = item.catalogId;
  if (id.startsWith('bed-')) return 100;
  if (id.startsWith('sofa-')) return 95;
  if (id === 'dining-6' || id === 'dining-4') return 88;
  if (id === 'wardrobe') return 85;
  if (id === 'fridge') return 80;
  if (id === 'tv-console') return 75;
  if (id === 'study-desk') return 70;
  if (id === 'toilet') return 68;
  if (id.startsWith('puja-temple')) return 65;
  if (id === 'coffee-table') return 45;
  if (id === 'armchair') return 40;
  return 50;
}

function scoreAdditionalVastuItem(
  item: FurnitureItem,
  edge: WallEdge | 'center',
  project: Pick<FloorPlanProject, 'config'>,
  room: RoomZone
): { score: number; reason: string | null } {
  const evalCheck = evaluateFurnitureVastu(item, project, room);
  if (evalCheck) {
    if (evalCheck.status === 'ideal') {
      return { score: 48, reason: evalCheck.tipEn };
    }
    if (evalCheck.status === 'neutral') {
      return { score: 10, reason: evalCheck.tipEn };
    }
    return { score: -42, reason: evalCheck.tipEn };
  }

  const compass = getCompassMapping(
    project.config.facing,
    project.config.orientationMode
  );
  const backDir =
    edge === 'center'
      ? vectorToCardinal({ x: 0, y: -1 }, project)
      : capDir(compass.edges[edge]);
  const zone = getCompassZoneForPoint({ x: item.x, y: item.y }, project);

  if (item.catalogId === 'study-desk') {
    // User sits on +d facing -d (backDir)
    const ideal = backDir === 'East' || backDir === 'North';
    const ok = backDir === 'West';
    return ideal
      ? {
          score: 46,
          reason: `Study desk faces ${backDir}, which supports focus and clarity in Vastu.`,
        }
      : ok
        ? {
            score: 12,
            reason: `Facing ${backDir} is workable; East or North is preferred.`,
          }
        : {
            score: -28,
            reason: `Avoid facing South while studying; rotate toward North or East.`,
          };
  }

  if (item.catalogId.startsWith('sofa')) {
    const ideal = backDir === 'South' || backDir === 'West';
    return ideal
      ? {
          score: 42,
          reason: `Heavy sofa anchored on the ${backDir} wall opens seating toward North/East.`,
        }
      : {
          score: -18,
          reason: `Anchor sofa along South or West wall if space permits.`,
        };
  }

  if (item.catalogId === 'tv-console') {
    const goodZone =
      zone === 'South-East' || backDir === 'East' || backDir === 'North';
    return goodZone
      ? {
          score: 26,
          reason: `TV console sits cleanly in the ${zone} / ${backDir} zone.`,
        }
      : { score: 6, reason: null };
  }

  if (item.catalogId.startsWith('dining')) {
    const goodZone = zone === 'West' || zone === 'East' || zone === 'Center';
    return goodZone
      ? { score: 24, reason: `Dining table fits smoothly in the ${zone} zone.` }
      : { score: 4, reason: null };
  }

  return { score: 0, reason: null };
}

function describeEdgeLabel(
  edge: WallEdge | 'center',
  edges: {
    top: FacingDirection;
    right: FacingDirection;
    bottom: FacingDirection;
    left: FacingDirection;
  }
): string {
  if (edge === 'center') return 'Center of room';
  const c = capDir(edges[edge]);
  const pos =
    edge === 'top'
      ? 'Ahead wall'
      : edge === 'bottom'
        ? 'Gate wall'
        : edge === 'left'
          ? 'Left wall'
          : 'Right wall';
  return `${c} wall (${pos})`;
}

function describePhotoWall(
  photoWall: PhotoWallPosition,
  edges: {
    top: FacingDirection;
    right: FacingDirection;
    bottom: FacingDirection;
    left: FacingDirection;
  }
): string {
  if (photoWall === 'center') return 'Center of room';
  const edge = wallEdgeFromPhotoWall(photoWall);
  return describeEdgeLabel(edge, edges);
}

function detectEdgeOfItem(
  item: FurnitureItem,
  room: RoomZone,
  walls: WallSegment[]
): WallEdge | 'center' {
  const box = getRoomInnerBounds(room, walls);
  const { effW, effD } = getEffectiveFootprint(
    item.widthMm,
    item.depthMm,
    item.rotationDeg
  );
  const tol = 280;
  if (Math.abs(item.y - effD / 2 - box.minY) <= tol) return 'top';
  if (Math.abs(box.maxY - (item.y + effD / 2)) <= tol) return 'bottom';
  if (Math.abs(item.x - effW / 2 - box.minX) <= tol) return 'left';
  if (Math.abs(box.maxX - (item.x + effW / 2)) <= tol) return 'right';
  return 'center';
}

function buildHouseZoneAdvice(input: RoomArrangementInput): string | null {
  if (!input.alignVastu) return null;
  const pf = capDir(input.plotFacing);
  if (!input.houseZone || input.houseZone === 'Unknown') {
    return `Plot is ${pf}-facing. Within this room, compass alignments follow the room gate facing you selected.`;
  }
  const idealMap: Partial<Record<RoomType, CompassZone8[]>> = {
    bedroom: ['South-West', 'South', 'West'],
    living: ['North', 'East', 'North-East'],
    kitchen: ['South-East'],
    bathroom: ['North-West', 'West'],
    study: ['East', 'North', 'North-East'],
    dining: ['West', 'East', 'South-East'],
  };
  const ideals = idealMap[input.roomType];
  if (!ideals) return null;
  if (ideals.includes(input.houseZone)) {
    return `On your ${pf}-facing plot, having this ${roomDisplayLabel(input.roomType)} in the ${input.houseZone} zone of the home is Vastu-favorable.`;
  }
  return `Note: On a ${pf}-facing plot, ${roomDisplayLabel(input.roomType)} is ideally located in ${ideals.join(' / ')} rather than ${input.houseZone}; aligning the furniture inside still improves harmony significantly.`;
}

/**
 * Deterministically arranges confirmed room furniture (and optional Vastu additions if opted in)
 * inside exact room bounds, avoiding doors and windows while honoring Vastu compass alignment.
 */
export function solveRoomArrangement(
  input: RoomArrangementInput
): RoomArrangementResult {
  const shell = buildSingleRoomShell(input);
  const { config, walls, openings, room, roomCompassEdges } = shell;

  const activeConfirmed = input.confirmedItems.filter((i) => i.included);
  const beforeFurniture = buildInitialPhotoItems(activeConfirmed, room, walls);

  const beforeProject: FloorPlanProject = {
    id: 'photo-room-before',
    userId: 'local',
    name: room.name,
    config,
    walls,
    openings,
    rooms: [room],
    furniture: beforeFurniture,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const beforeVastu = buildRoomVastuReport(room, beforeProject);
  const beforeErgo = analyzeSpaceErgonomics(beforeProject);

  const box = getRoomInnerBounds(room, walls);
  const openingPts = getOpeningPoints(walls, openings);
  const doorPts = openingPts.filter((o) => o.kind === 'door');
  const winPts = openingPts.filter((o) => o.kind === 'window');

  const arrangedFurniture: FurnitureItem[] = [];
  const moves: ArrangementMoveStep[] = [];
  const addedItems: ArrangementMoveStep[] = [];

  const placeSingleItem = (
    itemTemplate: FurnitureItem,
    origPhotoWall: PhotoWallPosition | 'new',
    isNewSuggestion: boolean
  ): boolean => {
    const id = itemTemplate.catalogId;
    const padWall = 60;
    const candidateEdges: Array<WallEdge | 'center'> =
      id === 'coffee-table' || id.startsWith('dining')
        ? ['center', 'top', 'bottom', 'left', 'right']
        : ['top', 'right', 'bottom', 'left'];

    interface CandidatePose {
      x: number;
      y: number;
      rot: number;
      w: number;
      d: number;
      edge: WallEdge | 'center';
      score: number;
      vastuReason: string | null;
    }

    const candidates: CandidatePose[] = [];

    for (const edge of candidateEdges) {
      const rots =
        edge === 'center'
          ? [0, 90]
          : id === 'toilet'
            ? [rotationForWallBack(edge)]
            : [rotationForWallBack(edge)];

      for (const rot of rots) {
        const fitted = fitDimensionsToRoom(
          itemTemplate.widthMm,
          itemTemplate.depthMm,
          rot,
          box.width,
          box.height
        );
        const { effW, effD } = getEffectiveFootprint(
          fitted.widthMm,
          fitted.depthMm,
          rot
        );

        const minCx = box.minX + effW / 2 + padWall;
        const maxCx = box.maxX - effW / 2 - padWall;
        const minCy = box.minY + effD / 2 + padWall;
        const maxCy = box.maxY - effD / 2 - padWall;
        if (minCx > maxCx || minCy > maxCy) continue;

        const positions: Point2D[] = [];
        if (edge === 'center') {
          const sofa = arrangedFurniture.find((f) =>
            f.catalogId.startsWith('sofa')
          );
          if (id === 'coffee-table' && sofa) {
            const rad = (sofa.rotationDeg * Math.PI) / 180;
            // +d local is front of sofa
            const frontDir = { x: -Math.sin(rad), y: Math.cos(rad) };
            const offsetDist =
              sofa.depthMm / 2 + fitted.depthMm / 2 + 450;
            positions.push({
              x: Math.max(
                minCx,
                Math.min(maxCx, sofa.x + frontDir.x * offsetDist)
              ),
              y: Math.max(
                minCy,
                Math.min(maxCy, sofa.y + frontDir.y * offsetDist)
              ),
            });
          } else {
            positions.push({ x: (minCx + maxCx) / 2, y: (minCy + maxCy) / 2 });
          }
        } else if (edge === 'top' || edge === 'bottom') {
          const y = edge === 'top' ? minCy : maxCy;
          for (const t of [0.5, 0.12, 0.88, 0.28, 0.72]) {
            positions.push({ x: minCx + (maxCx - minCx) * t, y });
          }
        } else {
          const x = edge === 'left' ? minCx : maxCx;
          for (const t of [0.5, 0.12, 0.88, 0.28, 0.72]) {
            positions.push({ x, y: minCy + (maxCy - minCy) * t });
          }
        }

        for (const pt of positions) {
          const probe: FurnitureItem = {
            ...itemTemplate,
            x: Math.round(pt.x),
            y: Math.round(pt.y),
            widthMm: fitted.widthMm,
            depthMm: fitted.depthMm,
            rotationDeg: rot,
          };

          // Must not collide with placed furniture
          const minGap = isNewSuggestion ? 350 : 160;
          if (arrangedFurniture.some((other) => boxesOverlap(probe, other, minGap))) {
            continue;
          }

          // Check door clearance (do not block door swings)
          const minDoorDist = doorPts.reduce(
            (m, d) => Math.min(m, itemMinDistToPoint(probe, d.pos)),
            Infinity
          );
          if (minDoorDist < 620) continue;

          let score = 0;
          if (minDoorDist < 950) score -= 28;
          else score += 15;

          // Window obstruction check (tall items or TV in front of window)
          const minWinDist = winPts.reduce(
            (m, w) => Math.min(m, itemMinDistToPoint(probe, w.pos)),
            Infinity
          );
          const blocksWindow =
            minWinDist < 260 &&
            (probe.heightMm >= 1000 ||
              id === 'tv-console' ||
              id === 'wardrobe' ||
              id === 'fridge');
          if (blocksWindow) {
            score -= id === 'wardrobe' || id === 'fridge' ? 65 : 42;
          } else if (id === 'study-desk' && minWinDist < 900 && minWinDist >= 120) {
            score += 12; // Natural daylight near study desk
          }

          // Aesthetic / functional alignment
          if (id.startsWith('bed-') || id.startsWith('sofa-')) {
            // Centered along wall is cleaner
            const axisFrac =
              edge === 'top' || edge === 'bottom'
                ? Math.abs((probe.x - minCx) / Math.max(1, maxCx - minCx) - 0.5)
                : Math.abs((probe.y - minCy) / Math.max(1, maxCy - minCy) - 0.5);
            score += Math.round((0.5 - axisFrac) * 24);
          }

          if (id === 'tv-console') {
            const sofa = arrangedFurniture.find((f) =>
              f.catalogId.startsWith('sofa')
            );
            if (sofa) {
              const sofaEdge = detectEdgeOfItem(sofa, room, walls);
              const oppositeMap: Record<WallEdge, WallEdge> = {
                top: 'bottom',
                bottom: 'top',
                left: 'right',
                right: 'left',
              };
              if (sofaEdge !== 'center' && edge === oppositeMap[sofaEdge]) {
                score += 55; // Directly opposite the sofa!
                const alignDiff =
                  edge === 'top' || edge === 'bottom'
                    ? Math.abs(probe.x - sofa.x)
                    : Math.abs(probe.y - sofa.y);
                if (alignDiff < 450) score += 20;
              }
            }
          }

          if (id === 'coffee-table' && edge === 'center') {
            score += 36;
          }

          // Vastu scoring when enabled
          let vastuReason: string | null = null;
          if (input.alignVastu) {
            const vs = scoreAdditionalVastuItem(
              probe,
              edge,
              { config },
              room
            );
            score += vs.score;
            vastuReason = vs.reason;
          }

          // Gentle tie-breaker: keep original position if equally good
          if (
            origPhotoWall !== 'new' &&
            origPhotoWall !== 'center' &&
            wallEdgeFromPhotoWall(origPhotoWall) === edge
          ) {
            score += 4;
          }

          candidates.push({
            x: probe.x,
            y: probe.y,
            rot,
            w: fitted.widthMm,
            d: fitted.depthMm,
            edge,
            score,
            vastuReason,
          });
        }
      }
    }

    if (candidates.length === 0) return false;
    candidates.sort((a, b) => b.score - a.score);
    const best = candidates[0];

    const placedItem: FurnitureItem = {
      ...itemTemplate,
      x: best.x,
      y: best.y,
      widthMm: best.w,
      depthMm: best.d,
      rotationDeg: best.rot,
    };
    arrangedFurniture.push(placedItem);

    const toLabel = describeEdgeLabel(best.edge, roomCompassEdges);
    const fromLabel =
      origPhotoWall === 'new'
        ? 'Suggested addition'
        : describePhotoWall(origPhotoWall, roomCompassEdges);
    const toCompassDir =
      best.edge === 'center'
        ? capDir(roomCompassEdges.top)
        : capDir(roomCompassEdges[best.edge]);

    const moved =
      origPhotoWall === 'new' ||
      (origPhotoWall === 'center' && best.edge !== 'center') ||
      (origPhotoWall !== 'center' &&
        wallEdgeFromPhotoWall(origPhotoWall) !== best.edge);

    const reasonParts: string[] = [];
    if (best.vastuReason) {
      reasonParts.push(best.vastuReason);
    }
    if (!moved && !isNewSuggestion) {
      reasonParts.push('Current wall position already works well — kept clear of doors/windows.');
    } else if (!best.vastuReason) {
      reasonParts.push(
        `Positioned at ${toLabel} to keep walkways open and avoid blocking doors or windows.`
      );
    }

    const step: ArrangementMoveStep = {
      itemId: placedItem.id,
      catalogId: placedItem.catalogId,
      label: placedItem.name,
      fromWallLabel: fromLabel,
      toWallLabel: toLabel,
      toCompassDir,
      rotationDeg: placedItem.rotationDeg,
      reason: reasonParts.join(' '),
      isNewSuggestion,
      moved,
    };

    if (isNewSuggestion) addedItems.push(step);
    else moves.push(step);
    return true;
  };

  // 1. Place ONLY confirmed existing furniture first (sorted by anchor priority)
  const sortedInitial = beforeFurniture
    .map((f, idx) => ({
      item: f,
      photoWall: activeConfirmed[idx]?.photoWall ?? 'center',
    }))
    .sort((a, b) => itemPriority(b.item) - itemPriority(a.item));

  for (const entry of sortedInitial) {
    placeSingleItem(entry.item, entry.photoWall, false);
  }

  // 2. Strictly ONLY when user opted in to "Suggest new items according to Vastu"
  if (input.suggestNewItems && input.optionalNewItems.length > 0) {
    input.optionalNewItems.forEach((opt, idx) => {
      const cat = resolveCatalogEntry(opt.catalogId, opt.label);
      const alreadyHas = arrangedFurniture.some(
        (f) => f.catalogId === cat.catalogId
      );
      if (alreadyHas && cat.catalogId !== 'armchair') return;

      const template: FurnitureItem = {
        id: `suggested-item-${idx + 1}`,
        catalogId: cat.catalogId,
        name: opt.label || cat.name,
        category: cat.category,
        x: box.minX + box.width / 2,
        y: box.minY + box.height / 2,
        widthMm: cat.widthMm,
        depthMm: cat.depthMm,
        heightMm: cat.heightMm,
        rotationDeg: 0,
      };
      placeSingleItem(template, 'new', true);
    });
  }

  const arrangedProject: FloorPlanProject = {
    ...beforeProject,
    id: 'photo-room-arranged',
    furniture: arrangedFurniture,
  };

  const afterVastu = buildRoomVastuReport(room, arrangedProject);
  const afterErgo = analyzeSpaceErgonomics(arrangedProject);

  return {
    beforeProject,
    arrangedProject,
    moves,
    addedItems,
    beforeVastuScore: beforeVastu.score,
    afterVastuScore: afterVastu.score,
    beforeErgoScore: beforeErgo.score,
    afterErgoScore: afterErgo.score,
    roomCompassEdges,
    houseZoneAdvice: buildHouseZoneAdvice(input),
  };
}

/**
 * Translates furniture arranged inside a standalone single-room shell into an existing
 * room polygon on the active floor plan, scaling/clamping cleanly inside inner wall bounds.
 */
export function remapArrangedFurnitureToRoom(
  arrangedProject: FloorPlanProject,
  targetRoom: RoomZone,
  targetWalls: WallSegment[]
): Array<Omit<FurnitureItem, 'id'>> {
  const srcRoom = arrangedProject.rooms[0];
  if (!srcRoom) return [];

  const srcBox = getRoomInnerBounds(srcRoom, arrangedProject.walls);
  const dstBox = getRoomInnerBounds(targetRoom, targetWalls);
  const scaleX = dstBox.width / Math.max(1, srcBox.width);
  const scaleY = dstBox.height / Math.max(1, srcBox.height);

  return arrangedProject.furniture.map((item) => {
    const relX = (item.x - srcBox.minX) / Math.max(1, srcBox.width);
    const relY = (item.y - srcBox.minY) / Math.max(1, srcBox.height);

    const rot90 = Math.abs(item.rotationDeg % 180) === 90;
    const rawW = item.widthMm;
    const rawD = item.depthMm;
    const effW = rot90 ? rawD : rawW;
    const effD = rot90 ? rawW : rawD;

    let nextW = rawW;
    let nextD = rawD;
    if (effW > dstBox.width - 120 || effD > dstBox.height - 120) {
      const fit = Math.min(
        (dstBox.width - 120) / Math.max(1, effW),
        (dstBox.height - 120) / Math.max(1, effD),
        scaleX,
        scaleY,
        1
      );
      nextW = Math.max(350, Math.round(rawW * fit));
      nextD = Math.max(350, Math.round(rawD * fit));
    }

    const nextEff = getEffectiveFootprint(nextW, nextD, item.rotationDeg);
    const pad = 60;
    const minX = dstBox.minX + nextEff.effW / 2 + pad;
    const maxX = dstBox.maxX - nextEff.effW / 2 - pad;
    const minY = dstBox.minY + nextEff.effD / 2 + pad;
    const maxY = dstBox.maxY - nextEff.effD / 2 - pad;

    const mappedX = dstBox.minX + relX * dstBox.width;
    const mappedY = dstBox.minY + relY * dstBox.height;

    return {
      catalogId: item.catalogId,
      name: item.name,
      category: item.category,
      x: Math.round(
        minX <= maxX
          ? Math.max(minX, Math.min(maxX, mappedX))
          : dstBox.minX + dstBox.width / 2
      ),
      y: Math.round(
        minY <= maxY
          ? Math.max(minY, Math.min(maxY, mappedY))
          : dstBox.minY + dstBox.height / 2
      ),
      widthMm: nextW,
      depthMm: nextD,
      heightMm: item.heightMm,
      rotationDeg: item.rotationDeg,
    };
  });
}

