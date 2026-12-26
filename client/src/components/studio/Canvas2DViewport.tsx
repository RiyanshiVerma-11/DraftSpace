import React, { useEffect, useRef, useState } from 'react';
import { ChevronUp, Maximize2, Minus, Plus } from 'lucide-react';
import {
  renderFloorPlan2D,
  screenToWorld,
  worldToScreen,
} from '../../canvas/renderer2d.ts';
import {
  findClosestWallForOpening,
  hitTestProject,
} from '../../canvas/hitTest.ts';
import { angleDeg, dist, normalize, sub } from '../../core/geometry.ts';
import { FURNITURE_CATALOG, OPENING_CATALOG } from '../../core/furnitureCatalog.ts';
import {
  createLShapeWalls,
  createRectangleWalls,
  createSquareWalls,
  createUShapeWalls,
} from '../../core/shapes.ts';
import { formatLength, fromMm, roundForUnit, toMm } from '../../core/units.ts';
import { findSnapPoint, type SnapResult } from '../../core/wallOps.ts';
import { projectPointOntoWall, useStudioStore } from '../../store/studioStore.ts';
import type { Point2D, WallSegment } from '../../types/floorplan.ts';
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
    commitWall,
    commitShapeWalls,
    beginDragSnapshot,
    previewMoveWallEndpoint,
    previewMoveWallWhole,
    finalizeWallGeometryChange,
    addOpening,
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
  const [draggingWallId, setDraggingWallId] = useState<string | null>(null);
  const [pointerWorld, setPointerWorld] = useState<Point2D | null>(null);
  const [snapResult, setSnapResult] = useState<SnapResult | null>(null);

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
    | { kind: 'endpoint'; wallId: string; end: 'start' | 'end' }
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
    | null
  >(null);

  const spaceHeldRef = useRef(false);

  // Fit viewport once per loaded project
  useEffect(() => {
    if (!project || !containerRef.current) return;
    if (fittedOnceRef.current === project.id) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (rect.width > 20 && rect.height > 20) {
      fitToViewport(rect.width, rect.height);
      fittedOnceRef.current = project.id;
    }
  }, [project, fitToViewport]);

  // Reset active tool drafts when tool switches
  useEffect(() => {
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
            const orthoActive = e.shiftKey ? !orthoEnabled : orthoEnabled;
            const rawDir =
              dist(wallStart, pointerWorld) > 10
                ? orthoActive
                  ? Math.abs(pointerWorld.x - wallStart.x) >=
                    Math.abs(pointerWorld.y - wallStart.y)
                    ? { x: Math.sign(pointerWorld.x - wallStart.x) || 1, y: 0 }
                    : { x: 0, y: Math.sign(pointerWorld.y - wallStart.y) || 1 }
                  : normalize(sub(pointerWorld, wallStart))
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

      renderFloorPlan2D(ctx, rect.width, rect.height, project, camera, {
        selectedWallId,
        selectedOpeningId,
        selectedFurnitureId,
        selectedRoomId,
        selectedPillarId,
        selectedMepId,
        selectedMepRunId,
        hoveredWallId,
        gridEnabled,
        dimensionsEnabled,
        showVastuGrid,
        showMepLayer: showMepLayer || activeTool === 'mep',
        showBelowGhost,
        belowFloor,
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
          const sx = camera.panX + pointerWorld.x * camera.zoomPxPerMm;
          const sy = camera.panY + pointerWorld.y * camera.zoomPxPerMm;
          const wPx = cat.widthMm * camera.zoomPxPerMm;
          const dPx = cat.depthMm * camera.zoomPxPerMm;
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate((furnGhostRot * Math.PI) / 180);
          ctx.fillStyle = 'rgba(37, 99, 235, 0.16)';
          ctx.strokeStyle = '#2563EB';
          ctx.lineWidth = 1.5;
          ctx.setLineDash([4, 3]);
          ctx.fillRect(-wPx / 2, -dPx / 2, wPx, dPx);
          ctx.strokeRect(-wPx / 2, -dPx / 2, wPx, dPx);
          ctx.restore();
        }
      }
    };

    draw();
    const obs = new ResizeObserver(draw);
    obs.observe(container);
    return () => obs.disconnect();
  });

  if (!project) return null;

  const getLocalPx = (e: React.MouseEvent): Point2D => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const computeSnappedWorld = (
    localPx: Point2D,
    anchorStart?: Point2D | null,
    shiftHeld = false
  ) => {
    const rawWorld = screenToWorld(localPx, camera);
    return findSnapPoint(rawWorld, {
      walls: project.walls,
      zoomPxPerMm: camera.zoomPxPerMm,
      unit: project.config.unit,
      snapEnabled,
      gridEnabled,
      // Default 90° ortho when orthoEnabled is ON; hold Shift to temporarily toggle free-angle
      orthoEnabled: shiftHeld ? !orthoEnabled : orthoEnabled,
      anchorStart,
    });
  };

  const handleMouseDown = (e: React.MouseEvent) => {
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
      // Right-click ends wall chain or cancels shape / MEP line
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
        };
      } else if (hit.kind === 'wall') {
        selectWall(hit.wallId);
        const w = project.walls.find((x) => x.id === hit.wallId);
        if (w && !w.locked) {
          beginDragSnapshot();
          setDraggingWallId(hit.wallId);
          dragRef.current = {
            kind: 'wall-body',
            wallId: hit.wallId,
            startWorld: worldRaw,
            origWalls: structuredClone(project.walls),
          };
        }
      } else if (hit.kind === 'opening') {
        selectOpening(hit.openingId);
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
      addFurniture({
        catalogId: cat.catalogId,
        name: cat.name,
        category: cat.category,
        x: pt.x,
        y: pt.y,
        widthMm: cat.widthMm,
        depthMm: cat.depthMm,
        heightMm: cat.heightMm,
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

  const handleMouseMove = (e: React.MouseEvent) => {
    const localPx = getLocalPx(e);

    if (dragRef.current) {
      const d = dragRef.current;
      if (d.kind === 'pan') {
        setCamera({
          ...camera,
          panX: d.origPan.x + (e.clientX - d.startClient.x),
          panY: d.origPan.y + (e.clientY - d.startClient.y),
        });
        return;
      }
      if (d.kind === 'endpoint') {
        const hostWall = project.walls.find((w) => w.id === d.wallId);
        const otherAnchor = hostWall
          ? d.end === 'start'
            ? hostWall.end
            : hostWall.start
          : null;
        const snap = computeSnappedWorld(localPx, otherAnchor, e.shiftKey);
        setSnapResult(snap);
        previewMoveWallEndpoint(d.wallId, d.end, snap.point);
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
        previewMoveFurniture(
          d.furnitureId,
          worldRaw.x - d.offsetMm.x,
          worldRaw.y - d.offsetMm.y
        );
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
    setSnapResult(snap);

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
      const hit = hitTestProject(
        worldRaw,
        project,
        camera.zoomPxPerMm,
        selectedWallId
      );
      setHoveredWallId(hit?.kind === 'wall' ? hit.wallId : null);
    } else {
      setHoveredWallId(null);
    }
  };

  const handleMouseUp = (e: React.MouseEvent) => {
    setDraggingWallId(null);
    if (dragRef.current) {
      const kind = dragRef.current.kind;
      dragRef.current = null;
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

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const localPx = getLocalPx(e);
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    const nextZoom = Math.max(
      0.006,
      Math.min(0.45, camera.zoomPxPerMm * factor)
    );
    const scaleRatio = nextZoom / camera.zoomPxPerMm;
    setCamera({
      zoomPxPerMm: nextZoom,
      panX: localPx.x - (localPx.x - camera.panX) * scaleRatio,
      panY: localPx.y - (localPx.y - camera.panY) * scaleRatio,
    });
  };

  const cursorClass =
    activeTool === 'pan' || spaceHeldRef.current
      ? 'cursor-grab active:cursor-grabbing'
      : activeTool === 'select'
        ? hoveredWallId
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
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onDoubleClick={handleDoubleClick}
        onWheel={handleWheel}
        onContextMenu={(e) => e.preventDefault()}
        className="block h-full w-full"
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
                <span className="font-mono-tabular font-semibold text-blue-600">
                  {Math.round(angleDeg(wallStart, pointerWorld))}°
                </span>
              )}
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                {orthoEnabled ? '90° Ortho · Shift = Free' : 'Free Angle · Shift = 90°'}
              </span>
              <span className="text-slate-400">Esc / Right-click to finish</span>
            </>
          ) : (
            <span className="text-slate-600">
              Click anywhere on canvas or boundary wall to start{' '}
              <strong className="text-slate-900">
                {orthoEnabled ? '90° straight' : 'free-angle'}{' '}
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

      {/* Floating Bottom-Left Zoom Pill (Figma/Miro style) */}
      <div className="absolute bottom-3 left-3 z-20 flex items-center rounded-full border border-slate-200 bg-white/95 p-0.5 text-xs shadow-md backdrop-blur">
        <button
          type="button"
          onClick={() =>
            setCamera({
              ...camera,
              zoomPxPerMm: Math.max(0.006, camera.zoomPxPerMm / 1.2),
            })
          }
          title="Zoom Out"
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
            <div className="absolute bottom-full left-0 z-30 mb-2 w-40 overflow-hidden rounded-xl border border-slate-200 bg-white p-1 shadow-xl">
              <button
                type="button"
                onClick={() => {
                  setCamera({
                    ...camera,
                    zoomPxPerMm: Math.min(0.45, camera.zoomPxPerMm * 1.2),
                  });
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
                  setCamera({
                    ...camera,
                    zoomPxPerMm: Math.max(0.006, camera.zoomPxPerMm / 1.2),
                  });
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
                  const z = 0.04;
                  const cw = rect?.width ?? 800;
                  const ch = rect?.height ?? 600;
                  setCamera({
                    zoomPxPerMm: z,
                    panX: (cw - project.config.breadthMm * z) / 2,
                    panY: (ch - project.config.lengthMm * z) / 2,
                  });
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
          onClick={() =>
            setCamera({
              ...camera,
              zoomPxPerMm: Math.min(0.45, camera.zoomPxPerMm * 1.2),
            })
          }
          title="Zoom In"
          className="rounded-full p-1.5 text-slate-700 transition hover:bg-slate-100"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>

      {!hideSunControl && <SunTimeControl className="right-4 bottom-3" />}
    </div>
  );
};
