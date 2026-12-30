import { create } from 'zustand';
import type {
  BlueprintUnderlay,
  FloorLevel,
  FloorMaterialId,
  FloorPlanProject,
  FurnitureItem,
  LShapeCorner,
  MepItem,
  MepItemType,
  MepRun,
  MepRunType,
  Opening,
  OpeningType,
  Point2D,
  ProjectConfig,
  RoomType,
  RoomZone,
  StructuralPillar,
  UnitType,
  WallRole,
  WallSegment,
} from '../types/floorplan.ts';
import { generateAutoFurnishForRoom } from '../core/autoFurnish.ts';
import {
  computeFinishTierMaterials,
  type FinishTierId,
} from '../core/budgetOptimizer.ts';
import {
  closestPointOnSegment,
  dist,
  lerp,
  normalize,
  pointInPolygon,
  sub,
} from '../core/geometry.ts';
import { generateBoundaryWalls } from '../core/plotGenerator.ts';
import {
  autoRouteElectrical,
  autoRoutePlumbing,
  type MepAutoRouteResult,
} from '../core/mepAutoRouter.ts';
import { detectRooms, getRoomFill } from '../core/roomDetector.ts';
import { resizeRoomByDimensions } from '../core/roomResize.ts';
import {
  swapRoomsInFloor,
  transformRoomContentsInPlace,
  type RoomContentTransformMode,
} from '../core/roomSwap.ts';
import { createWallId } from '../core/shapes.ts';
import {
  addShapeWallsWithMerge,
  addWallWithMerge,
  moveWallEndpoint,
  moveWallWhole,
} from '../core/wallOps.ts';
import {
  buildMergedCompoundStairItem,
  computeJoinedPoseWithPartner,
  splitCompoundStairToFlights,
} from '../core/stairs.ts';
import {
  applyDeterministicVastuFixesOnCopy,
  type VastuAutoFixResult,
} from '../core/vastuAutoFix.ts';

export type StudioTool =
  | 'select'
  | 'wall'
  | 'shape'
  | 'opening'
  | 'furniture'
  | 'pillar'
  | 'mep'
  | 'blueprint'
  | 'measure'
  | 'pan';

export type ShapePresetKind = 'square' | 'rectangle' | 'l-shape' | 'u-shape';

interface HistorySnapshot {
  config: ProjectConfig;
  walls: WallSegment[];
  openings: Opening[];
  rooms: RoomZone[];
  furniture: FurnitureItem[];
  pillars: StructuralPillar[];
  mepItems: MepItem[];
  mepRuns: MepRun[];
  floors: FloorLevel[];
  activeFloorIndex: number;
}

export interface CameraState {
  panX: number;
  panY: number;
  zoomPxPerMm: number;
}

interface StudioState {
  project: FloorPlanProject | null;
  past: HistorySnapshot[];
  future: HistorySnapshot[];

  activeTool: StudioTool;
  drawWallRole: WallRole;
  wallChainMode: boolean;
  customDrawThicknessMm: number | null;
  activeShapeKind: ShapePresetKind;
  shapeRotationCorner: LShapeCorner;
  activeOpeningType: OpeningType;
  activeCatalogFurnitureId: string;
  activePillarShape: 'square' | 'round';
  activePillarSizeMm: number;
  calibratingBlueprint: boolean;

  selectedWallId: string | null;
  selectedOpeningId: string | null;
  selectedFurnitureId: string | null;
  selectedRoomId: string | null;
  selectedPillarId: string | null;
  swapPickSourceRoomId: string | null;
  activeSmartPanel: 'budget' | 'nbc' | 'climate' | 'tour' | 'render' | null;
  tourFocusTarget: {
    roomId: string;
    centerMm: Point2D;
    nonce: number;
  } | null;

  viewMode: '2d' | 'split' | '3d';
  showAllFloors3D: boolean;
  gridEnabled: boolean;
  snapEnabled: boolean;
  orthoEnabled: boolean;
  dimensionsEnabled: boolean;
  saveStatus: 'saved' | 'saving' | 'dirty' | 'error';
  camera: CameraState;

  loadProject: (proj: FloorPlanProject) => void;
  setCamera: (cam: CameraState) => void;
  fitToViewport: (widthPx: number, heightPx: number) => void;

  setTool: (tool: StudioTool) => void;
  setActiveSmartPanel: (
    panel: 'budget' | 'nbc' | 'climate' | 'tour' | 'render' | null
  ) => void;
  triggerTourFocus: (roomId: string, centerMm: Point2D) => void;
  setDrawWallRole: (role: WallRole) => void;
  setWallChainMode: (chain: boolean) => void;
  setCustomDrawThicknessMm: (mm: number | null) => void;
  setActiveShapeKind: (kind: ShapePresetKind) => void;
  cycleShapeCorner: () => void;
  setActiveOpeningType: (type: OpeningType) => void;
  setActiveCatalogFurnitureId: (id: string) => void;
  setActivePillarShape: (shape: 'square' | 'round') => void;
  setActivePillarSizeMm: (mm: number) => void;
  setCalibratingBlueprint: (active: boolean) => void;

  setViewMode: (mode: '2d' | 'split' | '3d') => void;
  toggleAllFloors3D: () => void;
  setSunHour: (hour: number) => void;
  toggleGrid: () => void;
  toggleSnap: () => void;
  toggleOrtho: () => void;
  toggleDimensions: () => void;

  selectWall: (id: string | null) => void;
  selectOpening: (id: string | null) => void;
  selectFurniture: (id: string | null) => void;
  selectRoom: (id: string | null) => void;
  selectPillar: (id: string | null) => void;
  clearSelection: () => void;
  setSwapPickSourceRoomId: (id: string | null) => void;

  setSaveStatus: (status: StudioState['saveStatus']) => void;
  renameProject: (name: string) => void;
  setUnit: (unit: UnitType) => void;
  updateConfig: (patch: Partial<ProjectConfig>, rebuildBoundary?: boolean) => void;

  commitWall: (start: Point2D, end: Point2D, thicknessOverrideMm?: number) => void;
  commitShapeWalls: (shapeWalls: WallSegment[]) => void;
  beginDragSnapshot: () => void;
  previewMoveWallEndpoint: (
    wallId: string,
    endWhich: 'start' | 'end',
    nextPt: Point2D,
    initialWalls?: WallSegment[]
  ) => void;
  previewMoveWallWhole: (
    wallId: string,
    deltaMm: Point2D,
    initialWalls: WallSegment[]
  ) => void;
  finalizeWallGeometryChange: () => void;

  updateWall: (
    wallId: string,
    patch: Partial<WallSegment> & { newLengthMm?: number }
  ) => void;
  splitWallAtMidpoint: (wallId: string) => void;
  deleteWall: (wallId: string) => void;

  addOpening: (opening: Omit<Opening, 'id'>) => void;
  previewMoveOpening: (id: string, wallId: string, offsetRatio: number) => void;
  commitOpeningMove: (
    id: string,
    origOpening: Opening,
    nextWallId: string,
    nextOffsetRatio: number
  ) => void;
  updateOpening: (id: string, patch: Partial<Opening>) => void;
  deleteOpening: (id: string) => void;

  addFurniture: (item: Omit<FurnitureItem, 'id'>) => void;
  autoFurnishRoom: (roomId: string) => number;
  clearRoomFurniture: (roomId: string) => void;
  setShareId: (shareId: string | null) => void;
  previewMoveFurniture: (id: string, x: number, y: number) => void;
  updateFurniture: (id: string, patch: Partial<FurnitureItem>) => void;
  duplicateFurniture: (id: string) => void;
  deleteFurniture: (id: string) => void;
  joinStaircases: (selectedId: string, partnerId: string) => void;
  mergeStaircases: (firstId: string, secondId: string) => boolean;
  splitStaircase: (id: string) => boolean;

  addPillar: (pillar: Omit<StructuralPillar, 'id'>) => void;
  previewMovePillar: (id: string, x: number, y: number) => void;
  updatePillar: (id: string, patch: Partial<StructuralPillar>) => void;
  deletePillar: (id: string) => void;

  setUnderlay: (underlay: BlueprintUnderlay | null) => void;
  updateUnderlay: (patch: Partial<BlueprintUnderlay>) => void;
  calibrateUnderlayScale: (measuredDistMm: number, realDistMm: number) => void;

  addFloor: (copyBoundaryFromBelow: boolean) => void;
  switchFloor: (index: number) => void;
  renameFloor: (index: number, name: string) => void;
  deleteFloor: (index: number) => void;

  updateRoom: (
    id: string,
    patch: { name?: string; type?: RoomType; materialId?: FloorMaterialId }
  ) => void;
  resizeRoomDimensions: (
    id: string,
    target: { widthMm?: number; heightMm?: number }
  ) => boolean;
  swapRooms: (sourceRoomId: string, targetRoomId: string) => boolean;
  transformRoomContents: (
    roomId: string,
    mode: RoomContentTransformMode
  ) => boolean;
  applyVastuFixes: (targetRoomId?: string) => VastuAutoFixResult | null;
  applyFinishTier: (tierId: FinishTierId) => void;

  showVastuGrid: boolean;
  showMepLayer: boolean;
  showBelowGhost: boolean;
  autoWireOnMepEdit: boolean;
  lastMepRouteReport: {
    kind: 'electrical' | 'plumbing';
    message: string;
    warnings: string[];
  } | null;
  activeMepType: MepItemType;
  activeMepRunType: MepRunType;
  selectedMepId: string | null;
  selectedMepRunId: string | null;

  toggleVastuGrid: () => void;
  toggleMepLayer: () => void;
  toggleBelowGhost: () => void;
  setAutoWireOnMepEdit: (enabled: boolean) => void;
  autoRouteElectricalLayout: () => MepAutoRouteResult | null;
  autoRoutePlumbingLayout: () => MepAutoRouteResult | null;
  clearAutoMepRoutes: () => void;
  setActiveMepType: (t: MepItemType) => void;
  setActiveMepRunType: (t: MepRunType) => void;
  selectMep: (id: string | null) => void;
  selectMepRun: (id: string | null) => void;
  addMepItem: (item: Omit<MepItem, 'id'>) => void;
  previewMoveMepItem: (id: string, x: number, y: number) => void;
  updateMepItem: (id: string, patch: Partial<MepItem>) => void;
  deleteMepItem: (id: string) => void;
  addMepRun: (run: Omit<MepRun, 'id'>) => void;
  deleteMepRun: (id: string) => void;
  applyGeneratedFloorPlan: (generated: {
    config?: Partial<ProjectConfig>;
    walls: WallSegment[];
    openings: Opening[];
    furniture: FurnitureItem[];
    roomHints?: Array<{ x: number; y: number; name: string; type: RoomType }>;
  }) => void;
  addTracedWalls: (
    walls: Array<{
      start: Point2D;
      end: Point2D;
      thicknessMm?: number;
      role?: WallRole;
    }>
  ) => number;

  undo: () => void;
  redo: () => void;
}

const CORNERS: LShapeCorner[] = ['tr', 'br', 'bl', 'tl'];

function ensureFloors(proj: FloorPlanProject): {
  floors: FloorLevel[];
  activeFloorIndex: number;
} {
  if (proj.floors && proj.floors.length > 0) {
    const idx = Math.max(
      0,
      Math.min(proj.activeFloorIndex ?? 0, proj.floors.length - 1)
    );
    return { floors: proj.floors, activeFloorIndex: idx };
  }
  const initialFloor: FloorLevel = {
    id: 'floor-0',
    name: 'Ground Floor',
    levelIndex: 0,
    floorHeightMm: proj.config.defaultWallHeightMm,
    walls: proj.walls,
    openings: proj.openings ?? [],
    rooms: proj.rooms ?? [],
    furniture: proj.furniture ?? [],
    pillars: proj.pillars ?? [],
    mepItems: proj.mepItems ?? [],
    mepRuns: proj.mepRuns ?? [],
  };
  return { floors: [initialFloor], activeFloorIndex: 0 };
}

function applyFloorPatch(
  proj: FloorPlanProject,
  patch: Partial<
    Pick<
      FloorPlanProject,
      'walls' | 'openings' | 'rooms' | 'furniture' | 'pillars' | 'mepItems' | 'mepRuns'
    >
  >,
  nextConfig?: ProjectConfig
): FloorPlanProject {
  const { floors, activeFloorIndex } = ensureFloors(proj);
  const nextWalls = patch.walls ?? proj.walls;
  const nextOpenings = patch.openings ?? proj.openings;
  const nextRooms = patch.rooms ?? proj.rooms;
  const nextFurniture = patch.furniture ?? proj.furniture;
  const nextPillars = patch.pillars ?? proj.pillars ?? [];
  const nextMepItems = patch.mepItems ?? proj.mepItems ?? [];
  const nextMepRuns = patch.mepRuns ?? proj.mepRuns ?? [];
  const cfg = nextConfig ?? proj.config;

  const updatedFloors = floors.map((fl, i) =>
    i === activeFloorIndex
      ? {
          ...fl,
          floorHeightMm: cfg.defaultWallHeightMm,
          walls: nextWalls,
          openings: nextOpenings,
          rooms: nextRooms,
          furniture: nextFurniture,
          pillars: nextPillars,
          mepItems: nextMepItems,
          mepRuns: nextMepRuns,
        }
      : fl
  );

  return {
    ...proj,
    config: cfg,
    walls: nextWalls,
    openings: nextOpenings,
    rooms: nextRooms,
    furniture: nextFurniture,
    pillars: nextPillars,
    mepItems: nextMepItems,
    mepRuns: nextMepRuns,
    floors: updatedFloors,
    activeFloorIndex,
  };
}

function takeSnapshot(project: FloorPlanProject): HistorySnapshot {
  const { floors, activeFloorIndex } = ensureFloors(project);
  return structuredClone({
    config: project.config,
    walls: project.walls,
    openings: project.openings,
    rooms: project.rooms,
    furniture: project.furniture,
    pillars: project.pillars ?? [],
    mepItems: project.mepItems ?? [],
    mepRuns: project.mepRuns ?? [],
    floors,
    activeFloorIndex,
  });
}

function pushPast(
  state: StudioState
): { past: HistorySnapshot[]; future: HistorySnapshot[] } {
  if (!state.project) return { past: state.past, future: [] };
  const nextPast = [...state.past.slice(-39), takeSnapshot(state.project)];
  return { past: nextPast, future: [] };
}

export const useStudioStore = create<StudioState>((set, get) => ({
  project: null,
  past: [],
  future: [],

  activeTool: 'select',
  drawWallRole: 'interior',
  wallChainMode: true,
  customDrawThicknessMm: null,
  activeShapeKind: 'rectangle',
  shapeRotationCorner: 'tr',
  activeOpeningType: 'door-single',
  activeCatalogFurnitureId: 'sofa-3seat',
  activePillarShape: 'square',
  activePillarSizeMm: 300,
  calibratingBlueprint: false,

  selectedWallId: null,
  selectedOpeningId: null,
  selectedFurnitureId: null,
  selectedRoomId: null,
  selectedPillarId: null,
  swapPickSourceRoomId: null,
  activeSmartPanel: null,
  tourFocusTarget: null,
  selectedMepId: null,
  selectedMepRunId: null,

  viewMode: '2d',
  showAllFloors3D: true,
  showVastuGrid: false,
  showMepLayer: false,
  showBelowGhost: true,
  autoWireOnMepEdit: true,
  lastMepRouteReport: null,
  activeMepType: 'switchboard',
  activeMepRunType: 'electrical-conduit',
  gridEnabled: true,
  snapEnabled: true,
  orthoEnabled: true,
  dimensionsEnabled: true,
  saveStatus: 'saved',
  camera: { panX: 80, panY: 80, zoomPxPerMm: 0.04 },

  loadProject: (proj) => {
    const { floors, activeFloorIndex } = ensureFloors(proj);
    const activeFloor = floors[activeFloorIndex];
    const walls = activeFloor?.walls ?? proj.walls;
    const rooms = detectRooms(walls, activeFloor?.rooms ?? proj.rooms ?? []);
    const normalized: FloorPlanProject = {
      ...proj,
      config: {
        ...proj.config,
        defaultDoorHeightMm: proj.config.defaultDoorHeightMm ?? 2133.6,
      },
      walls,
      openings: activeFloor?.openings ?? proj.openings ?? [],
      furniture: activeFloor?.furniture ?? proj.furniture ?? [],
      pillars: activeFloor?.pillars ?? proj.pillars ?? [],
      mepItems: activeFloor?.mepItems ?? proj.mepItems ?? [],
      mepRuns: activeFloor?.mepRuns ?? proj.mepRuns ?? [],
      rooms,
      floors: floors.map((fl, i) =>
        i === activeFloorIndex
          ? {
              ...fl,
              rooms,
              mepItems: fl.mepItems ?? proj.mepItems ?? [],
              mepRuns: fl.mepRuns ?? proj.mepRuns ?? [],
            }
          : fl
      ),
      activeFloorIndex,
    };
    set({
      project: normalized,
      past: [],
      future: [],
      selectedWallId: null,
      selectedOpeningId: null,
      selectedFurnitureId: null,
      selectedRoomId: null,
      selectedPillarId: null,
      swapPickSourceRoomId: null,
      selectedMepId: null,
      selectedMepRunId: null,
      lastMepRouteReport: null,
      calibratingBlueprint: false,
      saveStatus: 'saved',
    });
  },

  setCamera: (camera) => set({ camera }),

  fitToViewport: (widthPx, heightPx) => {
    const proj = get().project;
    if (!proj || widthPx < 20 || heightPx < 20) return;

    let minX = 0;
    let minY = 0;
    let maxX = proj.config.breadthMm;
    let maxY = proj.config.lengthMm;

    for (const w of proj.walls) {
      minX = Math.min(minX, w.start.x, w.end.x);
      minY = Math.min(minY, w.start.y, w.end.y);
      maxX = Math.max(maxX, w.start.x, w.end.x);
      maxY = Math.max(maxY, w.start.y, w.end.y);
    }

    const spanX = Math.max(1000, maxX - minX);
    const spanY = Math.max(1000, maxY - minY);
    const pad = 110;
    const zoom = Math.min(
      Math.max(20, widthPx - pad * 2) / spanX,
      Math.max(20, heightPx - pad * 2) / spanY
    );
    const panX = (widthPx - spanX * zoom) / 2 - minX * zoom;
    const panY = (heightPx - spanY * zoom) / 2 - minY * zoom;

    set({ camera: { panX, panY, zoomPxPerMm: zoom } });
  },

  setTool: (activeTool) =>
    set({
      activeTool,
      activeSmartPanel: null,
      calibratingBlueprint: false,
      swapPickSourceRoomId: null,
    }),
  setActiveSmartPanel: (panel) =>
    set((s) => ({
      activeSmartPanel: panel,
      // Close secondary ToolRail drawer if opening a left-anchored smart panel
      activeTool:
        panel !== null &&
        (s.activeTool === 'wall' ||
          s.activeTool === 'shape' ||
          s.activeTool === 'opening' ||
          s.activeTool === 'furniture' ||
          s.activeTool === 'pillar' ||
          s.activeTool === 'mep' ||
          s.activeTool === 'blueprint')
          ? 'select'
          : s.activeTool,
    })),
  triggerTourFocus: (roomId, centerMm) =>
    set({
      selectedRoomId: roomId,
      selectedWallId: null,
      selectedOpeningId: null,
      selectedFurnitureId: null,
      tourFocusTarget: {
        roomId,
        centerMm,
        nonce: Date.now(),
      },
    }),
  setDrawWallRole: (drawWallRole) => set({ drawWallRole }),
  setWallChainMode: (wallChainMode) => set({ wallChainMode }),
  setCustomDrawThicknessMm: (customDrawThicknessMm) =>
    set({ customDrawThicknessMm }),
  setActiveShapeKind: (activeShapeKind) => set({ activeShapeKind }),
  cycleShapeCorner: () =>
    set((s) => ({
      shapeRotationCorner:
        CORNERS[(CORNERS.indexOf(s.shapeRotationCorner) + 1) % CORNERS.length],
    })),
  setActiveOpeningType: (activeOpeningType) => set({ activeOpeningType }),
  setActiveCatalogFurnitureId: (activeCatalogFurnitureId) =>
    set({ activeCatalogFurnitureId }),
  setActivePillarShape: (activePillarShape) => set({ activePillarShape }),
  setActivePillarSizeMm: (activePillarSizeMm) => set({ activePillarSizeMm }),
  setCalibratingBlueprint: (calibratingBlueprint) =>
    set({ calibratingBlueprint }),

  setViewMode: (viewMode) => set({ viewMode }),
  toggleAllFloors3D: () =>
    set((s) => ({ showAllFloors3D: !s.showAllFloors3D })),
  setSunHour: (hour) =>
    set((s) => {
      if (!s.project) return s;
      return {
        project: {
          ...s.project,
          config: { ...s.project.config, sunHour: hour },
        },
        saveStatus: 'dirty',
      };
    }),
  toggleGrid: () => set((s) => ({ gridEnabled: !s.gridEnabled })),
  toggleSnap: () => set((s) => ({ snapEnabled: !s.snapEnabled })),
  toggleOrtho: () => set((s) => ({ orthoEnabled: !s.orthoEnabled })),
  toggleDimensions: () =>
    set((s) => ({ dimensionsEnabled: !s.dimensionsEnabled })),

  selectWall: (id) =>
    set({
      selectedWallId: id,
      selectedOpeningId: null,
      selectedFurnitureId: null,
      selectedRoomId: null,
      selectedPillarId: null,
      swapPickSourceRoomId: null,
    }),
  selectOpening: (id) =>
    set({
      selectedWallId: null,
      selectedOpeningId: id,
      selectedFurnitureId: null,
      selectedRoomId: null,
      selectedPillarId: null,
      swapPickSourceRoomId: null,
    }),
  selectFurniture: (id) =>
    set({
      selectedWallId: null,
      selectedOpeningId: null,
      selectedFurnitureId: id,
      selectedRoomId: null,
      selectedPillarId: null,
      swapPickSourceRoomId: null,
    }),
  selectRoom: (id) =>
    set({
      selectedWallId: null,
      selectedOpeningId: null,
      selectedFurnitureId: null,
      selectedRoomId: id,
      selectedPillarId: null,
      swapPickSourceRoomId: null,
    }),
  selectPillar: (id) =>
    set({
      selectedWallId: null,
      selectedOpeningId: null,
      selectedFurnitureId: null,
      selectedRoomId: null,
      selectedPillarId: id,
      swapPickSourceRoomId: null,
    }),
  clearSelection: () =>
    set({
      selectedWallId: null,
      selectedOpeningId: null,
      selectedFurnitureId: null,
      selectedRoomId: null,
      selectedPillarId: null,
      swapPickSourceRoomId: null,
    }),
  setSwapPickSourceRoomId: (swapPickSourceRoomId) =>
    set({ swapPickSourceRoomId }),

  setSaveStatus: (saveStatus) => set({ saveStatus }),

  renameProject: (name) =>
    set((s) => {
      if (!s.project) return s;
      return {
        project: { ...s.project, name },
        saveStatus: 'dirty',
      };
    }),

  setUnit: (unit) =>
    set((s) => {
      if (!s.project) return s;
      return {
        project: {
          ...s.project,
          config: { ...s.project.config, unit },
        },
        saveStatus: 'dirty',
      };
    }),

  updateConfig: (patch, rebuildBoundary = false) =>
    set((s) => {
      if (!s.project) return s;
      const hist = pushPast(s);
      const nextConfig: ProjectConfig = { ...s.project.config, ...patch };

      let nextWalls = s.project.walls.map((w) => {
        let updated = { ...w };
        if (
          patch.boundaryWallWidthMm !== undefined &&
          w.role === 'boundary' &&
          !w.customThickness
        ) {
          updated.thicknessMm = patch.boundaryWallWidthMm;
        }
        if (
          patch.innerWallWidthMm !== undefined &&
          w.role === 'interior' &&
          !w.customThickness
        ) {
          updated.thicknessMm = patch.innerWallWidthMm;
        }
        if (patch.defaultWallHeightMm !== undefined && !w.customHeight) {
          updated.heightMm = patch.defaultWallHeightMm;
        }
        return updated;
      });

      if (rebuildBoundary) {
        const interiorOnly = nextWalls.filter((w) => w.role !== 'boundary');
        const rebuiltBoundary = generateBoundaryWalls(nextConfig);
        nextWalls = [...rebuiltBoundary, ...interiorOnly];
      }

      const validWallIds = new Set(nextWalls.map((w) => w.id));
      const nextOpenings = s.project.openings.filter((o) =>
        validWallIds.has(o.wallId)
      );
      const nextRooms = detectRooms(nextWalls, s.project.rooms);

      return {
        ...hist,
        project: applyFloorPatch(
          s.project,
          { walls: nextWalls, openings: nextOpenings, rooms: nextRooms },
          nextConfig
        ),
        saveStatus: 'dirty',
      };
    }),

  commitWall: (start, end, thicknessOverrideMm) =>
    set((s) => {
      if (!s.project) return s;
      if (dist(start, end) < 30) return s;
      const hist = pushPast(s);

      const role = s.drawWallRole;
      const thicknessMm =
        role === 'divider'
          ? 24
          : thicknessOverrideMm ??
            s.customDrawThicknessMm ??
            (role === 'boundary'
              ? s.project.config.boundaryWallWidthMm
              : s.project.config.innerWallWidthMm);

      const newWall: WallSegment = {
        id: createWallId(role === 'divider' ? 'div' : 'wall'),
        start: { ...start },
        end: { ...end },
        thicknessMm,
        heightMm: s.project.config.defaultWallHeightMm,
        role,
        alignment: 'center',
        customThickness: Boolean(s.customDrawThicknessMm),
      };

      const nextWalls = addWallWithMerge(s.project.walls, newWall);
      const nextRooms = detectRooms(nextWalls, s.project.rooms);

      return {
        ...hist,
        project: applyFloorPatch(s.project, {
          walls: nextWalls,
          rooms: nextRooms,
        }),
        saveStatus: 'dirty',
      };
    }),

  commitShapeWalls: (shapeWalls) =>
    set((s) => {
      if (!s.project || shapeWalls.length === 0) return s;
      const hist = pushPast(s);
      const nextWalls = addShapeWallsWithMerge(s.project.walls, shapeWalls);
      const nextRooms = detectRooms(nextWalls, s.project.rooms);
      return {
        ...hist,
        project: applyFloorPatch(s.project, {
          walls: nextWalls,
          rooms: nextRooms,
        }),
        saveStatus: 'dirty',
      };
    }),

  beginDragSnapshot: () =>
    set((s) => {
      if (!s.project) return s;
      return pushPast(s);
    }),

  previewMoveWallEndpoint: (wallId, endWhich, nextPt, initialWalls) =>
    set((s) => {
      if (!s.project) return s;
      const baseWalls = initialWalls ?? s.project.walls;
      const nextWalls = moveWallEndpoint(baseWalls, wallId, endWhich, nextPt);
      if (nextWalls === baseWalls) return s;

      return {
        project: applyFloorPatch(s.project, { walls: nextWalls }),
        saveStatus: 'dirty',
      };
    }),

  previewMoveWallWhole: (wallId, deltaMm, initialWalls) =>
    set((s) => {
      if (!s.project) return s;
      const nextWalls = moveWallWhole(initialWalls, wallId, deltaMm);

      return {
        project: applyFloorPatch(s.project, { walls: nextWalls }),
        saveStatus: 'dirty',
      };
    }),

  finalizeWallGeometryChange: () =>
    set((s) => {
      if (!s.project) return s;
      const nextRooms = detectRooms(s.project.walls, s.project.rooms);
      return {
        project: applyFloorPatch(s.project, { rooms: nextRooms }),
        saveStatus: 'dirty',
      };
    }),

  updateWall: (wallId, patch) =>
    set((s) => {
      if (!s.project) return s;
      const hist = pushPast(s);

      const nextWalls = s.project.walls.map((w) => {
        if (w.id !== wallId) return w;
        const next = { ...w, ...patch };
        if (patch.newLengthMm && patch.newLengthMm >= 50) {
          const dir = normalize(sub(w.end, w.start));
          next.end = {
            x: w.start.x + dir.x * patch.newLengthMm,
            y: w.start.y + dir.y * patch.newLengthMm,
          };
        }
        delete (next as { newLengthMm?: number }).newLengthMm;
        return next;
      });

      const nextRooms = detectRooms(nextWalls, s.project.rooms);
      return {
        ...hist,
        project: applyFloorPatch(s.project, {
          walls: nextWalls,
          rooms: nextRooms,
        }),
        saveStatus: 'dirty',
      };
    }),

  splitWallAtMidpoint: (wallId) =>
    set((s) => {
      if (!s.project) return s;
      const target = s.project.walls.find((w) => w.id === wallId);
      if (!target || dist(target.start, target.end) < 200) return s;
      const hist = pushPast(s);
      const mid = lerp(target.start, target.end, 0.5);
      const nextWalls = s.project.walls.flatMap((w) => {
        if (w.id !== wallId) return [w];
        return [
          { ...w, end: mid },
          { ...w, id: createWallId('wall'), start: mid },
        ];
      });
      const nextRooms = detectRooms(nextWalls, s.project.rooms);
      return {
        ...hist,
        project: applyFloorPatch(s.project, {
          walls: nextWalls,
          rooms: nextRooms,
        }),
        saveStatus: 'dirty',
      };
    }),

  deleteWall: (wallId) =>
    set((s) => {
      if (!s.project) return s;
      const hist = pushPast(s);
      const nextWalls = s.project.walls.filter((w) => w.id !== wallId);
      const nextOpenings = s.project.openings.filter((o) => o.wallId !== wallId);
      const nextRooms = detectRooms(nextWalls, s.project.rooms);
      return {
        ...hist,
        selectedWallId: s.selectedWallId === wallId ? null : s.selectedWallId,
        project: applyFloorPatch(s.project, {
          walls: nextWalls,
          openings: nextOpenings,
          rooms: nextRooms,
        }),
        saveStatus: 'dirty',
      };
    }),

  addOpening: (opening) =>
    set((s) => {
      if (!s.project) return s;
      const host = s.project.walls.find((w) => w.id === opening.wallId);
      if (!host) return s;
      const hist = pushPast(s);
      const created: Opening = {
        ...opening,
        id: createWallId('open'),
      };
      return {
        ...hist,
        selectedOpeningId: created.id,
        selectedWallId: null,
        selectedFurnitureId: null,
        selectedRoomId: null,
        selectedPillarId: null,
        project: applyFloorPatch(s.project, {
          openings: [...s.project.openings, created],
        }),
        saveStatus: 'dirty',
      };
    }),

  previewMoveOpening: (id, wallId, offsetRatio) =>
    set((s) => {
      if (!s.project) return s;
      return {
        project: applyFloorPatch(s.project, {
          openings: s.project.openings.map((o) =>
            o.id === id ? { ...o, wallId, offsetRatio } : o
          ),
        }),
        saveStatus: 'dirty',
      };
    }),

  commitOpeningMove: (id, origOpening, nextWallId, nextOffsetRatio) =>
    set((s) => {
      if (!s.project) return s;
      const host = s.project.walls.find((w) => w.id === nextWallId);
      const unchanged =
        nextWallId === origOpening.wallId &&
        Math.abs(nextOffsetRatio - origOpening.offsetRatio) < 1e-4;
      if (!host || unchanged) {
        return {
          project: applyFloorPatch(s.project, {
            openings: s.project.openings.map((o) =>
              o.id === id ? origOpening : o
            ),
          }),
        };
      }

      const preOpenings = s.project.openings.map((o) =>
        o.id === id ? origOpening : o
      );
      const preProject = applyFloorPatch(s.project, { openings: preOpenings });
      const nextPast = [...s.past.slice(-39), takeSnapshot(preProject)];

      return {
        past: nextPast,
        future: [],
        selectedOpeningId: id,
        project: applyFloorPatch(s.project, {
          openings: s.project.openings.map((o) =>
            o.id === id
              ? { ...origOpening, wallId: nextWallId, offsetRatio: nextOffsetRatio }
              : o
          ),
        }),
        saveStatus: 'dirty',
      };
    }),

  updateOpening: (id, patch) =>
    set((s) => {
      if (!s.project) return s;
      const hist = pushPast(s);
      return {
        ...hist,
        project: applyFloorPatch(s.project, {
          openings: s.project.openings.map((o) =>
            o.id === id ? { ...o, ...patch } : o
          ),
        }),
        saveStatus: 'dirty',
      };
    }),

  deleteOpening: (id) =>
    set((s) => {
      if (!s.project) return s;
      const hist = pushPast(s);
      return {
        ...hist,
        selectedOpeningId: s.selectedOpeningId === id ? null : s.selectedOpeningId,
        project: applyFloorPatch(s.project, {
          openings: s.project.openings.filter((o) => o.id !== id),
        }),
        saveStatus: 'dirty',
      };
    }),

  addFurniture: (item) =>
    set((s) => {
      if (!s.project) return s;
      const hist = pushPast(s);
      const created: FurnitureItem = {
        ...item,
        id: createWallId('furn'),
      };
      return {
        ...hist,
        selectedFurnitureId: created.id,
        selectedWallId: null,
        selectedOpeningId: null,
        selectedRoomId: null,
        selectedPillarId: null,
        project: applyFloorPatch(s.project, {
          furniture: [...s.project.furniture, created],
        }),
        saveStatus: 'dirty',
      };
    }),

  autoFurnishRoom: (roomId) => {
    const state = get();
    if (!state.project) return 0;
    const room = state.project.rooms.find((r) => r.id === roomId);
    if (!room) return 0;

    const generated = generateAutoFurnishForRoom(
      room,
      state.project.walls,
      state.project.openings
    );
    if (generated.length === 0) return 0;

    const hist = pushPast(state);
    // Replace existing items inside this room cleanly so re-clicking Auto-Furnish updates cleanly
    const outsideRoom = state.project.furniture.filter(
      (f) => !pointInPolygon({ x: f.x, y: f.y }, room.polygon)
    );
    const created: FurnitureItem[] = generated.map((item) => ({
      ...item,
      id: createWallId('furn'),
    }));

    set({
      ...hist,
      project: applyFloorPatch(state.project, {
        furniture: [...outsideRoom, ...created],
      }),
      saveStatus: 'dirty',
    });
    return created.length;
  },

  clearRoomFurniture: (roomId) =>
    set((s) => {
      if (!s.project) return s;
      const room = s.project.rooms.find((r) => r.id === roomId);
      if (!room) return s;
      const hist = pushPast(s);
      const remaining = s.project.furniture.filter(
        (f) => !pointInPolygon({ x: f.x, y: f.y }, room.polygon)
      );
      return {
        ...hist,
        project: applyFloorPatch(s.project, { furniture: remaining }),
        saveStatus: 'dirty',
      };
    }),

  setShareId: (shareId) =>
    set((s) => {
      if (!s.project) return s;
      return {
        project: { ...s.project, shareId },
      };
    }),

  previewMoveFurniture: (id, x, y) =>
    set((s) => {
      if (!s.project) return s;
      return {
        project: applyFloorPatch(s.project, {
          furniture: s.project.furniture.map((f) =>
            f.id === id ? { ...f, x, y } : f
          ),
        }),
        saveStatus: 'dirty',
      };
    }),

  updateFurniture: (id, patch) =>
    set((s) => {
      if (!s.project) return s;
      const hist = pushPast(s);
      return {
        ...hist,
        project: applyFloorPatch(s.project, {
          furniture: s.project.furniture.map((f) =>
            f.id === id ? { ...f, ...patch } : f
          ),
        }),
        saveStatus: 'dirty',
      };
    }),

  duplicateFurniture: (id) =>
    set((s) => {
      if (!s.project) return s;
      const src = s.project.furniture.find((f) => f.id === id);
      if (!src) return s;
      const hist = pushPast(s);
      const copy: FurnitureItem = {
        ...src,
        id: createWallId('furn'),
        x: src.x + 350,
        y: src.y + 350,
      };
      return {
        ...hist,
        selectedFurnitureId: copy.id,
        project: applyFloorPatch(s.project, {
          furniture: [...s.project.furniture, copy],
        }),
        saveStatus: 'dirty',
      };
    }),

  deleteFurniture: (id) =>
    set((s) => {
      if (!s.project) return s;
      const hist = pushPast(s);
      return {
        ...hist,
        selectedFurnitureId:
          s.selectedFurnitureId === id ? null : s.selectedFurnitureId,
        project: applyFloorPatch(s.project, {
          furniture: s.project.furniture.filter((f) => f.id !== id),
        }),
        saveStatus: 'dirty',
      };
    }),

  joinStaircases: (selectedId, partnerId) =>
    set((s) => {
      if (!s.project) return s;
      const moving = s.project.furniture.find((f) => f.id === selectedId);
      const anchor = s.project.furniture.find((f) => f.id === partnerId);
      if (!moving || !anchor) return s;
      const pose = computeJoinedPoseWithPartner(moving, anchor);
      const hist = pushPast(s);
      return {
        ...hist,
        project: applyFloorPatch(s.project, {
          furniture: s.project.furniture.map((f) =>
            f.id === selectedId ? { ...f, ...pose } : f
          ),
        }),
        saveStatus: 'dirty',
      };
    }),

  mergeStaircases: (firstId, secondId) => {
    const s = get();
    if (!s.project) return false;
    const a = s.project.furniture.find((f) => f.id === firstId);
    const b = s.project.furniture.find((f) => f.id === secondId);
    if (!a || !b) return false;
    const merged = buildMergedCompoundStairItem(a, b);
    if (!merged) return false;
    const hist = pushPast(s);
    const created: FurnitureItem = { ...merged, id: createWallId('furn') };
    const remaining = s.project.furniture.filter(
      (f) => f.id !== firstId && f.id !== secondId
    );
    set({
      ...hist,
      selectedFurnitureId: created.id,
      project: applyFloorPatch(s.project, {
        furniture: [...remaining, created],
      }),
      saveStatus: 'dirty',
    });
    return true;
  },

  splitStaircase: (id) => {
    const s = get();
    if (!s.project) return false;
    const item = s.project.furniture.find((f) => f.id === id);
    if (!item) return false;
    const flights = splitCompoundStairToFlights(item);
    if (!flights || flights.length < 2) return false;
    const hist = pushPast(s);
    const created: FurnitureItem[] = flights.map((fl) => ({
      ...fl,
      id: createWallId('furn'),
    }));
    const remaining = s.project.furniture.filter((f) => f.id !== id);
    set({
      ...hist,
      selectedFurnitureId: created[0].id,
      project: applyFloorPatch(s.project, {
        furniture: [...remaining, ...created],
      }),
      saveStatus: 'dirty',
    });
    return true;
  },

  addPillar: (pillar) =>
    set((s) => {
      if (!s.project) return s;
      const hist = pushPast(s);
      const created: StructuralPillar = {
        ...pillar,
        id: createWallId('pillar'),
      };
      const prev = s.project.pillars ?? [];
      return {
        ...hist,
        selectedPillarId: created.id,
        selectedWallId: null,
        selectedOpeningId: null,
        selectedFurnitureId: null,
        selectedRoomId: null,
        selectedMepId: null,
        selectedMepRunId: null,
        project: applyFloorPatch(s.project, {
          pillars: [...prev, created],
        }),
        saveStatus: 'dirty',
      };
    }),

  previewMovePillar: (id, x, y) =>
    set((s) => {
      if (!s.project) return s;
      const prev = s.project.pillars ?? [];
      return {
        project: applyFloorPatch(s.project, {
          pillars: prev.map((p) => (p.id === id ? { ...p, x, y } : p)),
        }),
        saveStatus: 'dirty',
      };
    }),

  updatePillar: (id, patch) =>
    set((s) => {
      if (!s.project) return s;
      const hist = pushPast(s);
      const prev = s.project.pillars ?? [];
      return {
        ...hist,
        project: applyFloorPatch(s.project, {
          pillars: prev.map((p) => (p.id === id ? { ...p, ...patch } : p)),
        }),
        saveStatus: 'dirty',
      };
    }),

  deletePillar: (id) =>
    set((s) => {
      if (!s.project) return s;
      const hist = pushPast(s);
      const prev = s.project.pillars ?? [];
      return {
        ...hist,
        selectedPillarId:
          s.selectedPillarId === id ? null : s.selectedPillarId,
        project: applyFloorPatch(s.project, {
          pillars: prev.filter((p) => p.id !== id),
        }),
        saveStatus: 'dirty',
      };
    }),

  setUnderlay: (underlay) =>
    set((s) => {
      if (!s.project) return s;
      return {
        project: { ...s.project, underlay },
        calibratingBlueprint: false,
        saveStatus: 'dirty',
      };
    }),

  updateUnderlay: (patch) =>
    set((s) => {
      if (!s.project || !s.project.underlay) return s;
      return {
        project: {
          ...s.project,
          underlay: { ...s.project.underlay, ...patch },
        },
        saveStatus: 'dirty',
      };
    }),

  calibrateUnderlayScale: (measuredDistMm, realDistMm) =>
    set((s) => {
      if (
        !s.project ||
        !s.project.underlay ||
        measuredDistMm <= 10 ||
        realDistMm <= 50
      ) {
        return s;
      }
      const ratio = realDistMm / measuredDistMm;
      const ul = s.project.underlay;
      return {
        project: {
          ...s.project,
          underlay: {
            ...ul,
            widthMm: ul.widthMm * ratio,
            heightMm: ul.heightMm * ratio,
          },
        },
        calibratingBlueprint: false,
        saveStatus: 'dirty',
      };
    }),

  addFloor: (copyBoundaryFromBelow) =>
    set((s) => {
      if (!s.project) return s;
      const hist = pushPast(s);
      const { floors } = ensureFloors(s.project);
      const nextIdx = floors.length;
      const prevFloor = floors[floors.length - 1];
      const newWalls: WallSegment[] = copyBoundaryFromBelow
        ? prevFloor.walls
            .filter((w) => w.role === 'boundary')
            .map((w) => ({
              ...structuredClone(w),
              id: createWallId(`f${nextIdx}-bw`),
            }))
        : generateBoundaryWalls(s.project.config, `f${nextIdx}-bw`);
      const newRooms = detectRooms(newWalls, []);

      const floorName =
        nextIdx === 1
          ? '1st Floor'
          : nextIdx === 2
            ? '2nd Floor'
            : nextIdx === 3
              ? '3rd Floor'
              : `Floor ${nextIdx}`;

      const newFloor: FloorLevel = {
        id: createWallId('floor'),
        name: floorName,
        levelIndex: nextIdx,
        floorHeightMm: s.project.config.defaultWallHeightMm,
        walls: newWalls,
        openings: [],
        rooms: newRooms,
        furniture: [],
        pillars: [],
        mepItems: [],
        mepRuns: [],
      };

      const nextFloors = [...floors, newFloor];
      return {
        ...hist,
        selectedWallId: null,
        selectedOpeningId: null,
        selectedFurnitureId: null,
        selectedRoomId: null,
        selectedPillarId: null,
        swapPickSourceRoomId: null,
        selectedMepId: null,
        selectedMepRunId: null,
        lastMepRouteReport: null,
        project: {
          ...s.project,
          floors: nextFloors,
          activeFloorIndex: nextIdx,
          walls: newFloor.walls,
          openings: newFloor.openings,
          rooms: newFloor.rooms,
          furniture: newFloor.furniture,
          pillars: newFloor.pillars,
          mepItems: newFloor.mepItems ?? [],
          mepRuns: newFloor.mepRuns ?? [],
        },
        saveStatus: 'dirty',
      };
    }),

  switchFloor: (index) =>
    set((s) => {
      if (!s.project) return s;
      const { floors } = ensureFloors(s.project);
      if (index < 0 || index >= floors.length) return s;
      const synced = applyFloorPatch(s.project, {});
      const target = synced.floors![index];
      return {
        selectedWallId: null,
        selectedOpeningId: null,
        selectedFurnitureId: null,
        selectedRoomId: null,
        selectedPillarId: null,
        swapPickSourceRoomId: null,
        selectedMepId: null,
        selectedMepRunId: null,
        lastMepRouteReport: null,
        project: {
          ...synced,
          activeFloorIndex: index,
          walls: target.walls,
          openings: target.openings,
          rooms: target.rooms,
          furniture: target.furniture,
          pillars: target.pillars,
          mepItems: target.mepItems ?? [],
          mepRuns: target.mepRuns ?? [],
        },
      };
    }),

  renameFloor: (index, name) =>
    set((s) => {
      if (!s.project) return s;
      const { floors } = ensureFloors(s.project);
      return {
        project: {
          ...s.project,
          floors: floors.map((fl, i) =>
            i === index ? { ...fl, name: name.trim() || fl.name } : fl
          ),
        },
        saveStatus: 'dirty',
      };
    }),

  deleteFloor: (index) =>
    set((s) => {
      if (!s.project) return s;
      const { floors, activeFloorIndex } = ensureFloors(s.project);
      if (floors.length <= 1 || index <= 0 || index >= floors.length) return s;
      const hist = pushPast(s);
      const nextFloors = floors
        .filter((_, i) => i !== index)
        .map((fl, i) => ({ ...fl, levelIndex: i }));
      const nextActive = Math.min(activeFloorIndex, nextFloors.length - 1);
      const target = nextFloors[nextActive];
      return {
        ...hist,
        selectedWallId: null,
        selectedOpeningId: null,
        selectedFurnitureId: null,
        selectedRoomId: null,
        selectedPillarId: null,
        selectedMepId: null,
        selectedMepRunId: null,
        lastMepRouteReport: null,
        project: {
          ...s.project,
          floors: nextFloors,
          activeFloorIndex: nextActive,
          walls: target.walls,
          openings: target.openings,
          rooms: target.rooms,
          furniture: target.furniture,
          pillars: target.pillars,
          mepItems: target.mepItems ?? [],
          mepRuns: target.mepRuns ?? [],
        },
        saveStatus: 'dirty',
      };
    }),

  updateRoom: (id, patch) =>
    set((s) => {
      if (!s.project) return s;
      const hist = pushPast(s);
      const nextRooms = s.project.rooms.map((r) => {
        if (r.id !== id) return r;
        const nextType = patch.type ?? r.type;
        return {
          ...r,
          ...patch,
          fill: patch.type ? getRoomFill(nextType) : r.fill,
        };
      });
      return {
        ...hist,
        project: applyFloorPatch(s.project, { rooms: nextRooms }),
        saveStatus: 'dirty',
      };
    }),

  resizeRoomDimensions: (id, target) => {
    const s = get();
    if (!s.project) return false;
    const res = resizeRoomByDimensions(
      s.project.walls,
      s.project.rooms,
      id,
      target
    );
    if (!res.resized) return false;
    const hist = pushPast(s);
    set({
      ...hist,
      selectedRoomId: res.activeRoomId,
      project: applyFloorPatch(s.project, {
        walls: res.walls,
        rooms: res.rooms,
      }),
      saveStatus: 'dirty',
    });
    return true;
  },

  swapRooms: (sourceRoomId, targetRoomId) => {
    const s = get();
    if (!s.project) return false;
    const res = swapRoomsInFloor({
      rooms: s.project.rooms,
      walls: s.project.walls,
      openings: s.project.openings,
      furniture: s.project.furniture,
      mepItems: s.project.mepItems ?? [],
      mepRuns: s.project.mepRuns ?? [],
      sourceRoomId,
      targetRoomId,
    });
    if (!res.swapped) return false;
    const hist = pushPast(s);
    set({
      ...hist,
      selectedRoomId: targetRoomId,
      selectedWallId: null,
      selectedOpeningId: null,
      selectedFurnitureId: null,
      selectedPillarId: null,
      selectedMepId: null,
      selectedMepRunId: null,
      swapPickSourceRoomId: null,
      project: applyFloorPatch(s.project, {
        rooms: res.rooms,
        furniture: res.furniture,
        mepItems: res.mepItems,
        mepRuns: res.mepRuns,
      }),
      saveStatus: 'dirty',
    });
    return true;
  },

  transformRoomContents: (roomId, mode) => {
    const s = get();
    if (!s.project) return false;
    const room = s.project.rooms.find((r) => r.id === roomId);
    if (!room) return false;
    const res = transformRoomContentsInPlace({
      room,
      walls: s.project.walls,
      openings: s.project.openings,
      furniture: s.project.furniture,
      mepItems: s.project.mepItems ?? [],
      mepRuns: s.project.mepRuns ?? [],
      mode,
    });
    if (!res.changed) return false;
    const hist = pushPast(s);
    set({
      ...hist,
      project: applyFloorPatch(s.project, {
        furniture: res.furniture,
        mepItems: res.mepItems,
        mepRuns: res.mepRuns,
      }),
      saveStatus: 'dirty',
    });
    return true;
  },

  applyVastuFixes: (targetRoomId) => {
    const s = get();
    if (!s.project) return null;
    const res = applyDeterministicVastuFixesOnCopy(s.project, targetRoomId);
    if (res.changes.length === 0) return res;
    const hist = pushPast(s);
    set({
      ...hist,
      project: applyFloorPatch(s.project, {
        rooms: res.fixedProject.rooms,
        furniture: res.fixedProject.furniture,
        mepItems: res.fixedProject.mepItems ?? [],
        mepRuns: res.fixedProject.mepRuns ?? [],
      }),
      saveStatus: 'dirty',
    });
    return res;
  },

  toggleVastuGrid: () => set((s) => ({ showVastuGrid: !s.showVastuGrid })),
  toggleMepLayer: () => set((s) => ({ showMepLayer: !s.showMepLayer })),
  toggleBelowGhost: () => set((s) => ({ showBelowGhost: !s.showBelowGhost })),
  setAutoWireOnMepEdit: (enabled) => set({ autoWireOnMepEdit: enabled }),

  autoRouteElectricalLayout: () => {
    const s = get();
    if (!s.project) return null;
    const res = autoRouteElectrical(s.project);
    const hist = pushPast(s);
    const lenM = (res.stats.totalAddedLengthMm / 1000).toFixed(1);
    const message =
      res.stats.switchboardsConnected > 0 || res.stats.fixturesConnected > 0
        ? `Wired ${res.stats.switchboardsConnected} switchboard(s) across ${res.stats.roomsWired} room(s) & ${res.stats.fixturesConnected} fixture(s) (${lenM} m conduit)`
        : res.warnings[0] ?? 'No switchboards found to wire.';

    set({
      ...hist,
      showMepLayer: true,
      lastMepRouteReport: {
        kind: 'electrical',
        message,
        warnings: res.stats.switchboardsConnected > 0 ? res.warnings : [],
      },
      project: applyFloorPatch(s.project, {
        mepItems: res.mepItems,
        mepRuns: res.mepRuns,
      }),
      saveStatus: 'dirty',
    });
    return res;
  },

  autoRoutePlumbingLayout: () => {
    const s = get();
    if (!s.project) return null;
    const res = autoRoutePlumbing(s.project);
    const hist = pushPast(s);
    const lenM = (res.stats.totalAddedLengthMm / 1000).toFixed(1);
    const message =
      res.stats.wetRoomsRouted > 0 || res.stats.fixturesConnected > 0
        ? `Routed ${res.stats.wetRoomsRouted} wet room(s) & ${res.stats.fixturesConnected} plumbing point(s) to exterior drain shaft(s) (${lenM} m pipe)`
        : res.warnings[0] ?? 'No bathrooms, kitchens, or plumbing points found.';

    set({
      ...hist,
      showMepLayer: true,
      lastMepRouteReport: {
        kind: 'plumbing',
        message,
        warnings: res.stats.wetRoomsRouted > 0 ? res.warnings : [],
      },
      project: applyFloorPatch(s.project, {
        mepItems: res.mepItems,
        mepRuns: res.mepRuns,
      }),
      saveStatus: 'dirty',
    });
    return res;
  },

  clearAutoMepRoutes: () =>
    set((s) => {
      if (!s.project) return s;
      const hist = pushPast(s);
      return {
        ...hist,
        lastMepRouteReport: null,
        project: applyFloorPatch(s.project, {
          mepItems: (s.project.mepItems ?? []).filter((m) => !m.autoGenerated),
          mepRuns: (s.project.mepRuns ?? []).filter((r) => !r.autoGenerated),
        }),
        saveStatus: 'dirty',
      };
    }),

  setActiveMepType: (t) =>
    set({ activeMepType: t, showMepLayer: true }),
  setActiveMepRunType: (t) =>
    set({ activeMepRunType: t, showMepLayer: true }),

  selectMep: (id) =>
    set({
      selectedMepId: id,
      selectedMepRunId: null,
      selectedWallId: null,
      selectedOpeningId: null,
      selectedFurnitureId: null,
      selectedRoomId: null,
      selectedPillarId: null,
    }),

  selectMepRun: (id) =>
    set({
      selectedMepRunId: id,
      selectedMepId: null,
      selectedWallId: null,
      selectedOpeningId: null,
      selectedFurnitureId: null,
      selectedRoomId: null,
      selectedPillarId: null,
    }),

  addMepItem: (item) =>
    set((s) => {
      if (!s.project) return s;
      const hist = pushPast(s);
      const created: MepItem = { ...item, id: createWallId('mep') };
      const prev = s.project.mepItems ?? [];
      let nextProject = applyFloorPatch(s.project, { mepItems: [...prev, created] });
      let nextReport = s.lastMepRouteReport;

      if (s.autoWireOnMepEdit && created.system === 'electrical') {
        const res = autoRouteElectrical(nextProject);
        nextProject = applyFloorPatch(nextProject, {
          mepItems: res.mepItems,
          mepRuns: res.mepRuns,
        });
        const lenM = (res.stats.totalAddedLengthMm / 1000).toFixed(1);
        nextReport = {
          kind: 'electrical',
          message: `Auto-wired ${res.stats.switchboardsConnected} switchboard(s) across ${res.stats.roomsWired} room(s) & ${res.stats.fixturesConnected} fixture(s) (${lenM} m conduit)`,
          warnings: res.warnings,
        };
      }

      return {
        ...hist,
        showMepLayer: true,
        selectedMepId: created.id,
        selectedMepRunId: null,
        selectedWallId: null,
        selectedOpeningId: null,
        selectedFurnitureId: null,
        selectedRoomId: null,
        selectedPillarId: null,
        lastMepRouteReport: nextReport,
        project: nextProject,
        saveStatus: 'dirty',
      };
    }),

  previewMoveMepItem: (id, x, y) =>
    set((s) => {
      if (!s.project) return s;
      const prev = s.project.mepItems ?? [];
      const movedItem = prev.find((m) => m.id === id);
      let nextProject = applyFloorPatch(s.project, {
        mepItems: prev.map((m) => (m.id === id ? { ...m, x, y } : m)),
      });

      if (
        s.autoWireOnMepEdit &&
        movedItem?.system === 'electrical' &&
        (nextProject.mepRuns ?? []).some((r) => r.autoGenerated && r.type === 'electrical-conduit')
      ) {
        const res = autoRouteElectrical(nextProject);
        nextProject = applyFloorPatch(nextProject, {
          mepItems: res.mepItems,
          mepRuns: res.mepRuns,
        });
      }

      return {
        project: nextProject,
        saveStatus: 'dirty',
      };
    }),

  updateMepItem: (id, patch) =>
    set((s) => {
      if (!s.project) return s;
      const hist = pushPast(s);
      const prev = s.project.mepItems ?? [];
      return {
        ...hist,
        project: applyFloorPatch(s.project, {
          mepItems: prev.map((m) => (m.id === id ? { ...m, ...patch } : m)),
        }),
        saveStatus: 'dirty',
      };
    }),

  deleteMepItem: (id) =>
    set((s) => {
      if (!s.project) return s;
      const hist = pushPast(s);
      const prev = s.project.mepItems ?? [];
      const target = prev.find((m) => m.id === id);
      let nextProject = applyFloorPatch(s.project, {
        mepItems: prev.filter((m) => m.id !== id),
      });
      let nextReport = s.lastMepRouteReport;

      if (
        s.autoWireOnMepEdit &&
        target?.system === 'electrical' &&
        (nextProject.mepRuns ?? []).some((r) => r.autoGenerated && r.type === 'electrical-conduit')
      ) {
        const res = autoRouteElectrical(nextProject);
        nextProject = applyFloorPatch(nextProject, {
          mepItems: res.mepItems,
          mepRuns: res.mepRuns,
        });
        const lenM = (res.stats.totalAddedLengthMm / 1000).toFixed(1);
        nextReport =
          res.stats.switchboardsConnected > 0
            ? {
                kind: 'electrical',
                message: `Auto-wired ${res.stats.switchboardsConnected} switchboard(s) across ${res.stats.roomsWired} room(s) (${lenM} m conduit)`,
                warnings: res.warnings,
              }
            : null;
      }

      return {
        ...hist,
        selectedMepId: s.selectedMepId === id ? null : s.selectedMepId,
        lastMepRouteReport: nextReport,
        project: nextProject,
        saveStatus: 'dirty',
      };
    }),

  addMepRun: (run) =>
    set((s) => {
      if (!s.project) return s;
      const hist = pushPast(s);
      const created: MepRun = { ...run, id: createWallId('meprun') };
      const prev = s.project.mepRuns ?? [];
      return {
        ...hist,
        showMepLayer: true,
        selectedMepRunId: created.id,
        selectedMepId: null,
        project: applyFloorPatch(s.project, { mepRuns: [...prev, created] }),
        saveStatus: 'dirty',
      };
    }),

  deleteMepRun: (id) =>
    set((s) => {
      if (!s.project) return s;
      const hist = pushPast(s);
      const prev = s.project.mepRuns ?? [];
      return {
        ...hist,
        selectedMepRunId: s.selectedMepRunId === id ? null : s.selectedMepRunId,
        project: applyFloorPatch(s.project, {
          mepRuns: prev.filter((r) => r.id !== id),
        }),
        saveStatus: 'dirty',
      };
    }),

  applyGeneratedFloorPlan: (generated) =>
    set((s) => {
      if (!s.project) return s;
      const hist = pushPast(s);
      const nextConfig: ProjectConfig = {
        ...s.project.config,
        ...generated.config,
      };
      const rooms = detectRooms(generated.walls, []);
      if (generated.roomHints && generated.roomHints.length > 0) {
        const span = Math.max(nextConfig.breadthMm, nextConfig.lengthMm);
        for (const r of rooms) {
          let best: (typeof generated.roomHints)[number] | null = null;
          let bestD = Infinity;
          for (const h of generated.roomHints) {
            const d = dist(r.center, { x: h.x, y: h.y });
            if (d < bestD) {
              bestD = d;
              best = h;
            }
          }
          if (best && bestD < span * 0.35) {
            r.name = best.name;
            r.type = best.type;
            r.fill = getRoomFill(best.type);
          }
        }
      }
      return {
        ...hist,
        selectedWallId: null,
        selectedOpeningId: null,
        selectedFurnitureId: null,
        selectedRoomId: null,
        selectedPillarId: null,
        selectedMepId: null,
        selectedMepRunId: null,
        lastMepRouteReport: null,
        project: applyFloorPatch(
          s.project,
          {
            walls: generated.walls,
            openings: generated.openings,
            rooms,
            furniture: generated.furniture,
            pillars: [],
            mepItems: [],
            mepRuns: [],
          },
          nextConfig
        ),
        saveStatus: 'dirty',
      };
    }),

  addTracedWalls: (candidates) => {
    const s = get();
    if (!s.project) return 0;
    const valid = candidates.filter((c) => dist(c.start, c.end) >= 150);
    if (valid.length === 0) return 0;
    const hist = pushPast(s);
    let walls = s.project.walls;
    let added = 0;
    for (const c of valid) {
      const nextWalls = addWallWithMerge(walls, {
        id: createWallId('traced'),
        start: c.start,
        end: c.end,
        thicknessMm: c.thicknessMm ?? s.project.config.innerWallWidthMm,
        heightMm: s.project.config.defaultWallHeightMm,
        role: c.role ?? 'interior',
        alignment: 'center',
      });
      if (nextWalls !== walls) added += 1;
      walls = nextWalls;
    }
    const rooms = detectRooms(walls, s.project.rooms);
    set({
      ...hist,
      project: applyFloorPatch(s.project, { walls, rooms }),
      saveStatus: 'dirty',
    });
    return added;
  },

  undo: () =>
    set((s) => {
      if (!s.project || s.past.length === 0) return s;
      const prev = s.past[s.past.length - 1];
      const nextPast = s.past.slice(0, -1);
      const nextFuture = [takeSnapshot(s.project), ...s.future.slice(0, 39)];
      return {
        past: nextPast,
        future: nextFuture,
        project: {
          ...s.project,
          ...prev,
        },
        selectedWallId: null,
        selectedOpeningId: null,
        selectedFurnitureId: null,
        selectedPillarId: null,
        swapPickSourceRoomId: null,
        selectedMepId: null,
        selectedMepRunId: null,
        lastMepRouteReport: null,
        saveStatus: 'dirty',
      };
    }),

  redo: () =>
    set((s) => {
      if (!s.project || s.future.length === 0) return s;
      const next = s.future[0];
      const nextFuture = s.future.slice(1);
      const nextPast = [...s.past, takeSnapshot(s.project)];
      return {
        past: nextPast,
        future: nextFuture,
        project: {
          ...s.project,
          ...next,
        },
        selectedWallId: null,
        selectedOpeningId: null,
        selectedFurnitureId: null,
        selectedPillarId: null,
        swapPickSourceRoomId: null,
        selectedMepId: null,
        selectedMepRunId: null,
        lastMepRouteReport: null,
        saveStatus: 'dirty',
      };
    }),

  applyFinishTier: (tierId) =>
    set((s) => {
      if (!s.project) return s;
      const nextMats = computeFinishTierMaterials(s.project, tierId);
      const updated = applyFloorPatch(s.project, {
        rooms: nextMats.rooms,
        walls: nextMats.walls,
        furniture: nextMats.furniture,
      });
      return {
        past: [...s.past.slice(-39), takeSnapshot(s.project)],
        future: [],
        project: updated,
        saveStatus: 'dirty',
      };
    }),
}));

export function projectPointOntoWall(
  ptWorldMm: Point2D,
  wall: WallSegment,
  openingWidthMm: number
): { offsetRatio: number; valid: boolean } {
  const len = dist(wall.start, wall.end);
  if (len < openingWidthMm + 80) {
    return { offsetRatio: 0.5, valid: false };
  }
  const cp = closestPointOnSegment(ptWorldMm, wall.start, wall.end);
  const halfRatio = (openingWidthMm / 2 + 40) / len;
  const clamped = Math.max(halfRatio, Math.min(1 - halfRatio, cp.t));
  return { offsetRatio: clamped, valid: true };
}
