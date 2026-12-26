export type UnitType = 'mm' | 'cm' | 'm' | 'in' | 'ft';

export type FacingDirection = 'north' | 'south' | 'east' | 'west';

export type OrientationMode = 'front-bottom' | 'north-up';

export type PlotShapeType = 'rectangle' | 'square' | 'l-shape';

export type LShapeCorner = 'tr' | 'tl' | 'br' | 'bl';

export interface Point2D {
  x: number; // Always stored in canonical millimeters (mm)
  y: number; // Always stored in canonical millimeters (mm)
}

export interface LShapeCutout {
  widthMm: number;
  depthMm: number;
  corner: LShapeCorner;
}

export interface BoqRates {
  currency: 'INR' | 'USD';
  brickworkPerM3: number;
  plasterPaintPerSqFt: number;
  floorTilePerSqFt: number;
  floorWoodPerSqFt: number;
  floorMarblePerSqFt: number;
  doorUnit: number;
  windowUnit: number;
  pillarUnit: number;
  switchboardUnit: number;
  lightPointUnit: number;
  acPointUnit: number;
  plumbingPointUnit: number;
  pipePerFt: number;
}

export interface ProjectConfig {
  unit: UnitType;
  useFeetInches?: boolean;
  lengthMm: number; // Vertical depth (front-to-back) in mm
  breadthMm: number; // Horizontal width (left-to-right) in mm
  facing: FacingDirection;
  orientationMode: OrientationMode;
  showSunlight: boolean;
  sunHour?: number; // 6.0 (6 AM) to 18.5 (6:30 PM), default 9.5
  plotShape: PlotShapeType;
  lShapeCutout: LShapeCutout;
  boundaryWallWidthMm: number;
  innerWallWidthMm: number;
  defaultWallHeightMm: number;
  defaultDoorHeightMm?: number;
  boqRates?: BoqRates;
}

export type FloorMaterialId =
  | 'default'
  | 'oak-wood'
  | 'walnut-wood'
  | 'marble-white'
  | 'ceramic-tile'
  | 'terrazzo'
  | 'concrete';

export type WallMaterialId =
  | 'default'
  | 'plaster-white'
  | 'warm-cream'
  | 'sage-mist'
  | 'slate-accent'
  | 'exposed-brick';

export type WallRole = 'boundary' | 'interior' | 'divider';
export type WallAlignment = 'center' | 'right' | 'left';

export interface WallSegment {
  id: string;
  start: Point2D;
  end: Point2D;
  thicknessMm: number;
  heightMm: number;
  role: WallRole;
  alignment: WallAlignment;
  materialId?: WallMaterialId;
  customThickness?: boolean;
  customHeight?: boolean;
  locked?: boolean;
}

export interface StructuralPillar {
  id: string;
  x: number;
  y: number;
  widthMm: number;
  depthMm: number;
  heightMm: number;
  shape: 'square' | 'round';
}

export interface BlueprintUnderlay {
  imageDataUrl: string;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  opacity: number;
  locked: boolean;
  visible: boolean;
}

export type MepItemType =
  | 'switchboard'
  | 'ac-unit'
  | 'ceiling-light'
  | 'power-socket'
  | 'water-point'
  | 'drain-shaft'
  | 'geyser';

export type MepSystem = 'electrical' | 'plumbing';

export interface MepItem {
  id: string;
  type: MepItemType;
  system: MepSystem;
  x: number;
  y: number;
  rotationDeg?: number;
  label?: string;
}

export type MepRunType = 'electrical-conduit' | 'water-supply' | 'drainage';

export interface MepRun {
  id: string;
  type: MepRunType;
  start: Point2D;
  end: Point2D;
}

export interface FloorLevel {
  id: string;
  name: string;
  levelIndex: number;
  floorHeightMm: number;
  walls: WallSegment[];
  openings: Opening[];
  rooms: RoomZone[];
  furniture: FurnitureItem[];
  pillars: StructuralPillar[];
  mepItems?: MepItem[];
  mepRuns?: MepRun[];
}

export type OpeningType =
  | 'door-single'
  | 'door-double'
  | 'door-sliding'
  | 'door-main'
  | 'archway'
  | 'window-standard'
  | 'window-wide'
  | 'window-vent';

export interface Opening {
  id: string;
  wallId: string;
  type: OpeningType;
  offsetRatio: number; // 0..1 position of opening center along host wall
  widthMm: number;
  heightMm: number;
  sillHeightMm: number;
  swingDirection: 'left' | 'right';
  hingeSide: 'start' | 'end';
}

export type RoomType =
  | 'living'
  | 'bedroom'
  | 'kitchen'
  | 'bathroom'
  | 'dining'
  | 'balcony'
  | 'hallway'
  | 'study'
  | 'garage'
  | 'custom';

export interface RoomZone {
  id: string;
  name: string;
  type: RoomType;
  polygon: Point2D[];
  innerPolygon: Point2D[];
  areaSqMm: number;
  center: Point2D;
  widthMm: number;
  heightMm: number;
  fill: string;
  materialId?: FloorMaterialId;
}

export type FurnitureCategory =
  | 'living'
  | 'bedroom'
  | 'dining-kitchen'
  | 'bathroom'
  | 'puja'
  | 'people'
  | 'circulation';

export type FurnitureMaterialId =
  | 'default'
  | 'oak'
  | 'walnut'
  | 'cream-linen'
  | 'charcoal'
  | 'navy-velvet'
  | 'sage'
  | 'marble'
  | 'matte-black';

export interface FurnitureItem {
  id: string;
  catalogId: string;
  name: string;
  category: FurnitureCategory;
  x: number; // center x in mm
  y: number; // center y in mm
  widthMm: number;
  depthMm: number;
  heightMm: number;
  rotationDeg: number;
  materialId?: FurnitureMaterialId;
  stairTurn?: 'left' | 'right';
  stairFlightWidthMm?: number;
  stairReverse?: boolean;
  cabinetMirror?: boolean;
  cabinetCounterDepthMm?: number;
  cabinetWingLengthMm?: number;
  cabinetSinkType?: 'none' | 'single' | 'double';
  cabinetSinkSide?: 'left' | 'center' | 'right';
  cabinetShowHob?: boolean;
  cabinetUpperCabinets?: boolean;
  cabinetStoolCount?: number;
  cabinetRaisedLedge?: boolean;
}

export interface FloorPlanProject {
  id: string;
  userId?: string;
  shareId?: string | null;
  name: string;
  config: ProjectConfig;
  walls: WallSegment[];
  openings: Opening[];
  rooms: RoomZone[];
  furniture: FurnitureItem[];
  pillars?: StructuralPillar[];
  mepItems?: MepItem[];
  mepRuns?: MepRun[];
  underlay?: BlueprintUnderlay | null;
  floors?: FloorLevel[];
  activeFloorIndex?: number;
  createdAt: string;
  updatedAt: string;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  createdAt?: string;
}
