import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ChevronUp,
  FlipHorizontal2,
  FlipVertical2,
  Info,
  LocateFixed,
  Maximize2,
  Minus,
  Plus,
  RotateCw,
  Undo2,
  X,
} from 'lucide-react';
import {
  buildRoomVastuReport,
  getLivePlacementVastuHint,
} from '../../core/vastuRules.ts';
import { auditNbcIndiaCompliance } from '../../core/nbcCompliance.ts';
import { analyzeBuildingPhysics } from '../../core/buildingPhysics.ts';
import { VastuInfoPanel } from './VastuInfoPanel.tsx';
import {
  drawKitchenCabinet2D,
  drawStairAssembly2D,
  getRoomSwapHandleBoxPx,
  renderFloorPlan2D,
  screenToWorld,
  worldToScreen,
} from '../../canvas/renderer2d.ts';
import {
  findClosestWallForOpening,
  findWallForOpeningDrag,
  hitTestProject,
} from '../../canvas/hitTest.ts';
import {
  clampCameraPanToHome,
  computeAnchoredZoomCamera,
  computeCenteredCameraForViewport,
  getProjectPlotBounds,
  getWorkspaceScrollBounds,
} from '../../core/cameraMath.ts';
import {
  angleDeg,
  dist,
  normalize,
  pointInPolygon,
  sub,
} from '../../core/geometry.ts';
import { previewSwapRoomsFurniture } from '../../core/roomSwap.ts';
import { FURNITURE_CATALOG, OPENING_CATALOG } from '../../core/furnitureCatalog.ts';
import {
  createLShapeWalls,
  createRectangleWalls,
  createSquareWalls,
  createUShapeWalls,
} from '../../core/shapes.ts';
import {
  buildCompoundStairAssembly,
  isStairItem,
  snapStaircaseDuringDrag,
} from '../../core/stairs.ts';
import {
  flipKitchenCabinetH,
  flipKitchenCabinetV,
  getDefaultRaisedLedge,
  getDefaultSinkType,
  getDefaultStoolCount,
  isKitchenCabinetItem,
  isOpenKitchenSlabItem,
} from '../../core/kitchenCabinets.ts';
import { formatLength, fromMm, roundForUnit, toMm } from '../../core/units.ts';
import { findSnapPoint, type SnapResult } from '../../core/wallOps.ts';
import { projectPointOntoWall, useStudioStore } from '../../store/studioStore.ts';
import type { Opening, Point2D, WallSegment } from '../../types/floorplan.ts';
import { SunTimeControl } from './SunTimeControl.tsx';

export interface ShapeStampDims {
  widthMm: number;
  depthMm: number;
  cutoutWidthMm: number;
  cutoutDepthMm: number;
}

interface Canvas2DViewportProps {
  shapeDims: ShapeStampDims;
  mepSubMode?: 'fixture' | 'run';
  canvasRefOut?: React.RefObject<HTMLCanvasElement | null>;
  hideSunControl?: boolean;
}

export const Canvas2DViewport: React.FC<Canvas2DViewportProps> = ({
  shapeDims,
  mepSubMode = 'fixture',
  canvasRefOut,
  hideSunControl = false,
}) => {
  const internalCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasRef = canvasRefOut ?? internalCanvasRef;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const fittedOnceRef = useRef<string | null>(null);

  const {
    project,
    camera,
    setCamera,
    fitToViewport,
    activeTool,
    drawWallRole,
    wallChainMode,
    customDrawThicknessMm,
    activeShapeKind,
    shapeRotationCorner,
    cycleShapeCorner,
    activeOpeningType,
    activeCatalogFurnitureId,
    activePillarShape,
    activePillarSizeMm,
    calibratingBlueprint,
    selectedWallId,
    selectedOpeningId,
    selectedFurnitureId,
    selectedRoomId,
    selectedPillarId,
    swapPickSourceRoomId,
    activeSmartPanel,
    selectedMepId,
    selectedMepRunId,
    showVastuGrid,
    showMepLayer,
    showBelowGhost,
    activeMepType,
    activeMepRunType,
    gridEnabled,
    snapEnabled,
    orthoEnabled,
    dimensionsEnabled,
    selectWall,
    selectOpening,
    selectFurniture,
    selectRoom,
    selectPillar,
    selectMep,
    selectMepRun,
    clearSelection,
    setSwapPickSourceRoomId,
    swapRooms,
    transformRoomContents,
    commitWall,
    commitShapeWalls,
    beginDragSnapshot,
    previewMoveWallEndpoint,
    previewMoveWallWhole,
    finalizeWallGeometryChange,
    addOpening,
    previewMoveOpening,
    commitOpeningMove,
    updateOpening,
    addFurniture,
    previewMoveFurniture,
    updateFurniture,
    addPillar,
    previewMovePillar,
    deletePillar,
    addMepItem,
    previewMoveMepItem,
    deleteMepItem,
    addMepRun,
    deleteMepRun,
    updateUnderlay,
    calibrateUnderlayScale,
    updateWall,
    updateRoom,
    deleteWall,
    deleteOpening,
    deleteFurniture,
    undo,
    redo,
  } = useStudioStore();

  const [hoveredWallId, setHoveredWallId] = useState<string | null>(null);
  const [hoveredOpeningId, setHoveredOpeningId] = useState<string | null>(null);
  const [hoveredRoomId, setHoveredRoomId] = useState<string | null>(null);
  const [hoveringSwapHandle, setHoveringSwapHandle] = useState(false);
  const [draggingWallId, setDraggingWallId] = useState<string | null>(null);
  const [pointerWorld, setPointerWorld] = useState<Point2D | null>(null);
  const [snapResult, setSnapResult] = useState<SnapResult | null>(null);
  const [openingDragState, setOpeningDragState] = useState<{
    opening: Opening;
    hostWall: WallSegment | null;
    tooShortWall: WallSegment | null;
    pointerWorld: Point2D;
    snappedToMidpoint: boolean;
  } | null>(null);
  const [roomSwapDrag, setRoomSwapDrag] = useState<{
    sourceRoomId: string;
    targetRoomId: string | null;
    pointerWorld: Point2D;
  } | null>(null);
  const [lastSwapBanner, setLastSwapBanner] = useState<{
    sourceRoomId: string;
    targetRoomId: string;
    sourceName: string;
    targetName: string;
  } | null>(null);
  const [vastuPopoverRoomId, setVastuPopoverRoomId] = useState<string | null>(null);
  const [hintExpandedId, setHintExpandedId] = useState<string | null>(null);
  const [hintLang, setHintLang] = useState<'en' | 'hinglish'>('hinglish');
  const roomHoldTimerRef = useRef<number | null>(null);
  const touchPointersRef = useRef<Map<number, Point2D>>(new Map());
  const pinchStartRef = useRef<{
    distPx: number;
    midPx: Point2D;
    origZoom: number;
    origPan: Point2D;
  } | null>(null);

  useEffect(() => {
    setVastuPopoverRoomId((prev) =>
      prev && prev === selectedRoomId ? prev : null
    );
  }, [selectedRoomId, project?.id]);

  useEffect(() => {
    setHintExpandedId((prev) =>
      prev && prev === selectedFurnitureId ? prev : null
    );
  }, [selectedFurnitureId, project?.id]);

  // Blueprint image cache + calibration state
  const underlayImgRef = useRef<HTMLImageElement | null>(null);
  const [, setUnderlayLoadedTick] = useState(0);
  const [calStart, setCalStart] = useState<Point2D | null>(null);
  const [calEnd, setCalEnd] = useState<Point2D | null>(null);
  const [calPromptOpen, setCalPromptOpen] = useState(false);
  const [calInputText, setCalInputText] = useState('30');

  useEffect(() => {
    const src = project?.underlay?.imageDataUrl;
    if (!src) {
      underlayImgRef.current = null;
      return;
    }
    const img = new Image();
    img.onload = () => {
      underlayImgRef.current = img;
      setUnderlayLoadedTick((t) => t + 1);
    };
    img.src = src;
  }, [project?.underlay?.imageDataUrl]);

  useEffect(() => {
    if (!calibratingBlueprint) {
      setCalStart(null);
      setCalEnd(null);
      setCalPromptOpen(false);
    }
  }, [calibratingBlueprint]);

  // Free-draw wall state
  const [wallStart, setWallStart] = useState<Point2D | null>(null);
  const [typedLengthBuf, setTypedLengthBuf] = useState<string>('');

  // Drag rectangle/square shape creation
  const [shapeDragStart, setShapeDragStart] = useState<Point2D | null>(null);

  // Measure tool state
  const [measureStart, setMeasureStart] = useState<Point2D | null>(null);
  const [measureEnd, setMeasureEnd] = useState<Point2D | null>(null);

  // MEP pipe / conduit draft line
  const [mepRunStart, setMepRunStart] = useState<Point2D | null>(null);

  // Furniture placement rotation
  const [furnGhostRot, setFurnGhostRot] = useState<number>(0);

  // Floating Zoom pill popover
  const [zoomMenuOpen, setZoomMenuOpen] = useState(false);

  // Inline double-click wall length editor & inline room editor
  const [inlineWallEdit, setInlineWallEdit] = useState<{
    wallId: string;
    screenPt: Point2D;
    value: string;
  } | null>(null);
  const [inlineRoomEdit, setInlineRoomEdit] = useState<{
    roomId: string;
    screenPt: Point2D;
    name: string;
    type: import('../../types/floorplan.ts').RoomType;
  } | null>(null);

  // Active dragging ref
  const dragRef = useRef<
    | { kind: 'pan'; startClient: Point2D; origPan: Point2D }
    | {
        kind: 'endpoint';
        wallId: string;
        end: 'start' | 'end';
        origWalls: WallSegment[];
      }
    | {
        kind: 'wall-body';
        wallId: string;
        startWorld: Point2D;
        origWalls: WallSegment[];
      }
    | {
        kind: 'furniture';
        furnitureId: string;
        offsetMm: Point2D;
      }
    | {
        kind: 'pillar';
        pillarId: string;
        offsetMm: Point2D;
      }
    | {
        kind: 'mep';
        mepId: string;
        offsetMm: Point2D;
      }
    | {
        kind: 'underlay';
        startWorld: Point2D;
        origX: number;
        origY: number;
      }
    | {
        kind: 'opening';
        openingId: string;
        origOpening: Opening;
        startClient: Point2D;
        startedMove: boolean;
      }
    | {
        kind: 'room-swap';
        sourceRoomId: string;
        startClient: Point2D;
        pointerWorld: Point2D;
        activated: boolean;
        targetRoomId: string | null;
      }
    | null
  >(null);

  const clearRoomHoldTimer = () => {
    if (roomHoldTimerRef.current !== null) {
      window.clearTimeout(roomHoldTimerRef.current);
      roomHoldTimerRef.current = null;
    }
  };

  const executeRoomSwap = (sourceId: string, targetId: string) => {
    const curProj = useStudioStore.getState().project;
    const srcName =
      curProj?.rooms.find((r) => r.id === sourceId)?.name ?? 'Room';
    const dstName =
      curProj?.rooms.find((r) => r.id === targetId)?.name ?? 'Room';
    if (swapRooms(sourceId, targetId)) {
      setLastSwapBanner({
        sourceRoomId: sourceId,
        targetRoomId: targetId,
        sourceName: srcName,
        targetName: dstName,
      });
    }
  };

  useEffect(() => {
    const handleWindowMouseUp = () => {
      clearRoomHoldTimer();
      if (dragRef.current?.kind === 'room-swap') {
        dragRef.current = null;
        setRoomSwapDrag(null);
      } else if (dragRef.current?.kind === 'opening') {
        const d = dragRef.current;
        dragRef.current = null;
        setOpeningDragState(null);
        if (d.startedMove) {
          useStudioStore
            .getState()
            .previewMoveOpening(
              d.openingId,
              d.origOpening.wallId,
              d.origOpening.offsetRatio
            );
        }
      }
    };
    window.addEventListener('mouseup', handleWindowMouseUp);
    return () => {
      clearRoomHoldTimer();
      window.removeEventListener('mouseup', handleWindowMouseUp);
    };
  }, []);

  const spaceHeldRef = useRef(false);
  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>({
    w: 900,
    h: 640,
  });
  const prevViewportRef = useRef<{ w: number; h: number } | null>(null);
  const scrollDragRef = useRef<{
    axis: 'x' | 'y';
    startClient: number;
    startOffsetRatio: number;
    trackSpanPx: number;
    thumbSpanPx: number;
    wsMin: number;
    wsSpan: number;
    visSpan: number;
  } | null>(null);

  // Fit viewport once per loaded project
  useEffect(() => {
    if (!project || !containerRef.current) return;
    if (fittedOnceRef.current === project.id) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (rect.width > 20 && rect.height > 20) {
      prevViewportRef.current = {
        w: Math.round(rect.width),
        h: Math.round(rect.height),
      };
      setViewportSize({ w: Math.round(rect.width), h: Math.round(rect.height) });
      fitToViewport(rect.width, rect.height);
      fittedOnceRef.current = project.id;
    }
  }, [project, fitToViewport]);

  // Preserve center alignment whenever container width/height changes (e.g., Split view slider or window resize)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.round(entry.contentRect.width);
      const h = Math.round(entry.contentRect.height);
      if (w < 20 || h < 20) return;

      const prev = prevViewportRef.current;
      prevViewportRef.current = { w, h };
      setViewportSize((cur) => (cur.w === w && cur.h === h ? cur : { w, h }));

      if (prev && (prev.w !== w || prev.h !== h)) {
        const st = useStudioStore.getState();
        if (st.project && fittedOnceRef.current === st.project.id) {
          st.setCamera({
            ...st.camera,
            panX: st.camera.panX + (w - prev.w) / 2,
            panY: st.camera.panY + (h - prev.h) / 2,
          });
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Non-passive native wheel listener: stops Ctrl+Wheel / trackpad pinch from zooming browser screen,
  // supports horizontal swipe / Shift+Wheel panning, and keeps home centered cleanly on zoom.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      // Let interactive overlays (like the Vastu Guide popover) scroll natively
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-vastu-popover="true"]')) {
        return;
      }

      e.preventDefault();
      e.stopPropagation();

      const st = useStudioStore.getState();
      if (!st.project) return;
      const rect = el.getBoundingClientRect();
      const vw = rect.width;
      const vh = rect.height;
      const bounds = getProjectPlotBounds(
        st.project.config.breadthMm,
        st.project.config.lengthMm,
        st.project.walls
      );

      // Horizontal pan with Shift+Wheel or trackpad horizontal swipe
      if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) + 1) {
        const moveX = Math.abs(e.deltaX) > 0.5 ? e.deltaX : e.deltaY;
        const moveY = Math.abs(e.deltaX) > 0.5 && !e.shiftKey ? e.deltaY : 0;
        const clamped = clampCameraPanToHome(
          st.camera.panX - moveX,
          st.camera.panY - moveY,
          st.camera.zoomPxPerMm,
          bounds,
          vw,
          vh
        );
        st.setCamera({ ...st.camera, panX: clamped.panX, panY: clamped.panY });
        return;
      }

      if (Math.abs(e.deltaY) < 0.1) return;
      const localPx = {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      };
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      const nextCam = computeAnchoredZoomCamera({
        camera: st.camera,
        nextZoom: st.camera.zoomPxPerMm * factor,
        pivotPx: localPx,
        viewportW: vw,
        viewportH: vh,
        bounds,
        anchorToCenterIfOutsideHome: true,
      });
      st.setCamera(nextCam);
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // Reset active tool drafts when tool switches
  useEffect(() => {
    clearRoomHoldTimer();
    setRoomSwapDrag(null);
    setOpeningDragState(null);
    setHoveredRoomId(null);
    setHoveredOpeningId(null);
    setHoveringSwapHandle(false);
    setLastSwapBanner(null);
    setWallStart(null);
    setTypedLengthBuf('');
    setShapeDragStart(null);
    setMeasureStart(null);
    setMeasureEnd(null);
    setMepRunStart(null);
    setInlineWallEdit(null);
    setInlineRoomEdit(null);
  }, [activeTool]);

  // Keyboard shortcuts & direct length typing while drawing walls
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');
      if (isTyping) return;

      if (e.code === 'Space') {
        spaceHeldRef.current = true;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
        return;
      }

      // Direct numeric input while drawing a wall!
      if (activeTool === 'wall' && wallStart && project) {
        if (/^[0-9.]$/.test(e.key)) {
          e.preventDefault();
          setTypedLengthBuf((prev) =>
            e.key === '.' && prev.includes('.') ? prev : prev + e.key
          );
          return;
        }
        if (e.key === 'Backspace' && typedLengthBuf.length > 0) {
          e.preventDefault();
          setTypedLengthBuf((prev) => prev.slice(0, -1));
          return;
        }
        if (e.key === 'Enter' && typedLengthBuf.length > 0) {
          e.preventDefault();
          const val = Number(typedLengthBuf);
          if (val > 0 && pointerWorld) {
            const lenMm = toMm(val, project.config.unit);
            const rawDir =
              dist(wallStart, pointerWorld) > 10
                ? normalize(sub(pointerWorld, wallStart))
                : { x: 1, y: 0 };
            const endPt = {
              x: wallStart.x + rawDir.x * lenMm,
              y: wallStart.y + rawDir.y * lenMm,
            };
            commitWall(wallStart, endPt);
            setWallStart(wallChainMode ? endPt : null);
            setTypedLengthBuf('');
          }
          return;
        }
      }

      if (e.key === 'Escape') {
        clearRoomHoldTimer();
        if (dragRef.current?.kind === 'room-swap') {
          dragRef.current = null;
        } else if (dragRef.current?.kind === 'opening') {
          const d = dragRef.current;
          dragRef.current = null;
          if (d.startedMove) {
            previewMoveOpening(
              d.openingId,
              d.origOpening.wallId,
              d.origOpening.offsetRatio
            );
          }
        }
        setOpeningDragState(null);
        setRoomSwapDrag(null);
        setSwapPickSourceRoomId(null);
        setLastSwapBanner(null);
        setWallStart(null);
        setTypedLengthBuf('');
        setShapeDragStart(null);
        setMeasureStart(null);
        setMeasureEnd(null);
        setMepRunStart(null);
        clearSelection();
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedWallId) {
          e.preventDefault();
          deleteWall(selectedWallId);
        } else if (selectedOpeningId) {
          e.preventDefault();
          deleteOpening(selectedOpeningId);
        } else if (selectedFurnitureId) {
          e.preventDefault();
          deleteFurniture(selectedFurnitureId);
        } else if (selectedPillarId) {
          e.preventDefault();
          deletePillar(selectedPillarId);
        } else if (selectedMepId) {
          e.preventDefault();
          deleteMepItem(selectedMepId);
        } else if (selectedMepRunId) {
          e.preventDefault();
          deleteMepRun(selectedMepRunId);
        }
        return;
      }

      if (e.key.toLowerCase() === 'r') {
        if (activeTool === 'shape') {
          cycleShapeCorner();
        } else if (activeTool === 'furniture') {
          setFurnGhostRot((r) => (r + 90) % 360);
        } else if (selectedFurnitureId && project) {
          const item = project.furniture.find(
            (f) => f.id === selectedFurnitureId
          );
          if (item) {
            updateFurniture(item.id, {
              rotationDeg: (item.rotationDeg + 90) % 360,
            });
          }
        } else if (selectedOpeningId && project) {
          const op = project.openings.find((o) => o.id === selectedOpeningId);
          if (op && !op.type.startsWith('window')) {
            if (e.shiftKey) {
              updateOpening(op.id, {
                hingeSide: op.hingeSide === 'start' ? 'end' : 'start',
              });
            } else {
              updateOpening(op.id, {
                swingDirection:
                  op.swingDirection === 'right' ? 'left' : 'right',
              });
            }
          }
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        spaceHeldRef.current = false;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    activeTool,
    wallStart,
    typedLengthBuf,
    pointerWorld,
    project,
    wallChainMode,
    selectedWallId,
    selectedOpeningId,
    selectedFurnitureId,
    selectedPillarId,
    selectedMepId,
    selectedMepRunId,
    commitWall,
    clearSelection,
    deleteWall,
    deleteOpening,
    deleteFurniture,
    deletePillar,
    deleteMepItem,
    deleteMepRun,
    undo,
    redo,
    cycleShapeCorner,
    updateFurniture,
    updateOpening,
    previewMoveOpening,
    setSwapPickSourceRoomId,
  ]);

  // Compute shape ghost walls & opening ghost for current pointer
  const buildShapeGhost = (): {
    walls: WallSegment[];
    label: string;
  } | null => {
    if (!project || activeTool !== 'shape' || !pointerWorld) return null;
    const thicknessMm =
      drawWallRole === 'boundary'
        ? project.config.boundaryWallWidthMm
        : project.config.innerWallWidthMm;
    const heightMm = project.config.defaultWallHeightMm;

    if (
      shapeDragStart &&
      (activeShapeKind === 'rectangle' || activeShapeKind === 'square')
    ) {
      const dx = pointerWorld.x - shapeDragStart.x;
      const dy = pointerWorld.y - shapeDragStart.y;
      let w = Math.abs(dx);
      let h = Math.abs(dy);
      if (activeShapeKind === 'square') {
        const s = Math.max(w, h);
        w = s;
        h = s;
      }
      const ox = dx >= 0 ? shapeDragStart.x : shapeDragStart.x - w;
      const oy = dy >= 0 ? shapeDragStart.y : shapeDragStart.y - h;
      if (w < 200 || h < 200) return null;
      return {
        walls: createRectangleWalls({
          origin: { x: ox, y: oy },
          widthMm: w,
          depthMm: h,
          thicknessMm,
          heightMm,
          role: drawWallRole,
          alignment: 'center',
        }),
        label: `${formatLength(w, project.config.unit)} × ${formatLength(
          h,
          project.config.unit
        )}`,
      };
    }

    // Stamp ghost centered or corner-anchored at snapped pointer
    const origin = pointerWorld;
    if (activeShapeKind === 'square') {
      return {
        walls: createSquareWalls({
          origin,
          widthMm: shapeDims.widthMm,
          thicknessMm,
          heightMm,
          role: drawWallRole,
          alignment: 'center',
        }),
        label: `Square ${formatLength(shapeDims.widthMm, project.config.unit)}`,
      };
    }
    if (activeShapeKind === 'rectangle') {
      return {
        walls: createRectangleWalls({
          origin,
          widthMm: shapeDims.widthMm,
          depthMm: shapeDims.depthMm,
          thicknessMm,
          heightMm,
          role: drawWallRole,
          alignment: 'center',
        }),
        label: `Rect ${formatLength(
          shapeDims.widthMm,
          project.config.unit
        )} × ${formatLength(shapeDims.depthMm, project.config.unit)}`,
      };
    }
    if (activeShapeKind === 'l-shape') {
      return {
        walls: createLShapeWalls({
          origin,
          widthMm: shapeDims.widthMm,
          depthMm: shapeDims.depthMm,
          cutoutWidthMm: shapeDims.cutoutWidthMm,
          cutoutDepthMm: shapeDims.cutoutDepthMm,
          corner: shapeRotationCorner,
          thicknessMm,
          heightMm,
          role: drawWallRole,
          alignment: 'center',
        }),
        label: `L-Shape (R to rotate)`,
      };
    }
    return {
      walls: createUShapeWalls({
        origin,
        widthMm: shapeDims.widthMm,
        depthMm: shapeDims.depthMm,
        thicknessMm,
        heightMm,
        role: drawWallRole,
        alignment: 'center',
      }),
      label: `U-Shape Alcove`,
    };
  };

  // Render Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container || !project) return;

    const draw = () => {
      const rect = container.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;

      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Build opening ghost if opening tool active
      let openingGhost = null;
      if (activeTool === 'opening' && pointerWorld) {
        const entry =
          OPENING_CATALOG.find((o) => o.type === activeOpeningType) ??
          OPENING_CATALOG[0];
        const hostWall = findClosestWallForOpening(
          pointerWorld,
          project.walls,
          camera.zoomPxPerMm
        );
        if (hostWall) {
          const { offsetRatio, valid } = projectPointOntoWall(
            pointerWorld,
            hostWall,
            entry.widthMm
          );
          openingGhost = {
            wall: hostWall,
            offsetRatio,
            valid,
            opening: {
              wallId: hostWall.id,
              type: entry.type,
              offsetRatio,
              widthMm: entry.widthMm,
              heightMm: entry.heightMm,
              sillHeightMm: entry.sillHeightMm,
              swingDirection: 'right' as const,
              hingeSide: 'start' as const,
            },
          };
        }
      }

      const shapeGhost = buildShapeGhost();
      const draftThickness =
        customDrawThicknessMm ??
        (drawWallRole === 'boundary'
          ? project.config.boundaryWallWidthMm
          : project.config.innerWallWidthMm);

      // Override draftEnd if user typed explicit length
      let wallDraftEnd = pointerWorld;
      if (wallStart && pointerWorld && typedLengthBuf.length > 0) {
        const typedNum = Number(typedLengthBuf);
        if (typedNum > 0) {
          const dir =
            dist(wallStart, pointerWorld) > 10
              ? normalize(sub(pointerWorld, wallStart))
              : { x: 1, y: 0 };
          const lenMm = toMm(typedNum, project.config.unit);
          wallDraftEnd = {
            x: wallStart.x + dir.x * lenMm,
            y: wallStart.y + dir.y * lenMm,
          };
        }
      }

      const belowFloor =
        project.floors && (project.activeFloorIndex ?? 0) > 0
          ? project.floors[(project.activeFloorIndex ?? 0) - 1]
          : null;

      let roomSwapOverlay:
        | {
            sourceRoomId: string;
            targetRoomId: string | null;
            pointerWorld: Point2D;
            sourcePreviewItems?: import('../../types/floorplan.ts').FurnitureItem[];
            targetPreviewItems?: import('../../types/floorplan.ts').FurnitureItem[];
          }
        | null = null;
      if (roomSwapDrag) {
        if (roomSwapDrag.targetRoomId) {
          const preview = previewSwapRoomsFurniture({
            rooms: project.rooms,
            walls: project.walls,
            openings: project.openings,
            furniture: project.furniture,
            sourceRoomId: roomSwapDrag.sourceRoomId,
            targetRoomId: roomSwapDrag.targetRoomId,
          });
          roomSwapOverlay = {
            ...roomSwapDrag,
            sourcePreviewItems: preview.toSource,
            targetPreviewItems: preview.toTarget,
          };
        } else {
          roomSwapOverlay = roomSwapDrag;
        }
      }

      renderFloorPlan2D(ctx, rect.width, rect.height, project, camera, {
        selectedWallId,
        selectedOpeningId,
        selectedFurnitureId,
        selectedRoomId,
        selectedPillarId,
        selectedMepId,
        selectedMepRunId,
        hoveredWallId,
        hoveredOpeningId,
        hoveredRoomId,
        showSwapHandle: activeTool === 'select' && project.rooms.length >= 2,
        swapPickSourceRoomId,
        openingDragState,
        roomSwapOverlay,
        gridEnabled,
        dimensionsEnabled,
        showVastuGrid,
        showMepLayer: showMepLayer || activeTool === 'mep',
        showBelowGhost,
        belowFloor,
        nbcHighlightRoomIds:
          activeSmartPanel === 'nbc'
            ? auditNbcIndiaCompliance(project).nonCompliantRoomIds
            : undefined,
        climateOverlay:
          activeSmartPanel === 'climate'
            ? (() => {
                const rep = analyzeBuildingPhysics(project);
                return {
                  rooms: rep.rooms.map((r) => ({
                    roomId: r.roomId,
                    thermalLevel: r.thermalLevel,
                  })),
                  airflowPaths: rep.airflowPaths,
                };
              })()
            : null,
        underlayImage: underlayImgRef.current,
        calibrateStart: calStart,
        calibrateEnd: calEnd,
        wallDraftStart: activeTool === 'wall' ? wallStart : null,
        wallDraftEnd: activeTool === 'wall' && wallStart ? wallDraftEnd : null,
        wallDraftThicknessMm: draftThickness,
        wallDraftRole: drawWallRole,
        snapResult,
        activePointerWorld: activeTool === 'wall' ? pointerWorld : null,
        showWallClearances: activeTool === 'wall' || Boolean(draggingWallId),
        draggingWallId,
        shapeGhostWalls: shapeGhost?.walls ?? null,
        shapeGhostLabel: shapeGhost?.label ?? null,
        openingGhost,
        measureStart: activeTool === 'measure' ? measureStart : null,
        measureEnd: activeTool === 'measure' ? measureEnd : null,
        mepDraftRunStart: activeTool === 'mep' && mepSubMode === 'run' ? mepRunStart : null,
        mepDraftRunEnd:
          activeTool === 'mep' && mepSubMode === 'run' && mepRunStart
            ? pointerWorld
            : null,
        mepDraftRunType: activeMepRunType,
      });

      // Pillar placement ghost
      if (activeTool === 'pillar' && pointerWorld) {
        const sx = camera.panX + pointerWorld.x * camera.zoomPxPerMm;
        const sy = camera.panY + pointerWorld.y * camera.zoomPxPerMm;
        const pw = Math.max(8, activePillarSizeMm * camera.zoomPxPerMm);
        ctx.save();
        ctx.fillStyle = 'rgba(37, 99, 235, 0.25)';
        ctx.strokeStyle = '#2563EB';
        ctx.lineWidth = 1.5;
        if (activePillarShape === 'round') {
          ctx.beginPath();
          ctx.arc(sx, sy, pw / 2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.fillRect(sx - pw / 2, sy - pw / 2, pw, pw);
          ctx.strokeRect(sx - pw / 2, sy - pw / 2, pw, pw);
        }
        ctx.restore();
      }

      // Furniture placement ghost
      if (activeTool === 'furniture' && pointerWorld) {
        const cat = FURNITURE_CATALOG.find(
          (f) => f.catalogId === activeCatalogFurnitureId
        );
        if (cat) {
          if (cat.catalogId.startsWith('stairs')) {
            let ghostItem = {
              id: 'ghost-stair',
              catalogId: cat.catalogId,
              name: cat.name,
              category: cat.category,
              x: pointerWorld.x,
              y: pointerWorld.y,
              widthMm: cat.widthMm,
              depthMm: cat.depthMm,
              heightMm: project.config.defaultWallHeightMm,
              rotationDeg: furnGhostRot,
            };
            if (cat.catalogId === 'stairs-straight' && snapEnabled) {
              const snapped = snapStaircaseDuringDrag(
                ghostItem,
                project.furniture
              );
              if (snapped) {
                ghostItem = { ...ghostItem, x: snapped.x, y: snapped.y };
              }
            }
            drawStairAssembly2D(
              ctx,
              buildCompoundStairAssembly(ghostItem),
              camera,
              false,
              null,
              true
            );
          } else if (isKitchenCabinetItem(cat)) {
            drawKitchenCabinet2D(
              ctx,
              {
                id: 'ghost-cabinet',
                catalogId: cat.catalogId,
                name: cat.name,
                category: cat.category,
                x: pointerWorld.x,
                y: pointerWorld.y,
                widthMm: cat.widthMm,
                depthMm: cat.depthMm,
                heightMm: cat.heightMm,
                rotationDeg: furnGhostRot,
              },
              camera,
              false,
              true
            );
          } else {
            const sx = camera.panX + pointerWorld.x * camera.zoomPxPerMm;
            const sy = camera.panY + pointerWorld.y * camera.zoomPxPerMm;
            const wPx = cat.widthMm * camera.zoomPxPerMm;
            const dPx = cat.depthMm * camera.zoomPxPerMm;
            const isPuja = cat.catalogId.startsWith('puja-temple');
            const isPerson = cat.catalogId.startsWith('person-');
            ctx.save();
            ctx.translate(sx, sy);
            ctx.rotate((furnGhostRot * Math.PI) / 180);
            if (isPerson) {
              const padPx = 130 * camera.zoomPxPerMm;
              ctx.fillStyle = 'rgba(14, 165, 233, 0.16)';
              ctx.strokeStyle = '#0284C7';
              ctx.lineWidth = 1.5;
              ctx.setLineDash([4, 3]);
              ctx.beginPath();
              ctx.ellipse(
                0,
                0,
                Math.max(4, wPx / 2 + padPx),
                Math.max(4, dPx / 2 + padPx),
                0,
                0,
                Math.PI * 2
              );
              ctx.fill();
              ctx.stroke();
              ctx.setLineDash([]);
              ctx.beginPath();
              ctx.ellipse(
                0,
                0,
                Math.max(3, wPx * 0.45),
                Math.max(2.5, dPx * 0.36),
                0,
                0,
                Math.PI * 2
              );
              ctx.stroke();
              ctx.fillStyle = '#0369A1';
              ctx.beginPath();
              ctx.arc(0, 0, Math.max(2.5, Math.min(wPx, dPx) * 0.2), 0, Math.PI * 2);
              ctx.fill();
            } else {
              ctx.fillStyle = isPuja
                ? 'rgba(217, 119, 6, 0.18)'
                : 'rgba(37, 99, 235, 0.16)';
              ctx.strokeStyle = isPuja ? '#D97706' : '#2563EB';
              ctx.lineWidth = 1.5;
              ctx.setLineDash([4, 3]);
              ctx.fillRect(-wPx / 2, -dPx / 2, wPx, dPx);
              ctx.strokeRect(-wPx / 2, -dPx / 2, wPx, dPx);
              if (isPuja) {
                ctx.setLineDash([]);
                ctx.lineWidth = 2.2;
                ctx.beginPath();
                ctx.moveTo(-wPx * 0.28, dPx / 2);
                ctx.lineTo(wPx * 0.28, dPx / 2);
                ctx.stroke();
              }
            }
            ctx.restore();
          }
        }
      }
    };

    draw();
    const obs = new ResizeObserver(draw);
    obs.observe(container);
    return () => obs.disconnect();
  });

  if (!project) return null;

  const getLocalPx = (e: React.PointerEvent | React.MouseEvent): Point2D => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const computeSnappedWorld = (
    localPx: Point2D,
    anchorStart?: Point2D | null,
    shiftHeld = false,
    wallsOverride?: WallSegment[]
  ) => {
    const rawWorld = screenToWorld(localPx, camera);
    return findSnapPoint(rawWorld, {
      walls: wallsOverride ?? project.walls,
      zoomPxPerMm: camera.zoomPxPerMm,
      unit: project.config.unit,
      snapEnabled,
      gridEnabled,
      // When orthoEnabled is ON: smart magnetic 90° snap (±14°) with free tilt outside cone;
      // Hold Shift to either force strict 90° (when OFF) or allow shallow tilt inside cone (when ON).
      orthoEnabled: shiftHeld ? !orthoEnabled : orthoEnabled,
      strictOrtho: !orthoEnabled && shiftHeld,
      anchorStart,
    });
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    const targetEl = e.currentTarget as HTMLElement;
    const localPt = getLocalPx(e);
    if (e.pointerType === 'touch') {
      touchPointersRef.current.set(e.pointerId, localPt);
      if (touchPointersRef.current.size === 2) {
        clearRoomHoldTimer();
        dragRef.current = null;
        const pts = Array.from(touchPointersRef.current.values());
        pinchStartRef.current = {
          distPx: Math.max(12, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)),
          midPx: { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 },
          origZoom: camera.zoomPxPerMm,
          origPan: { x: camera.panX, y: camera.panY },
        };
        return;
      }
    }
    try {
      targetEl.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture failure on synthetic events
    }

    setInlineWallEdit(null);
    setInlineRoomEdit(null);
    setZoomMenuOpen(false);
    if (e.button === 1 || spaceHeldRef.current || activeTool === 'pan') {
      e.preventDefault();
      dragRef.current = {
        kind: 'pan',
        startClient: { x: e.clientX, y: e.clientY },
        origPan: { x: camera.panX, y: camera.panY },
      };
      return;
    }

    if (e.button === 2) {
      // Right-click ends wall chain or cancels shape / MEP line / room swap / opening drag
      clearRoomHoldTimer();
      if (dragRef.current?.kind === 'room-swap') {
        dragRef.current = null;
      } else if (dragRef.current?.kind === 'opening') {
        const d = dragRef.current;
        dragRef.current = null;
        if (d.startedMove) {
          previewMoveOpening(
            d.openingId,
            d.origOpening.wallId,
            d.origOpening.offsetRatio
          );
        }
      }
      setOpeningDragState(null);
      setRoomSwapDrag(null);
      setSwapPickSourceRoomId(null);
      setWallStart(null);
      setTypedLengthBuf('');
      setShapeDragStart(null);
      setMepRunStart(null);
      return;
    }

    const localPx = getLocalPx(e);
    const snap = computeSnappedWorld(
      localPx,
      activeTool === 'mep' && mepSubMode === 'run' ? mepRunStart : wallStart,
      e.shiftKey
    );
    const pt = snap.point;

    if (activeTool === 'select') {
      const worldRaw = screenToWorld(localPx, camera);

      // 1. Click-to-pick target room mode (initiated from InspectorPanel)
      if (swapPickSourceRoomId) {
        const picked = project.rooms.find((r) =>
          pointInPolygon(worldRaw, r.polygon)
        );
        if (picked && picked.id !== swapPickSourceRoomId) {
          executeRoomSwap(swapPickSourceRoomId, picked.id);
        } else {
          setSwapPickSourceRoomId(null);
        }
        return;
      }

      // 2. Direct click-and-drag on the selected room's floating "Hold & Drag" handle
      if (selectedRoomId && project.rooms.length >= 2) {
        const selRoom = project.rooms.find((r) => r.id === selectedRoomId);
        const handleBox = selRoom
          ? getRoomSwapHandleBoxPx(selRoom, camera)
          : null;
        if (
          selRoom &&
          handleBox &&
          localPx.x >= handleBox.x &&
          localPx.x <= handleBox.x + handleBox.w &&
          localPx.y >= handleBox.y &&
          localPx.y <= handleBox.y + handleBox.h
        ) {
          setLastSwapBanner(null);
          clearRoomHoldTimer();
          dragRef.current = {
            kind: 'room-swap',
            sourceRoomId: selRoom.id,
            startClient: { x: e.clientX, y: e.clientY },
            pointerWorld: worldRaw,
            activated: true,
            targetRoomId: null,
          };
          setRoomSwapDrag({
            sourceRoomId: selRoom.id,
            targetRoomId: null,
            pointerWorld: worldRaw,
          });
          return;
        }
      }

      const hit = hitTestProject(
        worldRaw,
        project,
        camera.zoomPxPerMm,
        selectedWallId,
        { mepEnabled: showMepLayer }
      );
      if (!hit) {
        clearSelection();
        selectMep(null);
        return;
      }

      if (hit.kind === 'mep-item') {
        selectMep(hit.mepId);
        const item = (project.mepItems ?? []).find((m) => m.id === hit.mepId);
        if (item) {
          beginDragSnapshot();
          dragRef.current = {
            kind: 'mep',
            mepId: item.id,
            offsetMm: { x: worldRaw.x - item.x, y: worldRaw.y - item.y },
          };
        }
        return;
      }
      if (hit.kind === 'mep-run') {
        selectMepRun(hit.runId);
        return;
      }

      selectMep(null);

      if (hit.kind === 'wall-endpoint') {
        beginDragSnapshot();
        dragRef.current = {
          kind: 'endpoint',
          wallId: hit.wallId,
          end: hit.end,
          origWalls: structuredClone(project.walls),
        };
      } else if (hit.kind === 'wall') {
        selectWall(hit.wallId);
        const w = project.walls.find((x) => x.id === hit.wallId);
        if (w && !w.locked) {
          beginDragSnapshot();
          setDraggingWallId(hit.wallId);
          setSnapResult(null);
          dragRef.current = {
            kind: 'wall-body',
            wallId: hit.wallId,
            startWorld: worldRaw,
            origWalls: structuredClone(project.walls),
          };
        }
      } else if (hit.kind === 'opening') {
        selectOpening(hit.openingId);
        const op = project.openings.find((o) => o.id === hit.openingId);
        if (op) {
          dragRef.current = {
            kind: 'opening',
            openingId: op.id,
            origOpening: { ...op },
            startClient: { x: e.clientX, y: e.clientY },
            startedMove: false,
          };
        }
      } else if (hit.kind === 'pillar') {
        selectPillar(hit.pillarId);
        const pil = (project.pillars ?? []).find((p) => p.id === hit.pillarId);
        if (pil) {
          beginDragSnapshot();
          dragRef.current = {
            kind: 'pillar',
            pillarId: pil.id,
            offsetMm: { x: worldRaw.x - pil.x, y: worldRaw.y - pil.y },
          };
        }
      } else if (hit.kind === 'furniture') {
        selectFurniture(hit.furnitureId);
        const item = project.furniture.find((f) => f.id === hit.furnitureId);
        if (item) {
          beginDragSnapshot();
          dragRef.current = {
            kind: 'furniture',
            furnitureId: item.id,
            offsetMm: { x: worldRaw.x - item.x, y: worldRaw.y - item.y },
          };
        }
      } else if (hit.kind === 'room') {
        selectRoom(hit.roomId);
        if (project.rooms.length >= 2) {
          clearRoomHoldTimer();
          const sourceId = hit.roomId;
          dragRef.current = {
            kind: 'room-swap',
            sourceRoomId: sourceId,
            startClient: { x: e.clientX, y: e.clientY },
            pointerWorld: worldRaw,
            activated: false,
            targetRoomId: null,
          };
          roomHoldTimerRef.current = window.setTimeout(() => {
            if (
              dragRef.current?.kind === 'room-swap' &&
              dragRef.current.sourceRoomId === sourceId &&
              !dragRef.current.activated
            ) {
              dragRef.current.activated = true;
              setLastSwapBanner(null);
              setRoomSwapDrag({
                sourceRoomId: sourceId,
                targetRoomId: dragRef.current.targetRoomId,
                pointerWorld: dragRef.current.pointerWorld,
              });
            }
          }, 220);
        }
      }
      return;
    }

    if (activeTool === 'wall') {
      if (!wallStart) {
        setWallStart(pt);
        setTypedLengthBuf('');
      } else {
        if (dist(wallStart, pt) >= 30) {
          commitWall(wallStart, pt);
          setWallStart(wallChainMode ? pt : null);
          setTypedLengthBuf('');
        }
      }
      return;
    }

    if (activeTool === 'shape') {
      if (activeShapeKind === 'rectangle' || activeShapeKind === 'square') {
        setShapeDragStart(pt);
      } else {
        const ghost = buildShapeGhost();
        if (ghost) commitShapeWalls(ghost.walls);
      }
      return;
    }

    if (activeTool === 'opening') {
      const worldRaw = screenToWorld(localPx, camera);
      const hostWall = findClosestWallForOpening(
        worldRaw,
        project.walls,
        camera.zoomPxPerMm
      );
      if (!hostWall) return;
      const entry =
        OPENING_CATALOG.find((o) => o.type === activeOpeningType) ??
        OPENING_CATALOG[0];
      const { offsetRatio, valid } = projectPointOntoWall(
        worldRaw,
        hostWall,
        entry.widthMm
      );
      if (!valid) return;
      const isDoor = !entry.type.startsWith('window');
      addOpening({
        wallId: hostWall.id,
        type: entry.type,
        offsetRatio,
        widthMm: entry.widthMm,
        heightMm: isDoor
          ? project.config.defaultDoorHeightMm ?? entry.heightMm
          : entry.heightMm,
        sillHeightMm: entry.sillHeightMm,
        swingDirection: 'right',
        hingeSide: 'start',
      });
      return;
    }

    if (activeTool === 'pillar') {
      addPillar({
        x: pt.x,
        y: pt.y,
        widthMm: activePillarSizeMm,
        depthMm: activePillarSizeMm,
        heightMm: project.config.defaultWallHeightMm,
        shape: activePillarShape,
      });
      return;
    }

    if (activeTool === 'blueprint') {
      const worldRaw = screenToWorld(localPx, camera);
      if (calibratingBlueprint) {
        if (!calStart || calPromptOpen) {
          setCalStart(worldRaw);
          setCalEnd(worldRaw);
          setCalPromptOpen(false);
        } else {
          setCalEnd(worldRaw);
          setCalPromptOpen(true);
        }
      } else if (project.underlay && !project.underlay.locked) {
        dragRef.current = {
          kind: 'underlay',
          startWorld: worldRaw,
          origX: project.underlay.xMm,
          origY: project.underlay.yMm,
        };
      }
      return;
    }

    if (activeTool === 'furniture') {
      const cat = FURNITURE_CATALOG.find(
        (f) => f.catalogId === activeCatalogFurnitureId
      );
      if (!cat) return;
      let placeX = pt.x;
      let placeY = pt.y;
      const isStair = cat.catalogId.startsWith('stairs');
      const placeH = isStair
        ? project.config.defaultWallHeightMm
        : cat.heightMm;
      if (cat.catalogId === 'stairs-straight' && snapEnabled && !e.shiftKey) {
        const snapped = snapStaircaseDuringDrag(
          {
            id: 'new-stair',
            catalogId: cat.catalogId,
            name: cat.name,
            category: cat.category,
            x: placeX,
            y: placeY,
            widthMm: cat.widthMm,
            depthMm: cat.depthMm,
            heightMm: placeH,
            rotationDeg: furnGhostRot,
          },
          project.furniture
        );
        if (snapped) {
          placeX = snapped.x;
          placeY = snapped.y;
        }
      }
      addFurniture({
        catalogId: cat.catalogId,
        name: cat.name,
        category: cat.category,
        x: placeX,
        y: placeY,
        widthMm: cat.widthMm,
        depthMm: cat.depthMm,
        heightMm: placeH,
        rotationDeg: furnGhostRot,
      });
      return;
    }

    if (activeTool === 'mep') {
      if (mepSubMode === 'run') {
        if (!mepRunStart) {
          setMepRunStart(pt);
        } else if (dist(mepRunStart, pt) >= 80) {
          addMepRun({
            type: activeMepRunType,
            start: mepRunStart,
            end: pt,
          });
          setMepRunStart(pt);
        }
      } else {
        const isPlumbing =
          activeMepType === 'water-point' ||
          activeMepType === 'drain-shaft' ||
          activeMepType === 'geyser';
        addMepItem({
          type: activeMepType,
          system: isPlumbing ? 'plumbing' : 'electrical',
          x: pt.x,
          y: pt.y,
        });
      }
      return;
    }

    if (activeTool === 'measure') {
      if (!measureStart || (measureStart && measureEnd)) {
        setMeasureStart(pt);
        setMeasureEnd(null);
      } else {
        setMeasureEnd(pt);
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const localPx = getLocalPx(e);

    if (e.pointerType === 'touch' && touchPointersRef.current.has(e.pointerId)) {
      touchPointersRef.current.set(e.pointerId, localPx);
      if (touchPointersRef.current.size === 2 && pinchStartRef.current) {
        const pts = Array.from(touchPointersRef.current.values());
        const curDist = Math.max(
          12,
          Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)
        );
        const curMid = {
          x: (pts[0].x + pts[1].x) / 2,
          y: (pts[0].y + pts[1].y) / 2,
        };
        const ps = pinchStartRef.current;
        const factor = curDist / ps.distPx;
        const nextCam = computeAnchoredZoomCamera({
          camera: { zoomPxPerMm: ps.origZoom, panX: ps.origPan.x, panY: ps.origPan.y },
          nextZoom: ps.origZoom * factor,
          pivotPx: ps.midPx,
          viewportW: viewportSize.w,
          viewportH: viewportSize.h,
          bounds: plotBounds,
          anchorToCenterIfOutsideHome: false,
        });
        setCamera({
          zoomPxPerMm: nextCam.zoomPxPerMm,
          panX: nextCam.panX + (curMid.x - ps.midPx.x),
          panY: nextCam.panY + (curMid.y - ps.midPx.y),
        });
        return;
      }
    }

    if (dragRef.current) {
      const d = dragRef.current;
      if (d.kind === 'pan') {
        const clamped = clampCameraPanToHome(
          d.origPan.x + (e.clientX - d.startClient.x),
          d.origPan.y + (e.clientY - d.startClient.y),
          camera.zoomPxPerMm,
          plotBounds,
          viewportSize.w,
          viewportSize.h
        );
        setCamera({
          ...camera,
          panX: clamped.panX,
          panY: clamped.panY,
        });
        return;
      }
      if (d.kind === 'endpoint') {
        const hostWall = d.origWalls.find((w) => w.id === d.wallId);
        const otherAnchor = hostWall
          ? d.end === 'start'
            ? hostWall.end
            : hostWall.start
          : null;
        const snap = computeSnappedWorld(
          localPx,
          otherAnchor,
          e.shiftKey,
          d.origWalls.filter((w) => w.id !== d.wallId)
        );
        setSnapResult(snap);
        previewMoveWallEndpoint(d.wallId, d.end, snap.point, d.origWalls);
        return;
      }
      if (d.kind === 'wall-body') {
        const worldRaw = screenToWorld(localPx, camera);
        previewMoveWallWhole(
          d.wallId,
          { x: worldRaw.x - d.startWorld.x, y: worldRaw.y - d.startWorld.y },
          d.origWalls
        );
        return;
      }
      if (d.kind === 'furniture') {
        const worldRaw = screenToWorld(localPx, camera);
        let nextX = worldRaw.x - d.offsetMm.x;
        let nextY = worldRaw.y - d.offsetMm.y;
        const moving = project.furniture.find((f) => f.id === d.furnitureId);
        if (
          moving &&
          isStairItem(moving) &&
          moving.catalogId === 'stairs-straight' &&
          snapEnabled &&
          !e.shiftKey
        ) {
          const snapped = snapStaircaseDuringDrag(
            { ...moving, x: nextX, y: nextY },
            project.furniture
          );
          if (snapped) {
            nextX = snapped.x;
            nextY = snapped.y;
            setSnapResult({
              point: snapped.guidePt,
              type: 'endpoint',
              guides: [],
            });
          } else {
            setSnapResult(null);
          }
        }
        previewMoveFurniture(d.furnitureId, nextX, nextY);
        return;
      }
      if (d.kind === 'pillar') {
        const snap = computeSnappedWorld(localPx, null, e.shiftKey);
        setSnapResult(snap);
        previewMovePillar(d.pillarId, snap.point.x, snap.point.y);
        return;
      }
      if (d.kind === 'mep') {
        const snap = computeSnappedWorld(localPx, null, e.shiftKey);
        setSnapResult(snap);
        previewMoveMepItem(d.mepId, snap.point.x, snap.point.y);
        return;
      }
      if (d.kind === 'underlay') {
        const worldRaw = screenToWorld(localPx, camera);
        updateUnderlay({
          xMm: d.origX + (worldRaw.x - d.startWorld.x),
          yMm: d.origY + (worldRaw.y - d.startWorld.y),
        });
        return;
      }
      if (d.kind === 'opening') {
        const worldRaw = screenToWorld(localPx, camera);
        const moveDist = Math.hypot(
          e.clientX - d.startClient.x,
          e.clientY - d.startClient.y
        );
        if (!d.startedMove && moveDist >= 4) {
          d.startedMove = true;
          setLastSwapBanner(null);
        }
        if (d.startedMove) {
          const match = findWallForOpeningDrag(
            worldRaw,
            project.walls,
            d.origOpening.widthMm,
            camera.zoomPxPerMm,
            snapEnabled && !e.shiftKey
          );
          if (match.wall) {
            previewMoveOpening(
              d.openingId,
              match.wall.id,
              match.offsetRatio
            );
            setOpeningDragState({
              opening: {
                ...d.origOpening,
                wallId: match.wall.id,
                offsetRatio: match.offsetRatio,
              },
              hostWall: match.wall,
              tooShortWall: null,
              pointerWorld: worldRaw,
              snappedToMidpoint: match.snappedToMidpoint,
            });
          } else {
            previewMoveOpening(
              d.openingId,
              d.origOpening.wallId,
              d.origOpening.offsetRatio
            );
            setOpeningDragState({
              opening: d.origOpening,
              hostWall: null,
              tooShortWall: match.tooShortWall,
              pointerWorld: worldRaw,
              snappedToMidpoint: false,
            });
          }
        }
        return;
      }
      if (d.kind === 'room-swap') {
        const worldRaw = screenToWorld(localPx, camera);
        d.pointerWorld = worldRaw;
        const moveDist = Math.hypot(
          e.clientX - d.startClient.x,
          e.clientY - d.startClient.y
        );
        if (!d.activated && moveDist >= 8) {
          clearRoomHoldTimer();
          d.activated = true;
          setLastSwapBanner(null);
        }
        if (d.activated) {
          const hovered = project.rooms.find(
            (r) =>
              r.id !== d.sourceRoomId && pointInPolygon(worldRaw, r.polygon)
          );
          d.targetRoomId = hovered ? hovered.id : null;
          setRoomSwapDrag({
            sourceRoomId: d.sourceRoomId,
            targetRoomId: d.targetRoomId,
            pointerWorld: worldRaw,
          });
        }
        return;
      }
    }

    const snap = computeSnappedWorld(
      localPx,
      activeTool === 'wall'
        ? wallStart
        : activeTool === 'mep' && mepSubMode === 'run'
          ? mepRunStart
          : shapeDragStart,
      e.shiftKey
    );
    setPointerWorld(snap.point);
    setSnapResult(activeTool === 'select' || activeTool === 'pan' ? null : snap);

    if (
      activeTool === 'blueprint' &&
      calibratingBlueprint &&
      calStart &&
      !calPromptOpen
    ) {
      setCalEnd(screenToWorld(localPx, camera));
    }

    if (activeTool === 'measure' && measureStart && !dragRef.current) {
      setMeasureEnd(snap.point);
    }

    if (activeTool === 'select') {
      const worldRaw = screenToWorld(localPx, camera);
      if (swapPickSourceRoomId) {
        const hov = project.rooms.find(
          (r) =>
            r.id !== swapPickSourceRoomId && pointInPolygon(worldRaw, r.polygon)
        );
        setHoveredRoomId(hov ? hov.id : null);
        setHoveredWallId(null);
        setHoveredOpeningId(null);
        setHoveringSwapHandle(false);
      } else {
        setHoveredRoomId(null);
        let onSwapHandle = false;
        if (selectedRoomId && project.rooms.length >= 2) {
          const selRoom = project.rooms.find((r) => r.id === selectedRoomId);
          const box = selRoom ? getRoomSwapHandleBoxPx(selRoom, camera) : null;
          if (
            box &&
            localPx.x >= box.x &&
            localPx.x <= box.x + box.w &&
            localPx.y >= box.y &&
            localPx.y <= box.y + box.h
          ) {
            onSwapHandle = true;
          }
        }
        setHoveringSwapHandle(onSwapHandle);
        const hit = onSwapHandle
          ? null
          : hitTestProject(
              worldRaw,
              project,
              camera.zoomPxPerMm,
              selectedWallId
            );
        setHoveredWallId(hit?.kind === 'wall' ? hit.wallId : null);
        setHoveredOpeningId(hit?.kind === 'opening' ? hit.openingId : null);
      }
    } else {
      setHoveredWallId(null);
      setHoveredOpeningId(null);
      setHoveredRoomId(null);
      setHoveringSwapHandle(false);
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch') {
      touchPointersRef.current.delete(e.pointerId);
      if (touchPointersRef.current.size < 2) {
        pinchStartRef.current = null;
      }
    }
    try {
      const targetEl = e.currentTarget as HTMLElement;
      if (targetEl.hasPointerCapture?.(e.pointerId)) {
        targetEl.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
    clearRoomHoldTimer();
    setDraggingWallId(null);
    setSnapResult(null);
    if (dragRef.current) {
      const activeDrag = dragRef.current;
      dragRef.current = null;
      if (activeDrag.kind === 'opening') {
        setOpeningDragState(null);
        if (activeDrag.startedMove) {
          const localPx = getLocalPx(e);
          const worldRaw = screenToWorld(localPx, camera);
          const match = findWallForOpeningDrag(
            worldRaw,
            project.walls,
            activeDrag.origOpening.widthMm,
            camera.zoomPxPerMm,
            snapEnabled && !e.shiftKey
          );
          if (match.wall) {
            commitOpeningMove(
              activeDrag.openingId,
              activeDrag.origOpening,
              match.wall.id,
              match.offsetRatio
            );
          } else {
            previewMoveOpening(
              activeDrag.openingId,
              activeDrag.origOpening.wallId,
              activeDrag.origOpening.offsetRatio
            );
          }
        }
        return;
      }
      if (activeDrag.kind === 'room-swap') {
        setRoomSwapDrag(null);
        if (
          activeDrag.activated &&
          activeDrag.targetRoomId &&
          activeDrag.targetRoomId !== activeDrag.sourceRoomId
        ) {
          e.stopPropagation();
          executeRoomSwap(activeDrag.sourceRoomId, activeDrag.targetRoomId);
        }
        return;
      }
      const kind = activeDrag.kind;
      if (kind === 'endpoint' || kind === 'wall-body') {
        finalizeWallGeometryChange();
      }
      return;
    }

    if (activeTool === 'shape' && shapeDragStart) {
      const localPx = getLocalPx(e);
      const snap = computeSnappedWorld(localPx, shapeDragStart, e.shiftKey);
      const endPt = snap.point;
      if (dist(shapeDragStart, endPt) < 250) {
        // User clicked without dragging: stamp using configured preset dims!
        setShapeDragStart(null);
        const thicknessMm =
          drawWallRole === 'boundary'
            ? project.config.boundaryWallWidthMm
            : project.config.innerWallWidthMm;
        const walls =
          activeShapeKind === 'square'
            ? createSquareWalls({
                origin: endPt,
                widthMm: shapeDims.widthMm,
                thicknessMm,
                heightMm: project.config.defaultWallHeightMm,
                role: drawWallRole,
                alignment: 'center',
              })
            : createRectangleWalls({
                origin: endPt,
                widthMm: shapeDims.widthMm,
                depthMm: shapeDims.depthMm,
                thicknessMm,
                heightMm: project.config.defaultWallHeightMm,
                role: drawWallRole,
                alignment: 'center',
              });
        commitShapeWalls(walls);
      } else {
        const ghost = buildShapeGhost();
        setShapeDragStart(null);
        if (ghost) commitShapeWalls(ghost.walls);
      }
    }
  };

  const handleDoubleClick = (e: React.MouseEvent) => {
    clearRoomHoldTimer();
    if (dragRef.current?.kind === 'room-swap') {
      dragRef.current = null;
      setRoomSwapDrag(null);
    }
    if (activeTool === 'wall' && wallStart) {
      setWallStart(null);
      setTypedLengthBuf('');
      return;
    }
    if (activeTool === 'select') {
      const worldRaw = screenToWorld(getLocalPx(e), camera);
      const hit = hitTestProject(
        worldRaw,
        project,
        camera.zoomPxPerMm,
        selectedWallId
      );
      if (hit?.kind === 'wall') {
        const w = project.walls.find((x) => x.id === hit.wallId);
        if (w && !w.locked) {
          const midScr = worldToScreen(
            {
              x: (w.start.x + w.end.x) / 2,
              y: (w.start.y + w.end.y) / 2,
            },
            camera
          );
          selectWall(w.id);
          setInlineWallEdit({
            wallId: w.id,
            screenPt: midScr,
            value: String(
              roundForUnit(
                fromMm(dist(w.start, w.end), project.config.unit),
                project.config.unit
              )
            ),
          });
        }
      } else if (hit?.kind === 'room') {
        const room = project.rooms.find((r) => r.id === hit.roomId);
        if (room) {
          selectRoom(room.id);
          setInlineRoomEdit({
            roomId: room.id,
            screenPt: worldToScreen(room.center, camera),
            name: room.name,
            type: room.type,
          });
        }
      }
    }
  };

  const handleCenterHome = () => {
    const rect = containerRef.current?.getBoundingClientRect();
    const vw = rect?.width ?? viewportSize.w;
    const vh = rect?.height ?? viewportSize.h;
    const bounds = getProjectPlotBounds(
      project.config.breadthMm,
      project.config.lengthMm,
      project.walls
    );
    setCamera(
      computeCenteredCameraForViewport(camera.zoomPxPerMm, bounds, vw, vh)
    );
  };

  const applyZoomFactor = (factor: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    const vw = rect?.width ?? viewportSize.w;
    const vh = rect?.height ?? viewportSize.h;
    const bounds = getProjectPlotBounds(
      project.config.breadthMm,
      project.config.lengthMm,
      project.walls
    );
    setCamera(
      computeAnchoredZoomCamera({
        camera,
        nextZoom: camera.zoomPxPerMm * factor,
        pivotPx: { x: vw / 2, y: vh / 2 },
        viewportW: vw,
        viewportH: vh,
        bounds,
        anchorToCenterIfOutsideHome: false,
      })
    );
  };

  const plotBounds = getProjectPlotBounds(
    project.config.breadthMm,
    project.config.lengthMm,
    project.walls
  );
  const scrollMetrics = getWorkspaceScrollBounds(
    plotBounds,
    camera,
    viewportSize.w,
    viewportSize.h
  );
  const trackW = Math.max(80, viewportSize.w - 28);
  const trackH = Math.max(80, viewportSize.h - 28);
  const thumbW = Math.max(36, scrollMetrics.thumbSizeRatioX * trackW);
  const thumbH = Math.max(36, scrollMetrics.thumbSizeRatioY * trackH);
  const thumbLeft =
    scrollMetrics.thumbOffsetRatioX * Math.max(0, trackW - thumbW);
  const thumbTop =
    scrollMetrics.thumbOffsetRatioY * Math.max(0, trackH - thumbH);

  const cursorClass = roomSwapDrag
    ? 'cursor-grabbing'
    : openingDragState
      ? openingDragState.hostWall
        ? 'cursor-grabbing'
        : 'cursor-not-allowed'
      : activeTool === 'pan' || spaceHeldRef.current
        ? 'cursor-grab active:cursor-grabbing'
        : activeTool === 'select'
          ? swapPickSourceRoomId
            ? hoveredRoomId
              ? 'cursor-pointer'
              : 'cursor-crosshair'
            : hoveringSwapHandle || hoveredOpeningId
              ? 'cursor-grab'
              : hoveredWallId
                ? 'cursor-pointer'
                : 'cursor-default'
          : 'cursor-crosshair';

  return (
    <div
      ref={containerRef}
      className={`relative h-full w-full overflow-hidden bg-slate-50 select-none ${cursorClass}`}
    >
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={handleDoubleClick}
        onContextMenu={(e) => e.preventDefault()}
        className="block h-full w-full touch-none"
      />

      {/* Active free-draw typed length / hint HUD (top-center so bottom-left Zoom & bottom-right Sun stay clear) */}
      {activeTool === 'wall' && !calPromptOpen && (
        <div className="pointer-events-none absolute top-3 left-1/2 flex -translate-x-1/2 items-center gap-3 rounded-full border border-slate-200 bg-white/95 px-4 py-1.5 text-xs shadow-sm backdrop-blur">
          {wallStart ? (
            <>
              <span className="font-medium text-slate-600">
                {typedLengthBuf
                  ? `Exact length: ${typedLengthBuf} ${project.config.unit} (Press Enter)`
                  : `Click end point, or type exact ${project.config.unit} + Enter`}
              </span>
              {pointerWorld && (
                <>
                  <span className="font-mono-tabular font-semibold text-blue-600">
                    {Math.round(angleDeg(wallStart, pointerWorld))}°
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                      Math.round(angleDeg(wallStart, pointerWorld)) % 90 === 0
                        ? 'bg-blue-50 text-blue-700'
                        : 'bg-amber-50 text-amber-700'
                    }`}
                  >
                    {Math.round(angleDeg(wallStart, pointerWorld)) % 90 === 0
                      ? orthoEnabled
                        ? '90° Snapped · Tilt cursor for angled'
                        : '90° Locked'
                      : 'Tilted Freehand'}
                  </span>
                </>
              )}
              <span className="text-slate-400">Esc / Right-click to finish</span>
            </>
          ) : (
            <span className="text-slate-600">
              Click anywhere on canvas or boundary wall to start{' '}
              <strong className="text-slate-900">
                {orthoEnabled ? 'Smart 90° (tilt for angled)' : 'Free-Angle'}{' '}
                {drawWallRole === 'boundary' ? 'Boundary' : 'Interior'} Wall
              </strong>
            </span>
          )}
        </div>
      )}

      {activeTool === 'shape' && !calPromptOpen && (
        <div className="pointer-events-none absolute top-3 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full border border-slate-200 bg-white/95 px-4 py-1.5 text-xs text-slate-600 shadow-sm">
          <span>
            {activeShapeKind === 'square' || activeShapeKind === 'rectangle'
              ? 'Click-drag to size freely, or click once to stamp preset dimensions'
              : 'Click canvas to place shape · Press R to rotate corner'}
          </span>
        </div>
      )}

      {activeTool === 'mep' && !calPromptOpen && (
        <div className="pointer-events-none absolute top-3 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full border border-emerald-200 bg-white/95 px-4 py-1.5 text-xs text-slate-600 shadow-sm">
          <span>
            {mepSubMode === 'run'
              ? mepRunStart
                ? 'Click next point for conduit / water / drain run · Right-click or Esc to end'
                : 'Click starting point to route electrical conduit or plumbing line'
              : `Click plan to place ${activeMepType.replace('-', ' ')}`}
          </span>
        </div>
      )}

      {/* Active room swap pick / drag / post-swap adjust HUD */}
      {activeTool === 'select' && swapPickSourceRoomId && !roomSwapDrag && (
        <div className="absolute top-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2.5 rounded-full border border-emerald-300 bg-white/95 px-4 py-1.5 text-xs shadow-md backdrop-blur">
          <ArrowLeftRight className="h-3.5 w-3.5 text-emerald-600" />
          <span className="font-medium text-slate-700">
            Click another room to swap with{' '}
            <strong className="text-slate-900">
              {project.rooms.find((r) => r.id === swapPickSourceRoomId)?.name ??
                'Room'}
            </strong>
          </span>
          <button
            type="button"
            onClick={() => setSwapPickSourceRoomId(null)}
            className="rounded-full px-2 py-0.5 text-[11px] font-semibold text-slate-500 hover:bg-slate-100"
          >
            Cancel
          </button>
        </div>
      )}

      {activeTool === 'select' && roomSwapDrag && (
        <div className="pointer-events-none absolute top-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-blue-300 bg-white/95 px-4 py-1.5 text-xs shadow-md backdrop-blur">
          <ArrowLeftRight
            className={`h-3.5 w-3.5 ${
              roomSwapDrag.targetRoomId ? 'text-emerald-600' : 'text-blue-600'
            }`}
          />
          <span className="font-medium text-slate-700">
            {roomSwapDrag.targetRoomId ? (
              <>
                Release to swap{' '}
                <strong className="text-slate-900">
                  {project.rooms.find((r) => r.id === roomSwapDrag.sourceRoomId)
                    ?.name ?? 'Room'}
                </strong>{' '}
                ↔{' '}
                <strong className="text-emerald-700">
                  {project.rooms.find((r) => r.id === roomSwapDrag.targetRoomId)
                    ?.name ?? 'Room'}
                </strong>
              </>
            ) : (
              <>
                Drag{' '}
                <strong className="text-slate-900">
                  {project.rooms.find((r) => r.id === roomSwapDrag.sourceRoomId)
                    ?.name ?? 'Room'}
                </strong>{' '}
                over another room to swap · Esc to cancel
              </>
            )}
          </span>
        </div>
      )}

      {activeTool === 'select' &&
        !roomSwapDrag &&
        !swapPickSourceRoomId &&
        !openingDragState &&
        selectedOpeningId &&
        (() => {
          const selOp = project.openings.find(
            (o) => o.id === selectedOpeningId
          );
          if (!selOp) return null;
          const isWin = selOp.type.startsWith('window');
          return (
            <div className="absolute top-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-blue-200 bg-white/95 px-3.5 py-1 text-[11px] shadow-md backdrop-blur">
              <span className="font-semibold text-slate-800">
                {isWin ? 'Window' : 'Door'} selected
              </span>
              <span className="text-slate-400">·</span>
              <span className="text-slate-600">
                Drag along wall or onto any other wall
              </span>
              {!isWin && selOp.type !== 'archway' && selOp.type !== 'door-sliding' && (
                <>
                  <span className="mx-0.5 text-slate-300">|</span>
                  <button
                    type="button"
                    onClick={() =>
                      updateOpening(selOp.id, {
                        swingDirection:
                          selOp.swingDirection === 'right' ? 'left' : 'right',
                      })
                    }
                    className="rounded-full px-2 py-0.5 font-semibold text-blue-700 hover:bg-blue-50"
                  >
                    Flip Swing (R)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateOpening(selOp.id, {
                        hingeSide: selOp.hingeSide === 'start' ? 'end' : 'start',
                      })
                    }
                    className="rounded-full px-2 py-0.5 font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    Flip Hinge
                  </button>
                </>
              )}
            </div>
          );
        })()}

      {activeTool === 'select' &&
        !roomSwapDrag &&
        !swapPickSourceRoomId &&
        !openingDragState &&
        !selectedOpeningId &&
        lastSwapBanner && (
          <div className="absolute top-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-blue-200 bg-white/95 px-3 py-1 text-[11px] shadow-md backdrop-blur">
            <ArrowLeftRight className="h-3.5 w-3.5 text-blue-600" />
            <span className="font-semibold text-slate-800">
              {lastSwapBanner.sourceName} ↔ {lastSwapBanner.targetName}
            </span>
            <span className="mx-0.5 text-slate-300">|</span>
            <button
              type="button"
              onClick={() =>
                transformRoomContents(lastSwapBanner.targetRoomId, 'rotate90')
              }
              title={`Rotate ${lastSwapBanner.sourceName} furniture 90°`}
              className="flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold text-slate-700 hover:bg-slate-100"
            >
              <RotateCw className="h-3 w-3 text-blue-600" />
              <span>90°</span>
            </button>
            <button
              type="button"
              onClick={() =>
                transformRoomContents(lastSwapBanner.targetRoomId, 'flipH')
              }
              title={`Flip ${lastSwapBanner.sourceName} furniture horizontally`}
              className="flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold text-slate-700 hover:bg-slate-100"
            >
              <FlipHorizontal2 className="h-3 w-3 text-blue-600" />
              <span>Flip H</span>
            </button>
            <button
              type="button"
              onClick={() =>
                transformRoomContents(lastSwapBanner.targetRoomId, 'flipV')
              }
              title={`Flip ${lastSwapBanner.sourceName} furniture vertically`}
              className="flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold text-slate-700 hover:bg-slate-100"
            >
              <FlipVertical2 className="h-3 w-3 text-blue-600" />
              <span>Flip V</span>
            </button>
            <button
              type="button"
              onClick={() => {
                undo();
                setLastSwapBanner(null);
              }}
              title="Undo room swap"
              className="flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold text-amber-700 hover:bg-amber-50"
            >
              <Undo2 className="h-3 w-3" />
              <span>Undo</span>
            </button>
            <button
              type="button"
              onClick={() => setLastSwapBanner(null)}
              title="Dismiss"
              className="rounded-full p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}

      {/* Inline wall length editor on double-click */}
      {inlineWallEdit && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const num = Number(inlineWallEdit.value);
            if (num > 0) {
              updateWall(inlineWallEdit.wallId, {
                newLengthMm: toMm(num, project.config.unit),
              });
            }
            setInlineWallEdit(null);
          }}
          style={{
            left: inlineWallEdit.screenPt.x,
            top: inlineWallEdit.screenPt.y,
          }}
          className="absolute z-20 flex -translate-x-1/2 -translate-y-1/2 items-center gap-1 rounded-lg border border-blue-500 bg-white p-1 shadow-lg"
        >
          <input
            autoFocus
            type="number"
            step="any"
            min={0.1}
            value={inlineWallEdit.value}
            onChange={(e) =>
              setInlineWallEdit({ ...inlineWallEdit, value: e.target.value })
            }
            onKeyDown={(e) => {
              if (e.key === 'Escape') setInlineWallEdit(null);
            }}
            className="font-mono-tabular w-20 rounded border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-900 focus:outline-none"
          />
          <span className="px-1 text-[11px] font-semibold text-slate-500">
            {project.config.unit}
          </span>
          <button
            type="submit"
            className="rounded bg-blue-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-blue-700"
          >
            Set
          </button>
        </form>
      )}

      {/* Blueprint 2-Point Calibration Modal Popover */}
      {calPromptOpen && calStart && calEnd && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const val = Number(calInputText);
            if (val > 0) {
              calibrateUnderlayScale(
                dist(calStart, calEnd),
                toMm(val, project.config.unit)
              );
            }
            setCalStart(null);
            setCalEnd(null);
            setCalPromptOpen(false);
          }}
          className="absolute top-4 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-xl border border-rose-300 bg-white px-4 py-2.5 text-xs shadow-lg"
        >
          <span className="font-semibold text-slate-800">
            Real distance between points ({project.config.unit}):
          </span>
          <input
            autoFocus
            type="number"
            step="any"
            min={0.1}
            value={calInputText}
            onChange={(e) => setCalInputText(e.target.value)}
            className="font-mono-tabular w-20 rounded border border-slate-300 px-2 py-1 font-semibold text-slate-900"
          />
          <button
            type="submit"
            className="rounded-lg bg-rose-600 px-3 py-1 font-semibold text-white hover:bg-rose-700"
          >
            Apply Scale
          </button>
          <button
            type="button"
            onClick={() => {
              setCalStart(null);
              setCalEnd(null);
              setCalPromptOpen(false);
            }}
            className="rounded px-2 py-1 text-slate-500 hover:bg-slate-100"
          >
            Cancel
          </button>
        </form>
      )}

      {/* Inline room label & type editor on double-click */}
      {inlineRoomEdit && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            updateRoom(inlineRoomEdit.roomId, {
              name: inlineRoomEdit.name.trim() || 'Room',
              type: inlineRoomEdit.type,
            });
            setInlineRoomEdit(null);
          }}
          style={{
            left: inlineRoomEdit.screenPt.x,
            top: inlineRoomEdit.screenPt.y,
          }}
          className="absolute z-20 flex -translate-x-1/2 -translate-y-1/2 flex-col gap-1.5 rounded-xl border border-blue-500 bg-white p-2.5 text-xs shadow-xl"
        >
          <input
            autoFocus
            type="text"
            value={inlineRoomEdit.name}
            onChange={(e) =>
              setInlineRoomEdit({ ...inlineRoomEdit, name: e.target.value })
            }
            placeholder="Room name"
            className="w-40 rounded border border-slate-200 px-2 py-1 font-semibold text-slate-900 focus:border-blue-500 focus:outline-none"
          />
          <div className="flex items-center gap-1.5">
            <select
              value={inlineRoomEdit.type}
              onChange={(e) =>
                setInlineRoomEdit({
                  ...inlineRoomEdit,
                  type: e.target.value as import('../../types/floorplan.ts').RoomType,
                })
              }
              className="flex-1 rounded border border-slate-200 bg-white px-1.5 py-1 text-[11px] capitalize text-slate-800"
            >
              {(
                [
                  'living',
                  'bedroom',
                  'kitchen',
                  'bathroom',
                  'dining',
                  'study',
                  'balcony',
                  'hallway',
                  'garage',
                  'custom',
                ] as const
              ).map((rt) => (
                <option key={rt} value={rt}>
                  {rt}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="rounded bg-blue-600 px-2.5 py-1 font-semibold text-white hover:bg-blue-700"
            >
              Save
            </button>
          </div>
        </form>
      )}

      {/* Floating Bottom-Left Zoom Pill (Figma/Miro style, centers cleanly) */}
      <div className="absolute bottom-5 left-3 z-20 flex items-center rounded-full border border-slate-200 bg-white/95 p-0.5 text-xs shadow-md backdrop-blur">
        <button
          type="button"
          onClick={() => applyZoomFactor(1 / 1.2)}
          title="Zoom Out (centered)"
          className="rounded-full p-1.5 text-slate-700 transition hover:bg-slate-100"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => setZoomMenuOpen((v) => !v)}
            title="Zoom options"
            className="font-mono-tabular flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold text-slate-800 transition hover:bg-slate-100"
          >
            <span>{Math.round((camera.zoomPxPerMm / 0.04) * 100)}%</span>
            <ChevronUp className="h-3 w-3 text-slate-500" />
          </button>

          {zoomMenuOpen && (
            <div className="absolute bottom-full left-0 z-30 mb-2 w-44 overflow-hidden rounded-xl border border-slate-200 bg-white p-1 shadow-xl">
              <button
                type="button"
                onClick={() => {
                  applyZoomFactor(1.2);
                  setZoomMenuOpen(false);
                }}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <span>Zoom In</span>
                <span className="font-mono-tabular text-[10px] text-slate-400">
                  +20%
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  applyZoomFactor(1 / 1.2);
                  setZoomMenuOpen(false);
                }}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <span>Zoom Out</span>
                <span className="font-mono-tabular text-[10px] text-slate-400">
                  −20%
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  handleCenterHome();
                  setZoomMenuOpen(false);
                }}
                className="flex w-full items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <LocateFixed className="h-3 w-3 text-blue-600" />
                <span>Center Home</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const rect = containerRef.current?.getBoundingClientRect();
                  if (rect) fitToViewport(rect.width, rect.height);
                  setZoomMenuOpen(false);
                }}
                className="flex w-full items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Maximize2 className="h-3 w-3 text-blue-600" />
                <span>Fit to Canvas</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const rect = containerRef.current?.getBoundingClientRect();
                  const vw = rect?.width ?? viewportSize.w;
                  const vh = rect?.height ?? viewportSize.h;
                  setCamera(
                    computeCenteredCameraForViewport(0.04, plotBounds, vw, vh)
                  );
                  setZoomMenuOpen(false);
                }}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <span>Reset 100%</span>
                <span className="font-mono-tabular text-[10px] text-slate-400">
                  1:1
                </span>
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => applyZoomFactor(1.2)}
          title="Zoom In (centered)"
          className="rounded-full p-1.5 text-slate-700 transition hover:bg-slate-100"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={handleCenterHome}
          title="Center Home in Canvas"
          className="rounded-full border-l border-slate-200 p-1.5 pl-2 text-blue-600 transition hover:bg-blue-50"
        >
          <LocateFixed className="h-3.5 w-3.5" />
        </button>
      </div>

      {!hideSunControl && <SunTimeControl className="right-6 bottom-5" />}

      {/* Horizontal Slideable Scrollbar (Bottom Edge) */}
      <div
        role="scrollbar"
        aria-orientation="horizontal"
        onPointerDown={(e) => {
          if (e.target !== e.currentTarget) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const clickRatio = Math.max(
            0,
            Math.min(
              1,
              (e.clientX - rect.left - thumbW / 2) / Math.max(1, trackW - thumbW)
            )
          );
          const nextVisLeft =
            scrollMetrics.wsMinX +
            clickRatio * Math.max(0, scrollMetrics.wsW - scrollMetrics.visW);
          setCamera({
            ...camera,
            panX: -nextVisLeft * camera.zoomPxPerMm,
          });
        }}
        className="absolute right-5 bottom-0.5 left-2 z-20 h-3 cursor-pointer rounded-full bg-slate-200/75 backdrop-blur-xs transition hover:bg-slate-300/75"
      >
        <div
          style={{ width: thumbW, transform: `translateX(${thumbLeft}px)` }}
          onPointerDown={(e) => {
            e.stopPropagation();
            e.currentTarget.setPointerCapture(e.pointerId);
            scrollDragRef.current = {
              axis: 'x',
              startClient: e.clientX,
              startOffsetRatio: scrollMetrics.thumbOffsetRatioX,
              trackSpanPx: trackW,
              thumbSpanPx: thumbW,
              wsMin: scrollMetrics.wsMinX,
              wsSpan: scrollMetrics.wsW,
              visSpan: scrollMetrics.visW,
            };
          }}
          onPointerMove={(e) => {
            const d = scrollDragRef.current;
            if (!d || d.axis !== 'x') return;
            const denom = Math.max(1, d.trackSpanPx - d.thumbSpanPx);
            const nextRatio = Math.max(
              0,
              Math.min(1, d.startOffsetRatio + (e.clientX - d.startClient) / denom)
            );
            const nextVisLeft =
              d.wsMin + nextRatio * Math.max(0, d.wsSpan - d.visSpan);
            setCamera({
              ...camera,
              panX: -nextVisLeft * camera.zoomPxPerMm,
            });
          }}
          onPointerUp={(e) => {
            if (scrollDragRef.current?.axis === 'x') {
              scrollDragRef.current = null;
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
            }
          }}
          title="Drag to scroll left / right across floor plan"
          className="h-full cursor-grab rounded-full bg-slate-500/80 transition-colors hover:bg-blue-600 active:cursor-grabbing active:bg-blue-700"
        />
      </div>

      {/* Vertical Slideable Scrollbar (Right Edge) */}
      <div
        role="scrollbar"
        aria-orientation="vertical"
        onPointerDown={(e) => {
          if (e.target !== e.currentTarget) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const clickRatio = Math.max(
            0,
            Math.min(
              1,
              (e.clientY - rect.top - thumbH / 2) / Math.max(1, trackH - thumbH)
            )
          );
          const nextVisTop =
            scrollMetrics.wsMinY +
            clickRatio * Math.max(0, scrollMetrics.wsH - scrollMetrics.visH);
          setCamera({
            ...camera,
            panY: -nextVisTop * camera.zoomPxPerMm,
          });
        }}
        className="absolute top-2 right-0.5 bottom-5 z-20 w-3 cursor-pointer rounded-full bg-slate-200/75 backdrop-blur-xs transition hover:bg-slate-300/75"
      >
        <div
          style={{ height: thumbH, transform: `translateY(${thumbTop}px)` }}
          onPointerDown={(e) => {
            e.stopPropagation();
            e.currentTarget.setPointerCapture(e.pointerId);
            scrollDragRef.current = {
              axis: 'y',
              startClient: e.clientY,
              startOffsetRatio: scrollMetrics.thumbOffsetRatioY,
              trackSpanPx: trackH,
              thumbSpanPx: thumbH,
              wsMin: scrollMetrics.wsMinY,
              wsSpan: scrollMetrics.wsH,
              visSpan: scrollMetrics.visH,
            };
          }}
          onPointerMove={(e) => {
            const d = scrollDragRef.current;
            if (!d || d.axis !== 'y') return;
            const denom = Math.max(1, d.trackSpanPx - d.thumbSpanPx);
            const nextRatio = Math.max(
              0,
              Math.min(1, d.startOffsetRatio + (e.clientY - d.startClient) / denom)
            );
            const nextVisTop =
              d.wsMin + nextRatio * Math.max(0, d.wsSpan - d.visSpan);
            setCamera({
              ...camera,
              panY: -nextVisTop * camera.zoomPxPerMm,
            });
          }}
          onPointerUp={(e) => {
            if (scrollDragRef.current?.axis === 'y') {
              scrollDragRef.current = null;
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
            }
          }}
          title="Drag to scroll up / down across floor plan"
          className="w-full cursor-grab rounded-full bg-slate-500/80 transition-colors hover:bg-blue-600 active:cursor-grabbing active:bg-blue-700"
        />
      </div>

      {/* Floating 'i' Vastu Info Badge on Selected Room */}
      {(() => {
        const selRoom = selectedRoomId
          ? project.rooms.find((r) => r.id === selectedRoomId) ?? null
          : null;
        if (!selRoom || roomSwapDrag) return null;
        const report = buildRoomVastuReport(selRoom, project);
        const scr = worldToScreen(selRoom.center, camera);
        const inView =
          scr.x >= 20 &&
          scr.x <= viewportSize.w - 40 &&
          scr.y >= 20 &&
          scr.y <= viewportSize.h - 40;
        const badgeColor =
          report.status === 'ideal'
            ? 'bg-emerald-600 hover:bg-emerald-700 border-emerald-200'
            : report.status === 'neutral'
              ? 'bg-amber-500 hover:bg-amber-600 border-amber-200'
              : 'bg-rose-600 hover:bg-rose-700 border-rose-200';
        const isOpen = vastuPopoverRoomId === selRoom.id;
        return (
          <>
            {inView && (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  setVastuPopoverRoomId(isOpen ? null : selRoom.id);
                }}
                style={{
                  left: Math.min(viewportSize.w - 42, Math.max(12, scr.x + 56)),
                  top: Math.max(12, Math.min(viewportSize.h - 42, scr.y - 34)),
                }}
                title={`Vastu Guide: ${selRoom.name} (${report.score}/100 · ${report.compassZone}) — Click to open`}
                aria-label={`Open Vastu Guide for ${selRoom.name}`}
                className={`absolute z-30 flex h-7 w-7 items-center justify-center rounded-full border-2 text-white shadow-lg transition-transform hover:scale-110 cursor-pointer ${badgeColor}`}
              >
                <Info className="h-4 w-4" />
              </button>
            )}
            {isOpen && (
              <div className="absolute right-8 top-14 z-40">
                <VastuInfoPanel
                  room={selRoom}
                  project={project}
                  mode="popover"
                  onClose={() => setVastuPopoverRoomId(null)}
                />
              </div>
            )}
          </>
        );
      })()}

      {/* Quick Floating Kitchen Cabinet Reverse & Sink Bar */}
      {activeTool === 'select' &&
        !roomSwapDrag &&
        !swapPickSourceRoomId &&
        !openingDragState &&
        selectedFurnitureId &&
        (() => {
          const item = project.furniture.find(
            (f) => f.id === selectedFurnitureId
          );
          if (!item || !isKitchenCabinetItem(item)) return null;
          const isOpenSlab = isOpenKitchenSlabItem(item);
          const curSink =
            item.cabinetSinkType ?? getDefaultSinkType(item.catalogId);
          const curStools =
            item.cabinetStoolCount ??
            getDefaultStoolCount(item.catalogId, item.widthMm);
          const curLedge =
            item.cabinetRaisedLedge ?? getDefaultRaisedLedge(item.catalogId);
          return (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute bottom-14 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-full border border-emerald-200 bg-white/95 px-3 py-1 text-[11px] shadow-md backdrop-blur"
            >
              <span className="font-semibold text-slate-800">{item.name}</span>
              <span className="mx-0.5 text-slate-300">|</span>
              <button
                type="button"
                onClick={() =>
                  updateFurniture(item.id, flipKitchenCabinetH(item))
                }
                title="Reverse Left ↔ Right (Seedha ↔ Ulta)"
                className="flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold text-emerald-700 hover:bg-emerald-50"
              >
                <FlipHorizontal2 className="h-3 w-3" />
                <span>Reverse L↔R</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  updateFurniture(item.id, flipKitchenCabinetV(item))
                }
                title={
                  isOpenSlab
                    ? 'Flip Seating / Bar Stools Side'
                    : 'Flip Top ↔ Bottom'
                }
                className="flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold text-slate-700 hover:bg-slate-100"
              >
                <FlipVertical2 className="h-3 w-3 text-emerald-600" />
                <span>{isOpenSlab ? 'Flip Stools' : 'Flip T↔B'}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  updateFurniture(item.id, {
                    rotationDeg: (item.rotationDeg + 90) % 360,
                  })
                }
                title="Rotate +90° (R)"
                className="flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold text-slate-700 hover:bg-slate-100"
              >
                <RotateCw className="h-3 w-3 text-blue-600" />
                <span>+90°</span>
              </button>
              {isOpenSlab ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const cycle = [0, 2, 3, 4];
                      const next =
                        cycle[(cycle.indexOf(curStools) + 1) % cycle.length];
                      updateFurniture(item.id, { cabinetStoolCount: next });
                    }}
                    title="Cycle Bar Stools (0 / 2 / 3 / 4)"
                    className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-700 hover:bg-emerald-100 hover:text-emerald-800"
                  >
                    {curStools === 0 ? 'No Stools' : `${curStools} Stools`}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateFurniture(item.id, {
                        cabinetRaisedLedge: !curLedge,
                      })
                    }
                    title="Toggle 2-Tier Raised Serving Ledge"
                    className={`rounded-full px-2 py-0.5 font-semibold ${
                      curLedge
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {curLedge ? '2-Tier Ledge' : 'Flat Slab'}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    updateFurniture(item.id, {
                      cabinetSinkType:
                        curSink === 'double' ? 'single' : 'double',
                    })
                  }
                  title="Toggle Single / Double Sink"
                  className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-700 hover:bg-emerald-100 hover:text-emerald-800"
                >
                  {curSink === 'double' ? 'Double Sink' : 'Single Sink'}
                </button>
              )}
            </div>
          );
        })()}

      {/* Clickable Live Vastu Micro-Hint Pill + Explanation Card */}
      {(() => {
        if (!selectedFurnitureId || roomSwapDrag) return null;
        const item = project.furniture.find((f) => f.id === selectedFurnitureId);
        if (!item) return null;
        const hint = getLivePlacementVastuHint(item, project);
        if (!hint) return null;
        const isExpanded = hintExpandedId === item.id;
        const pillClass =
          hint.status === 'ideal'
            ? 'border-emerald-400 bg-emerald-50 text-emerald-950 hover:bg-emerald-100'
            : hint.status === 'neutral'
              ? 'border-amber-400 bg-amber-50 text-amber-950 hover:bg-amber-100'
              : 'border-rose-400 bg-rose-50 text-rose-950 hover:bg-rose-100';
        return (
          <div
            data-vastu-popover="true"
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
            className="absolute top-3 left-1/2 z-30 flex -translate-x-1/2 flex-col items-center gap-1.5 select-text"
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setHintExpandedId(isExpanded ? null : item.id);
              }}
              className={`inline-flex items-center gap-1.5 rounded-full border-2 px-3 py-1 text-xs font-bold shadow-md cursor-pointer transition-colors ${pillClass}`}
              title="Click for full Vastu explanation"
            >
              <span>Vastu · {hintLang === 'hinglish' ? hint.labelHinglish : hint.labelEn}</span>
              <Info className="h-3.5 w-3.5 shrink-0" />
            </button>

            {isExpanded && (
              <div className="w-[330px] max-w-[calc(100vw-32px)] rounded-xl border-2 border-slate-300 bg-white p-3 text-xs text-slate-900 shadow-2xl">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-950">
                    {item.name} · Vastu Explanation
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        setHintLang((prev) => (prev === 'hinglish' ? 'en' : 'hinglish'))
                      }
                      className="rounded border border-slate-400 bg-slate-50 px-1.5 py-0.5 text-[10px] font-bold text-slate-900 hover:bg-slate-200 cursor-pointer"
                    >
                      {hintLang === 'hinglish' ? 'EN' : 'Hinglish'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setHintExpandedId(null)}
                      className="rounded p-0.5 text-slate-700 hover:bg-slate-200 cursor-pointer"
                      aria-label="Close explanation"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <div className="mt-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-800">
                  <div>
                    <strong className="text-slate-950">Now:</strong> {hint.currentDir}
                  </div>
                  <div className="mt-0.5">
                    <strong className="text-emerald-900">Ideal:</strong> {hint.idealDir}
                  </div>
                </div>
                <p className="mt-2 text-xs font-medium leading-relaxed text-slate-800">
                  {hintLang === 'hinglish' ? hint.tipHinglish : hint.tipEn}
                </p>
              </div>
            )}
          </div>
        );
      })()}
    </div>
  );
};
