import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Copy,
  Eye,
  FlipHorizontal2,
  Footprints,
  Layers,
  Maximize2,
  Minimize2,
  Orbit,
  RotateCcw,
  RotateCw,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_WALK_FOV_DEG,
  MAX_ORBIT_POLAR_DEG,
  MIN_ORBIT_POLAR_DEG,
  ORBIT_CAMERA_FOV_DEG,
  computeDefaultWalkPose,
  computeEffectiveWalkFovDeg,
  computeHorizontalFovDeg,
  computeOrbitFocusOnPoint,
  computeOrbitPoseFromSliders,
  computeOrbitSlidersFromPose,
  getOrbit3DBounds,
  mapMiniMapClickToWorldMm,
  normalizeAngleDeg360,
  type OrbitCameraSlidersState,
} from '../core/cameraMath.ts';
import { FURNITURE_CATALOG, OPENING_CATALOG } from '../core/furnitureCatalog.ts';
import {
  closestPointOnSegment,
  dist,
  getCompassMapping,
  getWallOffsets,
  normalize,
  perpCW,
  pointInPolygon,
  sub,
  wallToPolygon,
} from '../core/geometry.ts';
import {
  compute3DFloorDragPositionMm,
  resolveEditableHitFromObject,
  type EditableEntityKind,
} from '../core/placement3d.ts';
import { resolveFloorStairAssemblies, snapStaircaseDuringDrag } from '../core/stairs.ts';
import { computeSolarVector } from '../core/sunlight.ts';
import { SunTimeControl } from '../components/studio/SunTimeControl.tsx';
import { projectPointOntoWall, useStudioStore } from '../store/studioStore.ts';
import type { FloorLevel, FloorPlanProject, Opening, Point2D } from '../types/floorplan.ts';
import { findClosestWallForOpening, findWallForOpeningDrag } from './hitTest.ts';
import {
  buildFurnitureMesh3D,
  buildStairAssemblyMesh3D,
} from './furniture3d.ts';
import {
  getFloorThreeMaterial,
  getWallThreeMaterial,
  resolveFloorMaterialForRoom,
} from './materials3d.ts';

interface MiniMapPose {
  xMm: number;
  yMm: number;
  targetXMm: number;
  targetYMm: number;
  yawRad: number;
  hFovDeg: number;
}

interface WalkSliderState {
  yawDeg: number;
  pitchDeg: number;
}

const WALK_FOV_PRESETS = [
  { label: 'Normal', fov: 68 },
  { label: 'Wide', fov: DEFAULT_WALK_FOV_DEG },
  { label: 'Ultra', fov: 96 },
] as const;

function disposeObjectTree(root: THREE.Object3D) {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.LineSegments) {
      obj.geometry?.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m && typeof m.dispose === 'function') m.dispose();
      }
    }
  });
  root.clear();
}

function tagEntitySubtree(
  obj: THREE.Object3D,
  entityKind: EditableEntityKind,
  entityId: string,
  extra?: Record<string, unknown>
) {
  obj.userData = { ...obj.userData, entityKind, entityId, ...extra };
}

export const Scene3DView: React.FC<{
  project: FloorPlanProject;
  compact?: boolean;
  editable?: boolean;
}> = ({ project, compact = false, editable = false }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [cutaway, setCutaway] = useState(false);
  const [navMode, setNavMode] = useState<'orbit' | 'walk'>('orbit');
  const [walkFovDeg, setWalkFovDeg] = useState<number>(DEFAULT_WALK_FOV_DEG);
  const [solidWalls, setSolidWalls] = useState(true);
  const [camResetToken, setCamResetToken] = useState(0);
  const [miniPose, setMiniPose] = useState<MiniMapPose | null>(null);
  const [miniHoveredRoomName, setMiniHoveredRoomName] = useState<string | null>(null);
  const [miniHoveredRoomId, setMiniHoveredRoomId] = useState<string | null>(null);
  const [slidersOpen, setSlidersOpen] = useState(() => !compact);
  const [dragCommitTick, setDragCommitTick] = useState(0);
  const miniSvgRef = useRef<SVGSVGElement | null>(null);
  const miniDragRef = useRef(false);

  const initPlotW = Math.max(2, project.config.breadthMm * 0.001);
  const initPlotL = Math.max(2, project.config.lengthMm * 0.001);
  const initSpan = Math.max(initPlotW, initPlotL, 6);
  const [orbitSliders, setOrbitSliders] = useState<OrbitCameraSlidersState>(() =>
    computeOrbitSlidersFromPose(
      [initPlotW / 2 + initSpan * 0.85, initSpan * 0.95, initPlotL / 2 + initSpan * 1.1],
      [initPlotW / 2, 0.7, initPlotL / 2],
      initPlotW,
      initPlotL
    )
  );
  const [walkSliders, setWalkSliders] = useState<WalkSliderState>({
    yawDeg: 0,
    pitchDeg: -2,
  });

  const {
    viewMode,
    setViewMode,
    activeTool,
    selectedRoomId,
    selectedWallId,
    selectedOpeningId,
    selectedFurnitureId,
    selectedPillarId,
    selectedMepId,
    clearSelection,
    updateFurniture,
    duplicateFurniture,
    deleteFurniture,
    updateOpening,
    deleteOpening,
    deletePillar,
    deleteMepItem,
    deleteWall,
    autoFurnishRoom,
    showAllFloors3D,
    toggleAllFloors3D,
    showMepLayer,
    toggleMepLayer,
    tourFocusTarget,
  } = useStudioStore();

  const navModeRef = useRef(navMode);
  navModeRef.current = navMode;
  const walkFovRef = useRef(walkFovDeg);
  walkFovRef.current = walkFovDeg;
  const solidWallsRef = useRef(solidWalls);
  solidWallsRef.current = solidWalls;
  const projectRef = useRef(project);
  projectRef.current = project;
  const editableRef = useRef(editable);
  editableRef.current = editable;
  const activeToolRef = useRef(activeTool);
  activeToolRef.current = activeTool;
  const cutawayRef = useRef(cutaway);
  cutawayRef.current = cutaway;
  const showAllFloorsRef = useRef(showAllFloors3D);
  showAllFloorsRef.current = showAllFloors3D;
  const showMepRef = useRef(showMepLayer);
  showMepRef.current = showMepLayer;

  // On-screen Walk D-Pad hold state
  const walkPadRef = useRef({
    forward: false,
    backward: false,
    left: false,
    right: false,
    turnLeft: false,
    turnRight: false,
  });

  // Persistent Three.js engine refs so edits/selections never tear down WebGL
  const engineRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGLRenderer;
    controls: OrbitControls;
    dirLight: THREE.DirectionalLight;
    fillLight: THREE.PointLight;
    envGroup: THREE.Group;
    worldGroup: THREE.Group;
    selectionGroup: THREE.Group;
    editableMeshes: Map<string, THREE.Object3D>;
    activeBaseYM: number;
    walkState: {
      x: number;
      y: number;
      z: number;
      yaw: number;
      pitch: number;
      stepPhase: number;
      glideTarget: { x: number; z: number } | null;
      dragging: boolean;
      lastClientX: number;
      lastClientY: number;
    };
  } | null>(null);

  const savedOrbitRef = useRef<{
    pos: [number, number, number];
    target: [number, number, number];
  } | null>(null);
  const savedWalkRef = useRef<{
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
  } | null>(null);
  const lastProjectIdRef = useRef<string | null>(null);
  const lastResetTokenRef = useRef(camResetToken);
  const tourFocusRef = useRef(tourFocusTarget);
  tourFocusRef.current = tourFocusTarget;
  const lastHandledTourNonceRef = useRef<number>(0);
  const suppressSliderSyncRef = useRef(false);

  // Active 3D object drag ref (avoids rebuilding worldGroup mid-drag for 60fps smoothness)
  const activeDragRef = useRef<{
    kind: 'furniture' | 'pillar' | 'mep-item' | 'opening';
    id: string;
    obj: THREE.Object3D | null;
    origObjPos: { x: number; z: number };
    trackedVisuals: Array<{
      node: THREE.Object3D;
      origX: number;
      origZ: number;
    }>;
    joinedOrigPositions?: Array<{ id: string; x: number; y: number }>;
    startClientX: number;
    startClientY: number;
    startFloorMm: { x: number; y: number };
    origEntityMm: { x: number; y: number };
    origOpening?: Opening;
    latestOpeningWallId?: string;
    latestOpeningRatio?: number;
    hasMoved: boolean;
    snapshotTaken: boolean;
    skipWorldRebuild: boolean;
  } | null>(null);

  const edgeScrollDragRef = useRef<{
    axis: 'x' | 'z';
    startClient: number;
    startRatio: number;
    trackPx: number;
    thumbPx: number;
  } | null>(null);

  // 1. Mount persistent WebGLRenderer, Scene, Camera, OrbitControls, and event loop once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 600;
    const aspect = width / Math.max(1, height);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#E8EEF5');
    scene.fog = new THREE.Fog('#E8EEF5', 28, 95);

    const camera = new THREE.PerspectiveCamera(
      navModeRef.current === 'walk'
        ? computeEffectiveWalkFovDeg(walkFovRef.current, aspect)
        : ORBIT_CAMERA_FOV_DEG,
      aspect,
      0.04,
      200
    );

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      preserveDrawingBuffer: true,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = (MAX_ORBIT_POLAR_DEG * Math.PI) / 180;
    controls.minPolarAngle = (MIN_ORBIT_POLAR_DEG * Math.PI) / 180;

    const hemi = new THREE.HemisphereLight(0xffffff, 0xcbd5e1, 0.72);
    scene.add(hemi);

    const dirLight = new THREE.DirectionalLight(0xfffbeb, 1.35);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(2048, 2048);
    dirLight.shadow.bias = -0.0005;
    scene.add(dirLight);
    scene.add(dirLight.target);

    const fillLight = new THREE.PointLight(0xffffff, 0.45, 36);
    scene.add(fillLight);

    const envGroup = new THREE.Group();
    const worldGroup = new THREE.Group();
    const selectionGroup = new THREE.Group();
    scene.add(envGroup);
    scene.add(worldGroup);
    scene.add(selectionGroup);

    const curProj = projectRef.current;
    const initW = curProj.config.breadthMm * 0.001;
    const initL = curProj.config.lengthMm * 0.001;
    const defaultWalk = computeDefaultWalkPose(curProj.rooms, initW / 2, initL / 2);

    const walkState = {
      x: defaultWalk.x,
      y: defaultWalk.y,
      z: defaultWalk.z,
      yaw: defaultWalk.yaw,
      pitch: defaultWalk.pitch,
      stepPhase: 0,
      glideTarget: null as { x: number; z: number } | null,
      dragging: false,
      lastClientX: 0,
      lastClientY: 0,
    };

    engineRef.current = {
      scene,
      camera,
      renderer,
      controls,
      dirLight,
      fillLight,
      envGroup,
      worldGroup,
      selectionGroup,
      editableMeshes: new Map(),
      activeBaseYM: 0,
      walkState,
    };

    const raycaster = new THREE.Raycaster();
    const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

    const getFloorIntersectMm = (clientX: number, clientY: number, baseYM: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
        -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1
      );
      raycaster.setFromCamera(ndc, camera);
      floorPlane.constant = -baseYM;
      const pt = new THREE.Vector3();
      if (!raycaster.ray.intersectPlane(floorPlane, pt)) return null;
      return { x: pt.x * 1000, y: pt.z * 1000 };
    };

    const getActiveFloor = (p: FloorPlanProject): FloorLevel => {
      const idx = p.activeFloorIndex ?? 0;
      if (p.floors && p.floors.length > 0) {
        return p.floors[Math.max(0, Math.min(idx, p.floors.length - 1))];
      }
      return {
        id: 'floor-0',
        name: 'Ground Floor',
        levelIndex: 0,
        floorHeightMm: p.config.defaultWallHeightMm,
        walls: p.walls,
        openings: p.openings,
        rooms: p.rooms,
        furniture: p.furniture,
        pillars: p.pillars ?? [],
      };
    };

    const resolveWalkCollision = (nx: number, nz: number): { x: number; z: number } => {
      if (!solidWallsRef.current) return { x: nx, z: nz };
      const activeFloor = getActiveFloor(projectRef.current);
      let px = nx * 1000;
      let pz = nz * 1000;

      for (let iter = 0; iter < 2; iter++) {
        for (const w of activeFloor.walls) {
          if (w.role === 'divider') continue;
          const wallLen = dist(w.start, w.end);
          if (wallLen < 30) continue;
          const cp = closestPointOnSegment({ x: px, y: pz }, w.start, w.end);
          const minClear = w.thicknessMm / 2 + 210;
          if (cp.distance >= minClear) continue;

          const posAlong = cp.t * wallLen;
          const inDoor = activeFloor.openings.some((op) => {
            if (op.wallId !== w.id || op.type.startsWith('window')) return false;
            const cMm = op.offsetRatio * wallLen;
            return Math.abs(posAlong - cMm) <= Math.max(200, op.widthMm / 2 - 120);
          });
          if (inDoor) continue;

          const pushVec = normalize(sub({ x: px, y: pz }, cp.point));
          const pushAmt = minClear - cp.distance;
          px += pushVec.x * pushAmt;
          pz += pushVec.y * pushAmt;
        }
      }
      return { x: px * 0.001, z: pz * 0.001 };
    };

    // Keep 3D camera sliders synced when user drags OrbitControls directly
    const onControlsChange = () => {
      if (navModeRef.current !== 'orbit' || suppressSliderSyncRef.current) return;
      const p = projectRef.current;
      const pW = p.config.breadthMm * 0.001;
      const pL = p.config.lengthMm * 0.001;
      const bounds = getOrbit3DBounds(pW, pL);
      controls.target.x = Math.max(bounds.minX, Math.min(bounds.maxX, controls.target.x));
      controls.target.z = Math.max(bounds.minZ, Math.min(bounds.maxZ, controls.target.z));
      controls.target.y = Math.max(0, Math.min(8, controls.target.y));
      setOrbitSliders(
        computeOrbitSlidersFromPose(
          [camera.position.x, camera.position.y, camera.position.z],
          [controls.target.x, controls.target.y, controls.target.z],
          pW,
          pL
        )
      );
    };
    controls.addEventListener('change', onControlsChange);

    let pendingOrbitClick: {
      clientX: number;
      clientY: number;
      hit: ReturnType<typeof resolveEditableHitFromObject>;
    } | null = null;

    const dom = renderer.domElement;
    const keys = new Set<string>();

    const onPointerDown = (e: PointerEvent) => {
      const eng = engineRef.current;
      if (!eng) return;

      if (navModeRef.current === 'walk') {
        walkState.dragging = true;
        walkState.lastClientX = e.clientX;
        walkState.lastClientY = e.clientY;
        return;
      }

      if (!editableRef.current || e.button !== 0) return;

      const store = useStudioStore.getState();
      const tool = activeToolRef.current;
      const rect = dom.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
        -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1
      );
      raycaster.setFromCamera(ndc, camera);
      const intersects = raycaster.intersectObjects(worldGroup.children, true);
      const hit =
        intersects.length > 0 ? resolveEditableHitFromObject(intersects[0].object) : null;

      if (tool === 'select') {
        if (
          hit &&
          (hit.kind === 'furniture' ||
            hit.kind === 'pillar' ||
            hit.kind === 'mep-item' ||
            hit.kind === 'opening')
        ) {
          const floorPt = getFloorIntersectMm(e.clientX, e.clientY, eng.activeBaseYM);
          if (!floorPt) return;

          const p = projectRef.current;
          let origX = floorPt.x;
          let origY = floorPt.y;
          let origOpening: Opening | undefined;

          if (hit.kind === 'furniture') {
            const item = p.furniture.find((f) => f.id === hit.id);
            if (!item) return;
            origX = item.x;
            origY = item.y;
          } else if (hit.kind === 'pillar') {
            const pil = (p.pillars ?? []).find((pl) => pl.id === hit.id);
            if (!pil) return;
            origX = pil.x;
            origY = pil.y;
          } else if (hit.kind === 'mep-item') {
            const m = (p.mepItems ?? []).find((mi) => mi.id === hit.id);
            if (!m) return;
            origX = m.x;
            origY = m.y;
          } else if (hit.kind === 'opening') {
            const op = p.openings.find((o) => o.id === hit.id);
            if (!op) return;
            origOpening = { ...op };
          }

          controls.enabled = false;
          const meshKey = `${hit.kind}:${hit.id}`;
          const obj = eng.editableMeshes.get(meshKey) ?? null;
          const joinedIds = Array.isArray(obj?.userData?.joinedIds)
            ? (obj!.userData.joinedIds as string[])
            : null;
          const joinedOrigPositions =
            hit.kind === 'furniture' && joinedIds && joinedIds.length > 1
              ? joinedIds
                  .map((jid) => {
                    const jf = p.furniture.find((f) => f.id === jid);
                    return jf ? { id: jid, x: jf.x, y: jf.y } : null;
                  })
                  .filter((v): v is { id: string; x: number; y: number } => v !== null)
              : undefined;
          const trackedVisuals = eng.selectionGroup.children
            .filter((ch) => ch.userData?.tracksDragEntity === hit.id)
            .map((ch) => ({
              node: ch,
              origX: ch.position.x,
              origZ: ch.position.z,
            }));
          activeDragRef.current = {
            kind: hit.kind,
            id: hit.id,
            obj,
            origObjPos: obj ? { x: obj.position.x, z: obj.position.z } : { x: 0, z: 0 },
            trackedVisuals,
            joinedOrigPositions,
            startClientX: e.clientX,
            startClientY: e.clientY,
            startFloorMm: floorPt,
            origEntityMm: { x: origX, y: origY },
            origOpening,
            latestOpeningWallId: origOpening?.wallId,
            latestOpeningRatio: origOpening?.offsetRatio,
            hasMoved: false,
            snapshotTaken: false,
            skipWorldRebuild: hit.kind !== 'opening',
          };
          return;
        }

        // Click-without-drag on room, wall, or background preserves smooth Orbit dragging
        pendingOrbitClick = { clientX: e.clientX, clientY: e.clientY, hit };
        return;
      }

      if (tool === 'furniture' || tool === 'opening' || tool === 'pillar' || tool === 'mep') {
        pendingOrbitClick = { clientX: e.clientX, clientY: e.clientY, hit };
        void store;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const eng = engineRef.current;
      if (!eng) return;

      if (navModeRef.current === 'walk') {
        if (!walkState.dragging) return;
        const dx = e.clientX - walkState.lastClientX;
        const dy = e.clientY - walkState.lastClientY;
        walkState.lastClientX = e.clientX;
        walkState.lastClientY = e.clientY;
        walkState.yaw -= dx * 0.0055;
        walkState.pitch = Math.max(-1.2, Math.min(1.2, walkState.pitch - dy * 0.0045));
        setWalkSliders({
          yawDeg: Math.round(normalizeAngleDeg360((walkState.yaw * 180) / Math.PI)),
          pitchDeg: Math.round((walkState.pitch * 180) / Math.PI),
        });
        return;
      }

      const drag = activeDragRef.current;
      if (!drag) return;

      const pixelDist = Math.hypot(
        e.clientX - drag.startClientX,
        e.clientY - drag.startClientY
      );
      if (!drag.hasMoved && pixelDist < 4) return;

      const floorPt = getFloorIntersectMm(e.clientX, e.clientY, eng.activeBaseYM);
      if (!floorPt) return;

      const store = useStudioStore.getState();
      const p = projectRef.current;

      if (!drag.hasMoved) {
        drag.hasMoved = true;
        if (drag.kind === 'furniture') store.selectFurniture(drag.id);
        else if (drag.kind === 'pillar') store.selectPillar(drag.id);
        else if (drag.kind === 'mep-item') store.selectMep(drag.id);
        else if (drag.kind === 'opening') store.selectOpening(drag.id);
      }

      if (drag.kind === 'opening' && drag.origOpening) {
        const res = findWallForOpeningDrag(
          floorPt,
          p.walls,
          drag.origOpening.widthMm,
          0.045,
          false
        );
        if (res.wall) {
          drag.latestOpeningWallId = res.wall.id;
          drag.latestOpeningRatio = res.offsetRatio;
          store.previewMoveOpening(drag.id, res.wall.id, res.offsetRatio);
        }
        return;
      }

      if (!drag.snapshotTaken) {
        drag.snapshotTaken = true;
        store.beginDragSnapshot();
      }

      const margin = 2000;
      const boundsMm = {
        minX: -margin,
        maxX: p.config.breadthMm + margin,
        minY: -margin,
        maxY: p.config.lengthMm + margin,
      };
      const snapStep = store.snapEnabled && !e.shiftKey ? 50 : 0;
      let nextPos = compute3DFloorDragPositionMm(
        drag.origEntityMm,
        drag.startFloorMm,
        floorPt,
        boundsMm,
        snapStep
      );

      const moveVisualMesh = (pos: { x: number; y: number }) => {
        const dxM = (pos.x - drag.origEntityMm.x) * 0.001;
        const dzM = (pos.y - drag.origEntityMm.y) * 0.001;
        if (drag.obj) {
          drag.obj.position.x = drag.origObjPos.x + dxM;
          drag.obj.position.z = drag.origObjPos.z + dzM;
        }
        for (const tv of drag.trackedVisuals) {
          tv.node.position.x = tv.origX + dxM;
          tv.node.position.z = tv.origZ + dzM;
        }
      };

      if (drag.kind === 'furniture') {
        const item = p.furniture.find((f) => f.id === drag.id);
        if (item && item.catalogId === 'stairs-straight' && store.snapEnabled && !e.shiftKey) {
          const snapped = snapStaircaseDuringDrag(
            { ...item, x: nextPos.x, y: nextPos.y },
            p.furniture
          );
          if (snapped) nextPos = { x: snapped.x, y: snapped.y };
        }
        moveVisualMesh(nextPos);
        if (drag.joinedOrigPositions && drag.joinedOrigPositions.length > 1) {
          const dxMm = nextPos.x - drag.origEntityMm.x;
          const dyMm = nextPos.y - drag.origEntityMm.y;
          for (const jp of drag.joinedOrigPositions) {
            store.previewMoveFurniture(jp.id, jp.x + dxMm, jp.y + dyMm);
          }
        } else {
          store.previewMoveFurniture(drag.id, nextPos.x, nextPos.y);
        }
      } else if (drag.kind === 'pillar') {
        moveVisualMesh(nextPos);
        store.previewMovePillar(drag.id, nextPos.x, nextPos.y);
      } else if (drag.kind === 'mep-item') {
        moveVisualMesh(nextPos);
        store.previewMoveMepItem(drag.id, nextPos.x, nextPos.y);
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const eng = engineRef.current;
      if (navModeRef.current === 'walk') {
        walkState.dragging = false;
        return;
      }

      const drag = activeDragRef.current;
      if (drag) {
        activeDragRef.current = null;
        controls.enabled = true;
        const store = useStudioStore.getState();

        if (!drag.hasMoved) {
          if (drag.kind === 'furniture') store.selectFurniture(drag.id);
          else if (drag.kind === 'pillar') store.selectPillar(drag.id);
          else if (drag.kind === 'mep-item') store.selectMep(drag.id);
          else if (drag.kind === 'opening') store.selectOpening(drag.id);
        } else if (
          drag.kind === 'opening' &&
          drag.origOpening &&
          drag.latestOpeningWallId &&
          drag.latestOpeningRatio !== undefined
        ) {
          store.commitOpeningMove(
            drag.id,
            drag.origOpening,
            drag.latestOpeningWallId,
            drag.latestOpeningRatio
          );
        } else if (drag.skipWorldRebuild) {
          setDragCommitTick((t) => t + 1);
        }
        return;
      }

      const pending = pendingOrbitClick;
      pendingOrbitClick = null;
      if (!pending || !editableRef.current || !eng) return;

      const travel = Math.hypot(
        e.clientX - pending.clientX,
        e.clientY - pending.clientY
      );
      if (travel >= 5) return;

      const store = useStudioStore.getState();
      const tool = activeToolRef.current;
      const p = projectRef.current;

      if (tool === 'select') {
        const h = pending.hit;
        if (!h) store.clearSelection();
        else if (h.kind === 'wall') store.selectWall(h.id);
        else if (h.kind === 'room') store.selectRoom(h.id);
        else if (h.kind === 'furniture') store.selectFurniture(h.id);
        else if (h.kind === 'opening') store.selectOpening(h.id);
        else if (h.kind === 'pillar') store.selectPillar(h.id);
        else if (h.kind === 'mep-item') store.selectMep(h.id);
        return;
      }

      const floorPt = getFloorIntersectMm(e.clientX, e.clientY, eng.activeBaseYM);
      if (!floorPt) return;

      const withinPlacementPad =
        floorPt.x >= -1500 &&
        floorPt.x <= p.config.breadthMm + 1500 &&
        floorPt.y >= -1500 &&
        floorPt.y <= p.config.lengthMm + 1500;
      if (!withinPlacementPad && tool !== 'opening') return;

      const snappedPt = store.snapEnabled
        ? {
            x: Math.round(floorPt.x / 50) * 50,
            y: Math.round(floorPt.y / 50) * 50,
          }
        : floorPt;

      if (tool === 'opening') {
        const hostWall = findClosestWallForOpening(floorPt, p.walls, 0.045);
        if (!hostWall) return;
        const entry =
          OPENING_CATALOG.find((o) => o.type === store.activeOpeningType) ??
          OPENING_CATALOG[0];
        const { offsetRatio, valid } = projectPointOntoWall(
          floorPt,
          hostWall,
          entry.widthMm
        );
        if (!valid) return;
        const isDoor = !entry.type.startsWith('window');
        store.addOpening({
          wallId: hostWall.id,
          type: entry.type,
          offsetRatio,
          widthMm: entry.widthMm,
          heightMm: isDoor
            ? p.config.defaultDoorHeightMm ?? entry.heightMm
            : entry.heightMm,
          sillHeightMm: entry.sillHeightMm,
          swingDirection: 'right',
          hingeSide: 'start',
        });
        return;
      }

      if (tool === 'pillar') {
        store.addPillar({
          x: snappedPt.x,
          y: snappedPt.y,
          widthMm: store.activePillarSizeMm,
          depthMm: store.activePillarSizeMm,
          heightMm: p.config.defaultWallHeightMm,
          shape: store.activePillarShape,
        });
        return;
      }

      if (tool === 'furniture') {
        const cat = FURNITURE_CATALOG.find(
          (f) => f.catalogId === store.activeCatalogFurnitureId
        );
        if (!cat) return;
        let placeX = snappedPt.x;
        let placeY = snappedPt.y;
        const isStair = cat.catalogId.startsWith('stairs');
        const placeH = isStair ? p.config.defaultWallHeightMm : cat.heightMm;
        if (cat.catalogId === 'stairs-straight' && store.snapEnabled) {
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
              rotationDeg: 0,
            },
            p.furniture
          );
          if (snapped) {
            placeX = snapped.x;
            placeY = snapped.y;
          }
        }
        store.addFurniture({
          catalogId: cat.catalogId,
          name: cat.name,
          category: cat.category,
          x: placeX,
          y: placeY,
          widthMm: cat.widthMm,
          depthMm: cat.depthMm,
          heightMm: placeH,
          rotationDeg: 0,
        });
        return;
      }

      if (tool === 'mep') {
        const isPlumbing =
          store.activeMepType === 'water-point' ||
          store.activeMepType === 'drain-shaft' ||
          store.activeMepType === 'geyser';
        store.addMepItem({
          type: store.activeMepType,
          system: isPlumbing ? 'plumbing' : 'electrical',
          x: snappedPt.x,
          y: snappedPt.y,
        });
      }
    };

    const onDblClick = (e: MouseEvent) => {
      if (navModeRef.current !== 'walk') return;
      const p = projectRef.current;
      const pW = p.config.breadthMm * 0.001;
      const pL = p.config.lengthMm * 0.001;
      const rect = dom.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(ndc, camera);
      floorPlane.constant = 0;
      const hitPt = new THREE.Vector3();
      if (raycaster.ray.intersectPlane(floorPlane, hitPt)) {
        walkState.glideTarget = {
          x: Math.max(-4, Math.min(pW + 4, hitPt.x)),
          z: Math.max(-4, Math.min(pL + 4, hitPt.z)),
        };
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }

      keys.add(e.key.toLowerCase());

      if (navModeRef.current === 'orbit' && editableRef.current) {
        const store = useStudioStore.getState();
        // Canvas2DViewport handles Escape/R/Delete when mounted in '2d' or 'split'
        if (store.viewMode !== '3d') return;
        if (e.key === 'Escape') {
          if (store.activeTool !== 'select') store.setTool('select');
          else store.clearSelection();
        } else if (e.key.toLowerCase() === 'r' && !e.ctrlKey && !e.metaKey) {
          if (store.selectedFurnitureId) {
            const item = projectRef.current.furniture.find(
              (f) => f.id === store.selectedFurnitureId
            );
            if (item) {
              store.updateFurniture(item.id, {
                rotationDeg: (item.rotationDeg + 90) % 360,
              });
            }
          } else if (store.selectedOpeningId) {
            const op = projectRef.current.openings.find(
              (o) => o.id === store.selectedOpeningId
            );
            if (op && !op.type.startsWith('window') && op.type !== 'archway') {
              if (e.shiftKey) {
                store.updateOpening(op.id, {
                  hingeSide: op.hingeSide === 'start' ? 'end' : 'start',
                });
              } else {
                store.updateOpening(op.id, {
                  swingDirection: op.swingDirection === 'right' ? 'left' : 'right',
                });
              }
            }
          }
        } else if (e.key === 'Delete' || e.key === 'Backspace') {
          if (store.selectedFurnitureId) store.deleteFurniture(store.selectedFurnitureId);
          else if (store.selectedOpeningId) store.deleteOpening(store.selectedOpeningId);
          else if (store.selectedPillarId) store.deletePillar(store.selectedPillarId);
          else if (store.selectedMepId) store.deleteMepItem(store.selectedMepId);
          else if (store.selectedWallId) {
            const w = projectRef.current.walls.find((wl) => wl.id === store.selectedWallId);
            if (w && w.role !== 'boundary' && !w.locked) {
              store.deleteWall(w.id);
            }
          }
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keys.delete(e.key.toLowerCase());
    };

    const onWheel = (e: WheelEvent) => {
      if (navModeRef.current !== 'walk') return;
      e.preventDefault();
      const delta = e.deltaY > 0 ? 3 : -3;
      const nextBase = Math.max(58, Math.min(100, walkFovRef.current + delta));
      walkFovRef.current = nextBase;
      setWalkFovDeg(nextBase);
      const cw = container.clientWidth || width;
      const ch = container.clientHeight || height;
      camera.fov = computeEffectiveWalkFovDeg(nextBase, cw / Math.max(1, ch));
      camera.updateProjectionMatrix();
    };

    dom.addEventListener('pointerdown', onPointerDown);
    dom.addEventListener('dblclick', onDblClick);
    dom.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    let lastTime = performance.now();
    let frameTick = 0;
    let animId = 0;

    const animate = (now: number) => {
      animId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const p = projectRef.current;
      const pW = p.config.breadthMm * 0.001;
      const pL = p.config.lengthMm * 0.001;

      if (navModeRef.current === 'walk') {
        const tf = tourFocusRef.current;
        if (tf && tf.nonce !== lastHandledTourNonceRef.current) {
          lastHandledTourNonceRef.current = tf.nonce;
          const tx = tf.centerMm.x * 0.001;
          const tz = tf.centerMm.y * 0.001;
          walkState.glideTarget = { x: tx, z: tz };
          walkState.yaw = Math.atan2(-(tx - walkState.x), -(tz - walkState.z));
        }

        const cw = container.clientWidth || width;
        const ch = container.clientHeight || height;
        const desiredFov = computeEffectiveWalkFovDeg(
          walkFovRef.current,
          cw / Math.max(1, ch)
        );
        if (Math.abs(camera.fov - desiredFov) > 0.2) {
          camera.fov = desiredFov;
          camera.updateProjectionMatrix();
        }
        const pad = walkPadRef.current;
        const speed = (keys.has('shift') ? 4.4 : 2.5) * dt;
        const turnSpeed = 1.9 * dt;

        if (keys.has('q') || pad.turnLeft) walkState.yaw += turnSpeed;
        if (keys.has('e') || pad.turnRight) walkState.yaw -= turnSpeed;

        const fwdX = -Math.sin(walkState.yaw);
        const fwdZ = -Math.cos(walkState.yaw);
        const rightX = Math.cos(walkState.yaw);
        const rightZ = -Math.sin(walkState.yaw);

        let moveX = 0;
        let moveZ = 0;

        if (keys.has('w') || keys.has('arrowup') || pad.forward) {
          moveX += fwdX * speed;
          moveZ += fwdZ * speed;
        }
        if (keys.has('s') || keys.has('arrowdown') || pad.backward) {
          moveX -= fwdX * speed;
          moveZ -= fwdZ * speed;
        }
        if (keys.has('a') || keys.has('arrowleft') || pad.left) {
          moveX -= rightX * speed;
          moveZ -= rightZ * speed;
        }
        if (keys.has('d') || keys.has('arrowright') || pad.right) {
          moveX += rightX * speed;
          moveZ += rightZ * speed;
        }

        if (Math.hypot(moveX, moveZ) > 0.0005) {
          walkState.glideTarget = null;
        } else if (walkState.glideTarget) {
          const dx = walkState.glideTarget.x - walkState.x;
          const dz = walkState.glideTarget.z - walkState.z;
          const rem = Math.hypot(dx, dz);
          if (rem < 0.12) {
            walkState.glideTarget = null;
          } else {
            const step = Math.min(rem, 3.2 * dt);
            moveX = (dx / rem) * step;
            moveZ = (dz / rem) * step;
          }
        }

        const isMoving = Math.hypot(moveX, moveZ) > 0.0005;
        if (isMoving) {
          const next = resolveWalkCollision(
            walkState.x + moveX,
            walkState.z + moveZ
          );
          walkState.x = Math.max(-4, Math.min(pW + 4, next.x));
          walkState.z = Math.max(-4, Math.min(pL + 4, next.z));
          walkState.stepPhase += dt * 9.5;
        }

        const headBob = isMoving ? Math.sin(walkState.stepPhase) * 0.025 : 0;
        camera.position.set(walkState.x, walkState.y + headBob, walkState.z);
        camera.rotation.order = 'YXZ';
        camera.rotation.y = walkState.yaw;
        camera.rotation.x = walkState.pitch;
      } else {
        const tf = tourFocusRef.current;
        if (tf && tf.nonce !== lastHandledTourNonceRef.current) {
          lastHandledTourNonceRef.current = tf.nonce;
          controls.target.set(tf.centerMm.x * 0.001, 0.7, tf.centerMm.y * 0.001);
        }
        controls.update();
      }

      frameTick += 1;
      if (frameTick % 5 === 0) {
        const lookDir = new THREE.Vector3();
        camera.getWorldDirection(lookDir);
        setMiniPose({
          xMm: camera.position.x * 1000,
          yMm: camera.position.z * 1000,
          targetXMm: controls.target.x * 1000,
          targetYMm: controls.target.z * 1000,
          yawRad: Math.atan2(lookDir.z, lookDir.x),
          hFovDeg: computeHorizontalFovDeg(camera.fov, camera.aspect),
        });
      }

      renderer.render(scene, camera);
    };
    animId = requestAnimationFrame(animate);

    const obs = new ResizeObserver(() => {
      const cw = container.clientWidth;
      const ch = container.clientHeight;
      if (cw > 10 && ch > 10) {
        const nextAspect = cw / ch;
        camera.aspect = nextAspect;
        if (navModeRef.current === 'walk') {
          camera.fov = computeEffectiveWalkFovDeg(walkFovRef.current, nextAspect);
        }
        camera.updateProjectionMatrix();
        renderer.setSize(cw, ch);
      }
    });
    obs.observe(container);

    return () => {
      cancelAnimationFrame(animId);
      obs.disconnect();
      controls.removeEventListener('change', onControlsChange);
      dom.removeEventListener('pointerdown', onPointerDown);
      dom.removeEventListener('dblclick', onDblClick);
      dom.removeEventListener('wheel', onWheel);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      disposeObjectTree(envGroup);
      disposeObjectTree(worldGroup);
      disposeObjectTree(selectionGroup);
      controls.dispose();
      renderer.dispose();
      engineRef.current = null;
    };
  }, []);

  // 2. Apply Camera Mode / Reset / Project Switch without recreating WebGL
  useEffect(() => {
    const eng = engineRef.current;
    const container = mountRef.current;
    if (!eng || !container) return;

    const { camera, controls, walkState } = eng;
    const plotW = project.config.breadthMm * 0.001;
    const plotL = project.config.lengthMm * 0.001;
    const centerX = plotW / 2;
    const centerZ = plotL / 2;
    const maxSpan = Math.max(plotW, plotL, 6);

    const isNewProject = lastProjectIdRef.current !== project.id;
    const shouldResetCam = isNewProject || lastResetTokenRef.current !== camResetToken;
    lastProjectIdRef.current = project.id;
    lastResetTokenRef.current = camResetToken;

    if (shouldResetCam) {
      savedOrbitRef.current = null;
      savedWalkRef.current = null;
      const freshWalk = computeDefaultWalkPose(project.rooms, centerX, centerZ);
      walkState.x = freshWalk.x;
      walkState.y = freshWalk.y;
      walkState.z = freshWalk.z;
      walkState.yaw = freshWalk.yaw;
      walkState.pitch = freshWalk.pitch;
      walkState.glideTarget = null;
    }

    const curAspect =
      (container.clientWidth || 800) / Math.max(1, container.clientHeight || 600);

    suppressSliderSyncRef.current = true;
    if (navMode === 'orbit') {
      if (!shouldResetCam && !isNewProject && savedWalkRef.current === null) {
        // Store walk snapshot if switching away from walk
      }
      controls.enabled = true;
      camera.fov = ORBIT_CAMERA_FOV_DEG;
      camera.updateProjectionMatrix();
      if (!shouldResetCam && savedOrbitRef.current) {
        camera.position.set(...savedOrbitRef.current.pos);
        controls.target.set(...savedOrbitRef.current.target);
      } else {
        camera.position.set(
          centerX + maxSpan * 0.85,
          maxSpan * 0.95,
          centerZ + maxSpan * 1.1
        );
        controls.target.set(centerX, 0.7, centerZ);
        savedOrbitRef.current = {
          pos: [camera.position.x, camera.position.y, camera.position.z],
          target: [controls.target.x, controls.target.y, controls.target.z],
        };
      }
      controls.update();
      setOrbitSliders(
        computeOrbitSlidersFromPose(
          [camera.position.x, camera.position.y, camera.position.z],
          [controls.target.x, controls.target.y, controls.target.z],
          plotW,
          plotL
        )
      );
    } else {
      savedOrbitRef.current = {
        pos: [camera.position.x, camera.position.y, camera.position.z],
        target: [controls.target.x, controls.target.y, controls.target.z],
      };
      controls.enabled = false;
      camera.fov = computeEffectiveWalkFovDeg(walkFovRef.current, curAspect);
      camera.updateProjectionMatrix();
      camera.position.set(walkState.x, walkState.y, walkState.z);
      camera.rotation.order = 'YXZ';
      camera.rotation.y = walkState.yaw;
      camera.rotation.x = walkState.pitch;
      setWalkSliders({
        yawDeg: Math.round(normalizeAngleDeg360((walkState.yaw * 180) / Math.PI)),
        pitchDeg: Math.round((walkState.pitch * 180) / Math.PI),
      });
    }
    suppressSliderSyncRef.current = false;
  }, [project.id, navMode, camResetToken]);

  // 3. Update Solar Lighting & Environment Ground/Grid/Front Road cleanly
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;

    const { dirLight, fillLight, envGroup } = eng;
    const { config } = project;
    const plotW = config.breadthMm * 0.001;
    const plotL = config.lengthMm * 0.001;
    const centerX = plotW / 2;
    const centerZ = plotL / 2;
    const maxSpan = Math.max(plotW, plotL, 6);

    const sunHour = config.sunHour ?? 9.5;
    const solar = computeSolarVector(config.facing, config.orientationMode, sunHour);
    const sunDist = maxSpan * 2.2;
    const sunHeight = Math.max(2.5, Math.sin(solar.altitudeRad) * sunDist);
    const horizDist = Math.cos(solar.altitudeRad) * sunDist;

    dirLight.color.set(solar.lightColorHex);
    dirLight.intensity = config.showSunlight ? 1.35 : 0.85;
    dirLight.position.set(
      centerX + solar.toSun2D.x * horizDist,
      sunHeight,
      centerZ + solar.toSun2D.y * horizDist
    );
    dirLight.target.position.set(centerX, 0, centerZ);
    const shadowBound = maxSpan * 0.9;
    dirLight.shadow.camera.left = -shadowBound;
    dirLight.shadow.camera.right = shadowBound;
    dirLight.shadow.camera.top = shadowBound;
    dirLight.shadow.camera.bottom = -shadowBound;
    dirLight.shadow.camera.updateProjectionMatrix();

    fillLight.position.set(centerX, 2.8, centerZ);
    fillLight.distance = maxSpan * 3;

    disposeObjectTree(envGroup);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(maxSpan * 6, maxSpan * 6),
      new THREE.MeshStandardMaterial({ color: 0xdbe4ee, roughness: 0.95 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(centerX, -0.03, centerZ);
    ground.receiveShadow = true;
    envGroup.add(ground);

    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(plotW, 0.04, plotL),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.85 })
    );
    slab.position.set(centerX, -0.015, centerZ);
    slab.receiveShadow = true;
    envGroup.add(slab);

    const grid = new THREE.GridHelper(
      Math.ceil(maxSpan * 3),
      Math.ceil(maxSpan * 3),
      0xcbd5e1,
      0xe2e8f0
    );
    grid.position.set(centerX, -0.025, centerZ);
    envGroup.add(grid);

    const compass = getCompassMapping(config.facing, config.orientationMode);
    const fe = compass.frontEdge;
    const roadMat = new THREE.MeshStandardMaterial({ color: 0x2563eb });
    let roadGeo: THREE.BoxGeometry;
    let roadPos: [number, number, number];
    if (fe === 'bottom') {
      roadGeo = new THREE.BoxGeometry(plotW, 0.025, 0.35);
      roadPos = [centerX, 0.0, plotL + 0.35];
    } else if (fe === 'top') {
      roadGeo = new THREE.BoxGeometry(plotW, 0.025, 0.35);
      roadPos = [centerX, 0.0, -0.35];
    } else if (fe === 'right') {
      roadGeo = new THREE.BoxGeometry(0.35, 0.025, plotL);
      roadPos = [plotW + 0.35, 0.0, centerZ];
    } else {
      roadGeo = new THREE.BoxGeometry(0.35, 0.025, plotL);
      roadPos = [-0.35, 0.0, centerZ];
    }
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.position.set(...roadPos);
    envGroup.add(roadMesh);
  }, [
    project.config.breadthMm,
    project.config.lengthMm,
    project.config.facing,
    project.config.orientationMode,
    project.config.sunHour,
    project.config.showSunlight,
  ]);

  // 4. Rebuild 3D World Geometry on floor-plan / cutaway / layer changes (skipped mid-drag)
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;
    if (activeDragRef.current?.skipWorldRebuild) return;

    const { worldGroup, editableMeshes } = eng;
    disposeObjectTree(worldGroup);
    editableMeshes.clear();

    const { config, walls, openings, rooms, furniture } = project;
    const plotW = config.breadthMm * 0.001;
    const plotL = config.lengthMm * 0.001;
    const centerX = plotW / 2;
    const centerZ = plotL / 2;

    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.35,
      roughness: 0.1,
    });
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.4,
      metalness: 0.3,
    });
    const doorMat = new THREE.MeshStandardMaterial({
      color: 0x854d27,
      roughness: 0.55,
    });
    const pillarMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.72,
    });
    const upperSlabMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.85,
    });

    const activeIdx = project.activeFloorIndex ?? 0;
    const allFloors: FloorLevel[] =
      project.floors && project.floors.length > 0
        ? project.floors
        : [
            {
              id: 'floor-0',
              name: 'Ground Floor',
              levelIndex: 0,
              floorHeightMm: config.defaultWallHeightMm,
              walls,
              openings,
              rooms,
              furniture,
              pillars: project.pillars ?? [],
              mepItems: project.mepItems ?? [],
              mepRuns: project.mepRuns ?? [],
            },
          ];

    const floorsToRender: Array<{ floor: FloorLevel; baseYM: number; isActive: boolean }> = [];
    if (showAllFloors3D && allFloors.length > 1) {
      let accY = 0;
      allFloors.forEach((fl, i) => {
        floorsToRender.push({ floor: fl, baseYM: accY, isActive: i === activeIdx });
        accY += fl.floorHeightMm * 0.001 + 0.14;
      });
    } else {
      const fl = allFloors[activeIdx] ?? allFloors[0];
      floorsToRender.push({ floor: fl, baseYM: 0, isActive: true });
    }

    const activeEntry = floorsToRender.find((f) => f.isActive) ?? floorsToRender[0];
    eng.activeBaseYM = activeEntry?.baseYM ?? 0;

    const heightScale = cutaway ? 0.45 : 1;

    for (let flIdx = 0; flIdx < floorsToRender.length; flIdx++) {
      const { floor, baseYM, isActive } = floorsToRender[flIdx];

      if (flIdx > 0) {
        const floorSlab = new THREE.Mesh(
          new THREE.BoxGeometry(plotW, 0.14, plotL),
          upperSlabMat
        );
        floorSlab.position.set(centerX, baseYM - 0.07, centerZ);
        floorSlab.receiveShadow = true;
        floorSlab.castShadow = true;
        worldGroup.add(floorSlab);
      }

      // Room Floor Slabs
      for (const room of floor.rooms) {
        if (room.polygon.length < 3) continue;
        const shape = new THREE.Shape();
        room.polygon.forEach((p, idx) => {
          const px = p.x * 0.001;
          const pz = -p.y * 0.001;
          if (idx === 0) shape.moveTo(px, pz);
          else shape.lineTo(px, pz);
        });
        shape.closePath();

        const geo = new THREE.ShapeGeometry(shape);
        const posAttr = geo.attributes.position;
        const uvAttr = geo.attributes.uv;
        for (let i = 0; i < posAttr.count; i++) {
          uvAttr.setXY(i, posAttr.getX(i) * 0.5, posAttr.getY(i) * 0.5);
        }

        const matId = resolveFloorMaterialForRoom(room.type, room.materialId);
        const floorMat = getFloorThreeMaterial(matId);
        const mesh = new THREE.Mesh(geo, floorMat);
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.y = baseYM + 0.01;
        mesh.receiveShadow = true;
        if (isActive) {
          tagEntitySubtree(mesh, 'room', room.id);
          editableMeshes.set(`room:${room.id}`, mesh);
        }
        worldGroup.add(mesh);
      }

      // Solid Walls + Openings
      for (const wall of floor.walls) {
        if (wall.role === 'divider') continue;
        const lenMm = dist(wall.start, wall.end);
        if (lenMm < 25) continue;

        const dir = normalize(sub(wall.end, wall.start));
        const n = perpCW(dir);
        const { leftOffset, rightOffset } = getWallOffsets(
          wall.thicknessMm,
          wall.alignment
        );
        const centerShiftMm = (leftOffset + rightOffset) / 2;

        const wallThickM = wall.thicknessMm * 0.001;
        const wallHeightM = wall.heightMm * 0.001 * heightScale;
        const angle = Math.atan2(dir.y, dir.x);
        const wallMat = getWallThreeMaterial(wall.role, wall.materialId);

        const wallGroup = new THREE.Group();
        if (isActive) {
          tagEntitySubtree(wallGroup, 'wall', wall.id);
          editableMeshes.set(`wall:${wall.id}`, wallGroup);
        }
        worldGroup.add(wallGroup);

        const addWallBox = (
          startMm: number,
          endMm: number,
          yBottomM: number,
          yTopM: number
        ) => {
          const spanMm = endMm - startMm;
          const hM = yTopM - yBottomM;
          if (spanMm < 10 || hM < 0.02) return;

          const midMm = (startMm + endMm) / 2;
          const wx =
            (wall.start.x + dir.x * midMm + n.x * centerShiftMm) * 0.001;
          const wz =
            (wall.start.y + dir.y * midMm + n.y * centerShiftMm) * 0.001;

          const box = new THREE.BoxGeometry(spanMm * 0.001, hM, wallThickM);
          const mesh = new THREE.Mesh(box, wallMat);
          mesh.position.set(wx, baseYM + yBottomM + hM / 2, wz);
          mesh.rotation.y = -angle;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          wallGroup.add(mesh);
        };

        const hostOpenings = floor.openings
          .filter((o) => o.wallId === wall.id)
          .sort((a, b) => a.offsetRatio - b.offsetRatio);

        if (hostOpenings.length === 0) {
          addWallBox(0, lenMm, 0, wallHeightM);
          continue;
        }

        let cursorMm = 0;
        for (const op of hostOpenings) {
          const centerMm = op.offsetRatio * lenMm;
          const halfOp = op.widthMm / 2;
          const opStart = Math.max(0, centerMm - halfOp);
          const opEnd = Math.min(lenMm, centerMm + halfOp);

          if (opStart > cursorMm) {
            addWallBox(cursorMm, opStart, 0, wallHeightM);
          }

          const sillM = Math.min(wallHeightM, op.sillHeightMm * 0.001);
          const topOpM = Math.min(
            wallHeightM,
            (op.sillHeightMm + op.heightMm) * 0.001
          );

          if (sillM > 0.02) addWallBox(opStart, opEnd, 0, sillM);
          if (topOpM < wallHeightM - 0.02) {
            addWallBox(opStart, opEnd, topOpM, wallHeightM);
          }

          const opCenterMm = (opStart + opEnd) / 2;
          const wx =
            (wall.start.x + dir.x * opCenterMm + n.x * centerShiftMm) * 0.001;
          const wz =
            (wall.start.y + dir.y * opCenterMm + n.y * centerShiftMm) * 0.001;
          const opW = (opEnd - opStart) * 0.001;
          const opH = Math.max(0.1, topOpM - sillM);

          const opGroup = new THREE.Group();
          opGroup.position.set(wx, baseYM + sillM + opH / 2, wz);
          opGroup.rotation.y = -angle;
          if (isActive) {
            tagEntitySubtree(opGroup, 'opening', op.id, { wallId: wall.id });
            editableMeshes.set(`opening:${op.id}`, opGroup);
          }
          worldGroup.add(opGroup);

          // Invisible raycast hit volume so archways, windows & thin door panels click effortlessly
          const hitPad = new THREE.Mesh(
            new THREE.BoxGeometry(Math.max(0.25, opW), Math.max(0.3, opH), Math.max(0.18, wallThickM + 0.08)),
            new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
          );
          opGroup.add(hitPad);

          if (op.type.startsWith('window')) {
            const pane = new THREE.Mesh(
              new THREE.BoxGeometry(opW, opH, 0.025),
              glassMat
            );
            opGroup.add(pane);

            const sillBar = new THREE.Mesh(
              new THREE.BoxGeometry(opW, 0.04, wallThickM + 0.03),
              frameMat
            );
            sillBar.position.set(0, -opH / 2 + 0.02, 0);
            opGroup.add(sillBar);
          } else if (op.type !== 'archway') {
            const doorLeaf = new THREE.Mesh(
              new THREE.BoxGeometry(opW * 0.92, opH, 0.045),
              doorMat
            );
            doorLeaf.rotation.y = op.swingDirection === 'left' ? -0.38 : 0.38;
            doorLeaf.castShadow = true;
            opGroup.add(doorLeaf);
          }

          cursorMm = Math.max(cursorMm, opEnd);
        }

        if (cursorMm < lenMm) {
          addWallBox(cursorMm, lenMm, 0, wallHeightM);
        }
      }

      // Structural Pillars
      for (const pillar of floor.pillars ?? []) {
        const pw = pillar.widthMm * 0.001;
        const pd = pillar.depthMm * 0.001;
        const ph = pillar.heightMm * 0.001 * heightScale;
        const geo =
          pillar.shape === 'round'
            ? new THREE.CylinderGeometry(pw / 2, pw / 2, ph, 20)
            : new THREE.BoxGeometry(pw, ph, pd);
        const mesh = new THREE.Mesh(geo, pillarMat);
        mesh.position.set(pillar.x * 0.001, baseYM + ph / 2, pillar.y * 0.001);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        if (isActive) {
          tagEntitySubtree(mesh, 'pillar', pillar.id);
          editableMeshes.set(`pillar:${pillar.id}`, mesh);
        }
        worldGroup.add(mesh);
      }

      // Furniture & Joined Staircase Assemblies
      const { assemblies: stairAssemblies, consumedIds: stairIds } =
        resolveFloorStairAssemblies(floor.furniture);
      for (const item of floor.furniture) {
        if (stairIds.has(item.id)) continue;
        const group = buildFurnitureMesh3D(item);
        group.position.set(item.x * 0.001, baseYM + 0.012, item.y * 0.001);
        group.rotation.y = -(item.rotationDeg * Math.PI) / 180;
        if (isActive) {
          tagEntitySubtree(group, 'furniture', item.id);
          editableMeshes.set(`furniture:${item.id}`, group);
        }
        worldGroup.add(group);
      }
      for (const asm of stairAssemblies) {
        const stairGroup = buildStairAssemblyMesh3D(asm);
        stairGroup.position.y = baseYM + 0.012;
        if (isActive && asm.sourceIds[0]) {
          tagEntitySubtree(stairGroup, 'furniture', asm.sourceIds[0], {
            joinedIds: asm.sourceIds,
          });
          for (const sourceId of asm.sourceIds) {
            editableMeshes.set(`furniture:${sourceId}`, stairGroup);
          }
        }
        worldGroup.add(stairGroup);
      }

      // 3D MEP Fixtures & Conduits/Pipes
      if (showMepLayer) {
        const floorH = floor.floorHeightMm * 0.001 * heightScale;
        for (const m of floor.mepItems ?? []) {
          const mx = m.x * 0.001;
          const mz = m.y * 0.001;
          const mGroup = new THREE.Group();
          let objY = baseYM + 0.02;

          if (m.type === 'ceiling-light') {
            objY = baseYM + Math.max(0.5, floorH - 0.14);
            const bulb = new THREE.Mesh(
              new THREE.SphereGeometry(0.11, 14, 10),
              new THREE.MeshStandardMaterial({
                color: 0xfef3c7,
                emissive: 0xf59e0b,
                emissiveIntensity: 0.9,
              })
            );
            mGroup.add(bulb);
          } else if (m.type === 'ac-unit') {
            objY = baseYM + Math.max(0.6, floorH - 0.45);
            const ac = new THREE.Mesh(
              new THREE.BoxGeometry(0.88, 0.28, 0.22),
              new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 })
            );
            mGroup.add(ac);
          } else if (m.type === 'drain-shaft') {
            objY = baseYM + floorH / 2;
            const pipe = new THREE.Mesh(
              new THREE.CylinderGeometry(0.08, 0.08, Math.max(0.5, floorH), 14),
              new THREE.MeshStandardMaterial({
                color: 0x0284c7,
                transparent: true,
                opacity: 0.65,
              })
            );
            mGroup.add(pipe);
          } else if (m.type === 'distribution-board') {
            objY = baseYM + Math.min(floorH - 0.2, 1.45);
            const panel = new THREE.Mesh(
              new THREE.BoxGeometry(0.34, 0.42, 0.14),
              new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35 })
            );
            mGroup.add(panel);
            const badge = new THREE.Mesh(
              new THREE.BoxGeometry(0.24, 0.12, 0.155),
              new THREE.MeshStandardMaterial({
                color: 0xf59e0b,
                emissive: 0xd97706,
                emissiveIntensity: 0.35,
              })
            );
            mGroup.add(badge);
          } else {
            const colorHex = m.system === 'plumbing' ? 0x0284c7 : 0xd97706;
            const yHeight =
              m.type === 'geyser' ? 1.85 : m.type === 'switchboard' ? 1.25 : 0.75;
            objY = baseYM + Math.min(floorH - 0.2, yHeight);
            const box = new THREE.Mesh(
              new THREE.BoxGeometry(0.22, 0.24, 0.12),
              new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.4 })
            );
            mGroup.add(box);
          }

          mGroup.position.set(mx, objY, mz);
          if (isActive) {
            tagEntitySubtree(mGroup, 'mep-item', m.id);
            editableMeshes.set(`mep-item:${m.id}`, mGroup);
          }
          worldGroup.add(mGroup);
        }

        for (const r of floor.mepRuns ?? []) {
          const dx = (r.end.x - r.start.x) * 0.001;
          const dz = (r.end.y - r.start.y) * 0.001;
          const len = Math.hypot(dx, dz);
          if (len < 0.05) continue;
          const colorHex =
            r.type === 'electrical-conduit'
              ? 0xd97706
              : r.type === 'water-supply'
                ? 0x0284c7
                : 0x0d9488;
          const runY =
            r.type === 'electrical-conduit'
              ? baseYM + Math.max(0.3, floorH - 0.12)
              : r.type === 'water-supply'
                ? baseYM + 0.11
                : baseYM + 0.05;
          const cyl = new THREE.Mesh(
            new THREE.CylinderGeometry(0.025, 0.025, len, 8),
            new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.4 })
          );
          cyl.position.set(
            ((r.start.x + r.end.x) * 0.001) / 2,
            runY,
            ((r.start.y + r.end.y) * 0.001) / 2
          );
          cyl.rotation.z = Math.PI / 2;
          cyl.rotation.y = -Math.atan2(dz, dx);
          worldGroup.add(cyl);
        }
      }
    }
  }, [project, cutaway, showAllFloors3D, showMepLayer, dragCommitTick]);

  // 5. Lightweight 3D Selection Highlight Overlay (updates cleanly without rebuilding worldGroup)
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;

    const { selectionGroup, editableMeshes, activeBaseYM } = eng;
    disposeObjectTree(selectionGroup);

    if (!editable) return;

    const addOutlineForKey = (key: string, entityId: string) => {
      const target = editableMeshes.get(key);
      if (!target) return;
      const box = new THREE.Box3().setFromObject(target);
      if (box.isEmpty()) return;
      const helper = new THREE.Box3Helper(box, new THREE.Color(0x2563eb));
      helper.userData.tracksDragEntity = entityId;
      selectionGroup.add(helper);

      // Floor selection ring so dragged items stay grounded cleanly
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      const radius = Math.max(0.28, Math.hypot(size.x, size.z) * 0.55);
      const ringGeo = new THREE.RingGeometry(radius - 0.04, radius, 36);
      ringGeo.rotateX(-Math.PI / 2);
      const ring = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({
          color: 0x2563eb,
          transparent: true,
          opacity: 0.7,
          side: THREE.DoubleSide,
        })
      );
      ring.position.set(center.x, activeBaseYM + 0.025, center.z);
      ring.userData.tracksDragEntity = entityId;
      selectionGroup.add(ring);
    };

    if (selectedFurnitureId) {
      addOutlineForKey(`furniture:${selectedFurnitureId}`, selectedFurnitureId);
    } else if (selectedPillarId) {
      addOutlineForKey(`pillar:${selectedPillarId}`, selectedPillarId);
    } else if (selectedMepId) {
      addOutlineForKey(`mep-item:${selectedMepId}`, selectedMepId);
    } else if (selectedOpeningId) {
      addOutlineForKey(`opening:${selectedOpeningId}`, selectedOpeningId);
    } else if (selectedWallId) {
      addOutlineForKey(`wall:${selectedWallId}`, selectedWallId);
    } else if (selectedRoomId) {
      const room = project.rooms.find((r) => r.id === selectedRoomId);
      if (room && room.polygon.length >= 3) {
        const pts = room.polygon.map(
          (p) => new THREE.Vector3(p.x * 0.001, activeBaseYM + 0.03, p.y * 0.001)
        );
        pts.push(pts[0].clone());
        const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
        const line = new THREE.Line(
          lineGeo,
          new THREE.LineBasicMaterial({ color: 0x2563eb })
        );
        selectionGroup.add(line);
      }
    }
  }, [
    editable,
    project,
    cutaway,
    showAllFloors3D,
    showMepLayer,
    selectedFurnitureId,
    selectedOpeningId,
    selectedPillarId,
    selectedMepId,
    selectedWallId,
    selectedRoomId,
    dragCommitTick,
  ]);

  // Apply 3D Orbit Sliders to Three.js Camera & Controls
  const applyOrbitSliderPatch = (patch: Partial<OrbitCameraSlidersState>) => {
    const eng = engineRef.current;
    if (!eng || navModeRef.current !== 'orbit') return;

    const plotW = project.config.breadthMm * 0.001;
    const plotL = project.config.lengthMm * 0.001;
    const next: OrbitCameraSlidersState = { ...orbitSliders, ...patch };
    const pose = computeOrbitPoseFromSliders(
      next,
      eng.controls.target.y,
      plotW,
      plotL
    );

    suppressSliderSyncRef.current = true;
    eng.camera.position.set(...pose.pos);
    eng.controls.target.set(...pose.target);
    eng.controls.update();
    suppressSliderSyncRef.current = false;

    savedOrbitRef.current = pose;
    setOrbitSliders(next);
  };

  // Apply 3D Walk Sliders to First-Person Walk Camera
  const applyWalkSliderPatch = (patch: Partial<WalkSliderState>) => {
    const eng = engineRef.current;
    if (!eng || navModeRef.current !== 'walk') return;

    const next = { ...walkSliders, ...patch };
    eng.walkState.yaw = (normalizeAngleDeg360(next.yawDeg) * Math.PI) / 180;
    eng.walkState.pitch = Math.max(-1.2, Math.min(1.2, (next.pitchDeg * Math.PI) / 180));
    setWalkSliders(next);
  };

  const bounds3D = getOrbit3DBounds(
    project.config.breadthMm * 0.001,
    project.config.lengthMm * 0.001
  );

  const miniViewBox = {
    x: -1200,
    y: -1200,
    w: project.config.breadthMm + 2400,
    h: project.config.lengthMm + 2400,
  };

  const resolveMiniMapWorldMm = (clientX: number, clientY: number) => {
    const svg = miniSvgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    return mapMiniMapClickToWorldMm(
      clientX - rect.left,
      clientY - rect.top,
      rect.width,
      rect.height,
      miniViewBox
    );
  };

  const updateMiniMapHover = (clientX: number, clientY: number) => {
    const pt = resolveMiniMapWorldMm(clientX, clientY);
    if (!pt) {
      setMiniHoveredRoomId(null);
      setMiniHoveredRoomName(null);
      return;
    }
    const room = project.rooms.find(
      (r) => r.polygon.length >= 3 && pointInPolygon(pt, r.polygon)
    );
    setMiniHoveredRoomId(room?.id ?? null);
    setMiniHoveredRoomName(room?.name ?? null);
  };

  const jumpToWorldPoint = (pt: Point2D) => {
    const eng = engineRef.current;
    if (!eng) return;

    const plotW = project.config.breadthMm * 0.001;
    const plotL = project.config.lengthMm * 0.001;

    if (navModeRef.current === 'orbit') {
      const nextPose = computeOrbitFocusOnPoint(
        pt,
        [eng.camera.position.x, eng.camera.position.y, eng.camera.position.z],
        [eng.controls.target.x, eng.controls.target.y, eng.controls.target.z],
        plotW,
        plotL
      );
      suppressSliderSyncRef.current = true;
      eng.camera.position.set(...nextPose.pos);
      eng.controls.target.set(...nextPose.target);
      eng.controls.update();
      suppressSliderSyncRef.current = false;

      savedOrbitRef.current = nextPose;
      setOrbitSliders(
        computeOrbitSlidersFromPose(nextPose.pos, nextPose.target, plotW, plotL)
      );
      setMiniPose((prev) =>
        prev
          ? {
              ...prev,
              xMm: nextPose.pos[0] * 1000,
              yMm: nextPose.pos[2] * 1000,
              targetXMm: nextPose.target[0] * 1000,
              targetYMm: nextPose.target[2] * 1000,
            }
          : prev
      );
    } else {
      eng.walkState.x = Math.max(-2, Math.min(plotW + 2, pt.x * 0.001));
      eng.walkState.z = Math.max(-2, Math.min(plotL + 2, pt.y * 0.001));
      eng.walkState.glideTarget = null;
      setMiniPose((prev) =>
        prev
          ? {
              ...prev,
              xMm: eng.walkState.x * 1000,
              yMm: eng.walkState.z * 1000,
            }
          : prev
      );
    }
  };

  const jumpToMiniMapPoint = (clientX: number, clientY: number) => {
    const pt = resolveMiniMapWorldMm(clientX, clientY);
    if (pt) jumpToWorldPoint(pt);
  };

  // Edge Pan Scrollbar sizing (matches 2D Viewport's scrollbar ratios)
  const hThumbPct = 28;
  const vThumbPct = 28;

  // Resolve selected item info for floating quick 3D edit toolbar
  const selectedFurniture = selectedFurnitureId
    ? project.furniture.find((f) => f.id === selectedFurnitureId) ?? null
    : null;
  const selectedOpening = selectedOpeningId
    ? project.openings.find((o) => o.id === selectedOpeningId) ?? null
    : null;
  const selectedPillar = selectedPillarId
    ? (project.pillars ?? []).find((p) => p.id === selectedPillarId) ?? null
    : null;
  const selectedMep = selectedMepId
    ? (project.mepItems ?? []).find((m) => m.id === selectedMepId) ?? null
    : null;
  const selectedRoom = selectedRoomId
    ? project.rooms.find((r) => r.id === selectedRoomId) ?? null
    : null;
  const selectedWall = selectedWallId
    ? project.walls.find((w) => w.id === selectedWallId) ?? null
    : null;

  const has3DSelectionBar =
    editable &&
    navMode === 'orbit' &&
    Boolean(
      selectedFurniture ||
        selectedOpening ||
        selectedPillar ||
        selectedMep ||
        selectedRoom ||
        selectedWall
    );

  const isPlacingIn3D =
    editable &&
    navMode === 'orbit' &&
    (activeTool === 'furniture' ||
      activeTool === 'opening' ||
      activeTool === 'pillar' ||
      activeTool === 'mep');

  return (
    <div className="relative h-full w-full overflow-hidden bg-slate-100 select-none">
      <div ref={mountRef} className="h-full w-full" />

      {/* Top-Left 3D Controls */}
      <div className="absolute left-4 top-4 z-10 flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white/95 p-1.5 text-xs shadow-sm backdrop-blur">
        <button
          type="button"
          onClick={() => setNavMode('orbit')}
          className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-semibold transition ${
            navMode === 'orbit'
              ? 'bg-slate-900 text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Orbit className="h-3.5 w-3.5" />
          <span>Orbit</span>
        </button>

        <button
          type="button"
          onClick={() => setNavMode('walk')}
          className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-semibold transition ${
            navMode === 'walk'
              ? 'bg-blue-600 text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Footprints className="h-3.5 w-3.5" />
          <span>Walk (1.65m)</span>
        </button>

        <div className="h-4 w-px bg-slate-200" />

        <button
          type="button"
          onClick={() => setCutaway((v) => !v)}
          className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-semibold transition ${
            cutaway
              ? 'bg-amber-500 text-white'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Eye className="h-3.5 w-3.5" />
          <span>{cutaway ? 'Cutaway' : 'Full Walls'}</span>
        </button>

        {project.floors && project.floors.length > 1 && (
          <button
            type="button"
            onClick={toggleAllFloors3D}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-semibold transition ${
              showAllFloors3D
                ? 'bg-indigo-600 text-white'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>{showAllFloors3D ? 'All Stories' : 'Active Floor'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={toggleMepLayer}
          title="Toggle 3D Plumbing & Electrical Overlay"
          className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-semibold transition ${
            showMepLayer
              ? 'bg-emerald-600 text-white'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <span>MEP 3D</span>
        </button>

        <button
          type="button"
          onClick={() => setSlidersOpen((v) => !v)}
          title="Toggle 3D Camera Rotation, Tilt & Zoom Sliders"
          aria-expanded={slidersOpen}
          className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-semibold transition cursor-pointer ${
            slidersOpen
              ? 'bg-blue-50 text-blue-700 ring-1 ring-blue-300'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span>Sliders</span>
        </button>

        <button
          type="button"
          onClick={() => setCamResetToken((n) => n + 1)}
          title="Reset camera"
          className="flex items-center gap-1 rounded-lg px-2 py-1.5 font-semibold text-slate-700 hover:bg-slate-100"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>

        {navMode === 'walk' && (
          <>
            <div className="h-4 w-px bg-slate-200" />
            <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              {WALK_FOV_PRESETS.map((preset) => {
                const active = Math.abs(walkFovDeg - preset.fov) <= 5;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setWalkFovDeg(preset.fov)}
                    title={`Set Walk view angle (${preset.fov}°)`}
                    className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                      active
                        ? 'bg-blue-600 text-white shadow-2xs'
                        : 'text-slate-600 hover:bg-white'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setSolidWalls((v) => !v)}
              title="Block walking through solid walls (doors stay passable)"
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-semibold transition ${
                solidWalls
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <Shield className="h-3.5 w-3.5" />
              <span>{solidWalls ? 'Solid Walls' : 'Pass Through'}</span>
            </button>
          </>
        )}

        {(viewMode === 'split' ||
          (compact && viewMode !== '3d') ||
          (!compact && viewMode === '3d')) && (
          <button
            type="button"
            onClick={() => setViewMode(compact ? '3d' : 'split')}
            title={
              compact
                ? 'Expand 3D Walkthrough to full screen'
                : 'Return to 2D + 3D Split View'
            }
            className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100"
          >
            {compact ? (
              <>
                <Maximize2 className="h-3.5 w-3.5 text-blue-600" />
                <span>Full 3D</span>
              </>
            ) : (
              <>
                <Minimize2 className="h-3.5 w-3.5 text-slate-600" />
                <span>Split</span>
              </>
            )}
          </button>
        )}
      </div>

      {/* Collapsible 3D Camera Sliders Panel (Top-Right, clear of Mini-Map & Bottom Docks) */}
      {slidersOpen && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
          className="absolute right-5 top-14 z-20 w-56 rounded-2xl border border-slate-200 bg-white/95 p-3 text-xs shadow-lg backdrop-blur"
        >
          <div className="mb-2 flex items-center justify-between">
            <span className="font-bold text-slate-900">
              {navMode === 'orbit' ? '3D Orbit Sliders' : '3D Walk Look Sliders'}
            </span>
            <button
              type="button"
              onClick={() => setSlidersOpen(false)}
              className="rounded p-0.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
              aria-label="Close 3D sliders"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {navMode === 'orbit' ? (
            <div className="space-y-2.5">
              {/* Rotate (Azimuth 0-360) */}
              <div>
                <div className="mb-1 flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-slate-700">Rotate</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        applyOrbitSliderPatch({
                          azimuthDeg: normalizeAngleDeg360(orbitSliders.azimuthDeg - 45),
                        })
                      }
                      className="rounded border border-slate-200 px-1 py-px text-[10px] font-bold text-slate-600 hover:bg-slate-100"
                      title="Rotate -45°"
                    >
                      −45°
                    </button>
                    <span className="font-mono-tabular w-9 text-right font-bold text-slate-900">
                      {orbitSliders.azimuthDeg}°
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        applyOrbitSliderPatch({
                          azimuthDeg: normalizeAngleDeg360(orbitSliders.azimuthDeg + 45),
                        })
                      }
                      className="rounded border border-slate-200 px-1 py-px text-[10px] font-bold text-slate-600 hover:bg-slate-100"
                      title="Rotate +45°"
                    >
                      +45°
                    </button>
                  </div>
                </div>
                <input
                  type="range"
                  min={0}
                  max={360}
                  step={1}
                  aria-label="3D Orbit Rotate Angle"
                  value={orbitSliders.azimuthDeg}
                  onChange={(e) =>
                    applyOrbitSliderPatch({ azimuthDeg: Number(e.target.value) })
                  }
                  className="h-1.5 w-full cursor-pointer accent-blue-600"
                />
              </div>

              {/* Tilt (Polar Angle) */}
              <div>
                <div className="mb-1 flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-slate-700">Tilt</span>
                  <div className="flex items-center gap-1">
                    {(
                      [
                        ['Top', 18],
                        ['Iso', 54],
                        ['Low', 78],
                      ] as const
                    ).map(([lbl, deg]) => (
                      <button
                        key={lbl}
                        type="button"
                        onClick={() => applyOrbitSliderPatch({ polarDeg: deg })}
                        className={`rounded px-1.5 py-px text-[10px] font-bold ${
                          Math.abs(orbitSliders.polarDeg - deg) <= 6
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="range"
                  min={MIN_ORBIT_POLAR_DEG}
                  max={MAX_ORBIT_POLAR_DEG}
                  step={1}
                  aria-label="3D Orbit Tilt Angle"
                  value={orbitSliders.polarDeg}
                  onChange={(e) =>
                    applyOrbitSliderPatch({ polarDeg: Number(e.target.value) })
                  }
                  className="h-1.5 w-full cursor-pointer accent-blue-600"
                />
              </div>

              {/* Zoom (Inverted radius so right = closer) */}
              <div>
                <div className="mb-1 flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-slate-700">Zoom</span>
                  <span className="font-mono-tabular font-bold text-slate-900">
                    {orbitSliders.radiusM.toFixed(1)}m
                  </span>
                </div>
                <input
                  type="range"
                  min={bounds3D.minRadius}
                  max={bounds3D.maxRadius}
                  step={0.2}
                  aria-label="3D Orbit Zoom Distance"
                  value={
                    bounds3D.minRadius + bounds3D.maxRadius - orbitSliders.radiusM
                  }
                  onChange={(e) =>
                    applyOrbitSliderPatch({
                      radiusM:
                        bounds3D.minRadius +
                        bounds3D.maxRadius -
                        Number(e.target.value),
                    })
                  }
                  className="h-1.5 w-full cursor-pointer accent-blue-600"
                />
              </div>

              <div className="flex items-center justify-between border-t border-slate-100 pt-2 text-[10px] text-slate-500">
                <span>Edge bars pan L↔R &amp; T↔B</span>
                <button
                  type="button"
                  onClick={() =>
                    applyOrbitSliderPatch({ panXRatio: 0.5, panZRatio: 0.5 })
                  }
                  className="font-bold text-blue-600 hover:underline cursor-pointer"
                >
                  Center
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div>
                <div className="mb-1 flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-slate-700">Look L↔R</span>
                  <span className="font-mono-tabular font-bold text-slate-900">
                    {walkSliders.yawDeg}°
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={360}
                  step={1}
                  aria-label="3D Walk Yaw Angle"
                  value={walkSliders.yawDeg}
                  onChange={(e) =>
                    applyWalkSliderPatch({ yawDeg: Number(e.target.value) })
                  }
                  className="h-1.5 w-full cursor-pointer accent-blue-600"
                />
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-slate-700">Look Up/Down</span>
                  <span className="font-mono-tabular font-bold text-slate-900">
                    {walkSliders.pitchDeg}°
                  </span>
                </div>
                <input
                  type="range"
                  min={-45}
                  max={45}
                  step={1}
                  aria-label="3D Walk Pitch Angle"
                  value={walkSliders.pitchDeg}
                  onChange={(e) =>
                    applyWalkSliderPatch({ pitchDeg: Number(e.target.value) })
                  }
                  className="h-1.5 w-full cursor-pointer accent-blue-600"
                />
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-slate-700">View FOV</span>
                  <span className="font-mono-tabular font-bold text-slate-900">
                    {walkFovDeg}°
                  </span>
                </div>
                <input
                  type="range"
                  min={58}
                  max={100}
                  step={1}
                  aria-label="3D Walk Field of View"
                  value={walkFovDeg}
                  onChange={(e) => setWalkFovDeg(Number(e.target.value))}
                  className="h-1.5 w-full cursor-pointer accent-blue-600"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Placement Mode Helper Pill in 3D */}
      {isPlacingIn3D && !has3DSelectionBar && (
        <div className="pointer-events-none absolute top-16 left-1/2 z-10 -translate-x-1/2 rounded-full border border-blue-200 bg-blue-50/95 px-3.5 py-1 text-[11px] font-semibold text-blue-900 shadow-sm backdrop-blur">
          {activeTool === 'opening'
            ? 'Click any 3D wall to place door / window · Esc for Select'
            : activeTool === 'furniture'
              ? 'Click floor in 3D to place furniture · Esc for Select'
              : activeTool === 'pillar'
                ? 'Click floor in 3D to place structural pillar · Esc for Select'
                : 'Click floor or room in 3D to place MEP point · Esc for Select'}
        </div>
      )}

      {/* Direct 3D Selection Quick Edit Bar */}
      {has3DSelectionBar && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className={`absolute top-16 left-4 z-20 flex flex-wrap items-center gap-1.5 rounded-full border border-slate-200 bg-white/95 px-3 py-1.5 text-xs shadow-lg backdrop-blur ${
            slidersOpen ? 'max-w-[calc(100%-260px)]' : 'max-w-[calc(100%-32px)]'
          }`}
        >
          {selectedFurniture && (
            <>
              <span className="font-bold text-slate-900">
                {selectedFurniture.name}
              </span>
              <span className="text-slate-300">|</span>
              <button
                type="button"
                onClick={() =>
                  updateFurniture(selectedFurniture.id, {
                    rotationDeg: (selectedFurniture.rotationDeg + 270) % 360,
                  })
                }
                title="Rotate −90°"
                className="flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3 text-blue-600" />
                <span>−90°</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  updateFurniture(selectedFurniture.id, {
                    rotationDeg: (selectedFurniture.rotationDeg + 90) % 360,
                  })
                }
                title="Rotate +90° (R)"
                className="flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <RotateCw className="h-3 w-3 text-blue-600" />
                <span>+90°</span>
              </button>
              <button
                type="button"
                onClick={() => duplicateFurniture(selectedFurniture.id)}
                title="Duplicate"
                className="flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <Copy className="h-3 w-3" />
                <span>Copy</span>
              </button>
              <button
                type="button"
                onClick={() => deleteFurniture(selectedFurniture.id)}
                title="Delete (Del)"
                className="flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
              >
                <Trash2 className="h-3 w-3" />
                <span>Delete</span>
              </button>
            </>
          )}

          {selectedOpening && (
            <>
              <span className="font-bold capitalize text-slate-900">
                {selectedOpening.type.replace('-', ' ')}
              </span>
              <span className="text-slate-300">|</span>
              {!selectedOpening.type.startsWith('window') &&
                selectedOpening.type !== 'archway' && (
                  <button
                    type="button"
                    onClick={() =>
                      updateOpening(selectedOpening.id, {
                        swingDirection:
                          selectedOpening.swingDirection === 'left'
                            ? 'right'
                            : 'left',
                      })
                    }
                    className="flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    <FlipHorizontal2 className="h-3 w-3 text-blue-600" />
                    <span>Flip Swing</span>
                  </button>
                )}
              <span className="hidden text-[11px] text-slate-500 sm:inline">
                Drag along wall
              </span>
              <button
                type="button"
                onClick={() => deleteOpening(selectedOpening.id)}
                className="flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
              >
                <Trash2 className="h-3 w-3" />
                <span>Delete</span>
              </button>
            </>
          )}

          {selectedPillar && (
            <>
              <span className="font-bold text-slate-900">Structural Pillar</span>
              <span className="text-slate-300">|</span>
              <span className="text-[11px] text-slate-500">Drag in 3D</span>
              <button
                type="button"
                onClick={() => deletePillar(selectedPillar.id)}
                className="flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
              >
                <Trash2 className="h-3 w-3" />
                <span>Delete</span>
              </button>
            </>
          )}

          {selectedMep && (
            <>
              <span className="font-bold capitalize text-slate-900">
                {selectedMep.type.replace('-', ' ')}
              </span>
              <span className="text-slate-300">|</span>
              <span className="text-[11px] text-slate-500">Drag in 3D</span>
              <button
                type="button"
                onClick={() => deleteMepItem(selectedMep.id)}
                className="flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
              >
                <Trash2 className="h-3 w-3" />
                <span>Delete</span>
              </button>
            </>
          )}

          {selectedRoom && (
            <>
              <span className="font-bold text-slate-900">{selectedRoom.name}</span>
              <span className="text-slate-300">|</span>
              <button
                type="button"
                onClick={() => autoFurnishRoom(selectedRoom.id)}
                className="flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 font-semibold text-blue-700 hover:bg-blue-100 cursor-pointer"
              >
                <Sparkles className="h-3 w-3" />
                <span>Auto-Furnish</span>
              </button>
              <span className="hidden text-[11px] text-slate-500 sm:inline">
                Edit floor material in Inspector →
              </span>
            </>
          )}

          {selectedWall && (
            <>
              <span className="font-bold capitalize text-slate-900">
                {selectedWall.role} Wall
              </span>
              <span className="text-slate-300">|</span>
              <span className="hidden text-[11px] text-slate-500 sm:inline">
                Edit height &amp; material in Inspector →
              </span>
              {selectedWall.role !== 'boundary' && !selectedWall.locked && (
                <button
                  type="button"
                  onClick={() => deleteWall(selectedWall.id)}
                  className="flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>Delete</span>
                </button>
              )}
            </>
          )}

          <button
            type="button"
            onClick={() => clearSelection()}
            title="Clear selection (Esc)"
            className="rounded-full p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Horizontal Slideable Pan Scrollbar (Left ↔ Right, Orbit mode) */}
      {navMode === 'orbit' && (
        <div
          role="scrollbar"
          aria-label="Pan 3D Left and Right"
          aria-orientation="horizontal"
          onPointerDown={(e) => {
            e.stopPropagation();
            if (e.target !== e.currentTarget) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.max(
              0,
              Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width))
            );
            applyOrbitSliderPatch({ panXRatio: ratio });
          }}
          className="absolute right-5 bottom-0.5 left-2 z-20 h-3 cursor-pointer rounded-full bg-slate-200/80 backdrop-blur-xs transition hover:bg-slate-300/85"
        >
          <div
            style={{
              width: `${hThumbPct}%`,
              left: `${orbitSliders.panXRatio * (100 - hThumbPct)}%`,
            }}
            onPointerDown={(e) => {
              e.stopPropagation();
              const trackEl = e.currentTarget.parentElement;
              if (!trackEl) return;
              const trackW = trackEl.getBoundingClientRect().width;
              e.currentTarget.setPointerCapture(e.pointerId);
              edgeScrollDragRef.current = {
                axis: 'x',
                startClient: e.clientX,
                startRatio: orbitSliders.panXRatio,
                trackPx: trackW,
                thumbPx: (trackW * hThumbPct) / 100,
              };
            }}
            onPointerMove={(e) => {
              const d = edgeScrollDragRef.current;
              if (!d || d.axis !== 'x') return;
              const denom = Math.max(1, d.trackPx - d.thumbPx);
              const nextRatio = Math.max(
                0,
                Math.min(1, d.startRatio + (e.clientX - d.startClient) / denom)
              );
              applyOrbitSliderPatch({ panXRatio: nextRatio });
            }}
            onPointerUp={(e) => {
              if (edgeScrollDragRef.current?.axis === 'x') {
                edgeScrollDragRef.current = null;
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
              }
            }}
            title="Drag to pan 3D view Left / Right"
            className="absolute top-0 bottom-0 cursor-grab rounded-full bg-slate-500/80 transition-colors hover:bg-blue-600 active:cursor-grabbing active:bg-blue-700"
          />
        </div>
      )}

      {/* Vertical Slideable Pan Scrollbar (Top ↔ Bottom, Orbit mode) */}
      {navMode === 'orbit' && (
        <div
          role="scrollbar"
          aria-label="Pan 3D Top and Bottom"
          aria-orientation="vertical"
          onPointerDown={(e) => {
            e.stopPropagation();
            if (e.target !== e.currentTarget) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.max(
              0,
              Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height))
            );
            applyOrbitSliderPatch({ panZRatio: ratio });
          }}
          className="absolute top-2 right-0.5 bottom-5 z-20 w-3 cursor-pointer rounded-full bg-slate-200/80 backdrop-blur-xs transition hover:bg-slate-300/85"
        >
          <div
            style={{
              height: `${vThumbPct}%`,
              top: `${orbitSliders.panZRatio * (100 - vThumbPct)}%`,
            }}
            onPointerDown={(e) => {
              e.stopPropagation();
              const trackEl = e.currentTarget.parentElement;
              if (!trackEl) return;
              const trackH = trackEl.getBoundingClientRect().height;
              e.currentTarget.setPointerCapture(e.pointerId);
              edgeScrollDragRef.current = {
                axis: 'z',
                startClient: e.clientY,
                startRatio: orbitSliders.panZRatio,
                trackPx: trackH,
                thumbPx: (trackH * vThumbPct) / 100,
              };
            }}
            onPointerMove={(e) => {
              const d = edgeScrollDragRef.current;
              if (!d || d.axis !== 'z') return;
              const denom = Math.max(1, d.trackPx - d.thumbPx);
              const nextRatio = Math.max(
                0,
                Math.min(1, d.startRatio + (e.clientY - d.startClient) / denom)
              );
              applyOrbitSliderPatch({ panZRatio: nextRatio });
            }}
            onPointerUp={(e) => {
              if (edgeScrollDragRef.current?.axis === 'z') {
                edgeScrollDragRef.current = null;
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
              }
            }}
            title="Drag to pan 3D view Top / Bottom"
            className="absolute right-0 left-0 cursor-grab rounded-full bg-slate-500/80 transition-colors hover:bg-blue-600 active:cursor-grabbing active:bg-blue-700"
          />
        </div>
      )}

      {/* On-Screen Walk Controls HUD */}
      {navMode === 'walk' && (
        <div
          className={`absolute z-10 flex items-center gap-2 rounded-2xl border border-slate-200 bg-white/95 p-2 text-xs shadow-lg backdrop-blur ${
            compact
              ? 'right-5 bottom-24'
              : 'bottom-5 left-1/2 -translate-x-1/2'
          }`}
        >
          <div className="grid grid-cols-3 gap-1">
            <button
              type="button"
              title="Turn Left (Q)"
              onPointerDown={() => {
                walkPadRef.current.turnLeft = true;
              }}
              onPointerUp={() => {
                walkPadRef.current.turnLeft = false;
              }}
              onPointerLeave={() => {
                walkPadRef.current.turnLeft = false;
              }}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 active:bg-blue-600 active:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Walk Forward (W / ↑)"
              aria-label="Walk Forward"
              onPointerDown={() => {
                walkPadRef.current.forward = true;
              }}
              onPointerUp={() => {
                walkPadRef.current.forward = false;
              }}
              onPointerLeave={() => {
                walkPadRef.current.forward = false;
              }}
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white shadow-xs hover:bg-blue-700 active:scale-95"
            >
              <ArrowUp className="h-4 w-4" />
            </button>
            <button
              type="button"
              title="Turn Right (E)"
              onPointerDown={() => {
                walkPadRef.current.turnRight = true;
              }}
              onPointerUp={() => {
                walkPadRef.current.turnRight = false;
              }}
              onPointerLeave={() => {
                walkPadRef.current.turnRight = false;
              }}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 active:bg-blue-600 active:text-white"
            >
              <RotateCw className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              title="Step Left (A / ←)"
              onPointerDown={() => {
                walkPadRef.current.left = true;
              }}
              onPointerUp={() => {
                walkPadRef.current.left = false;
              }}
              onPointerLeave={() => {
                walkPadRef.current.left = false;
              }}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 active:bg-blue-600 active:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Walk Backward (S / ↓)"
              aria-label="Walk Backward"
              onPointerDown={() => {
                walkPadRef.current.backward = true;
              }}
              onPointerUp={() => {
                walkPadRef.current.backward = false;
              }}
              onPointerLeave={() => {
                walkPadRef.current.backward = false;
              }}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 active:bg-blue-600 active:text-white"
            >
              <ArrowDown className="h-4 w-4" />
            </button>
            <button
              type="button"
              title="Step Right (D / →)"
              onPointerDown={() => {
                walkPadRef.current.right = true;
              }}
              onPointerUp={() => {
                walkPadRef.current.right = false;
              }}
              onPointerLeave={() => {
                walkPadRef.current.right = false;
              }}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 active:bg-blue-600 active:text-white"
            >
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          {!compact && (
            <div className="hidden pr-1 text-[11px] leading-tight text-slate-500 sm:block">
              <div className="font-semibold text-slate-800">Walk Pad</div>
              <div>Hold ↑ to walk</div>
              <div>Dbl-click floor to go</div>
            </div>
          )}
        </div>
      )}

      {/* Interactive 2D Mini-Map Radar (Bottom-Right — Click/Drag to jump camera to any room) */}
      {!compact && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
          className="absolute right-5 bottom-5 z-20 flex h-36 w-36 flex-col overflow-hidden rounded-xl border border-slate-300 bg-white/95 shadow-md backdrop-blur"
          title="Click or drag anywhere on the map to jump 3D camera directly over that room"
        >
          <div className="flex items-center justify-between border-b border-slate-200/80 bg-slate-50/90 px-2 py-0.5 text-[9.5px] font-bold text-slate-700">
            <span className="truncate">
              {miniHoveredRoomName
                ? `Jump: ${miniHoveredRoomName}`
                : navMode === 'walk'
                  ? 'Click map to walk'
                  : 'Click map to jump'}
            </span>
          </div>
          <div className="min-h-0 flex-1 p-1">
            <svg
              ref={miniSvgRef}
              viewBox={`${miniViewBox.x} ${miniViewBox.y} ${miniViewBox.w} ${miniViewBox.h}`}
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
                miniDragRef.current = true;
                updateMiniMapHover(e.clientX, e.clientY);
                jumpToMiniMapPoint(e.clientX, e.clientY);
              }}
              onPointerMove={(e) => {
                updateMiniMapHover(e.clientX, e.clientY);
                if (miniDragRef.current) {
                  jumpToMiniMapPoint(e.clientX, e.clientY);
                }
              }}
              onPointerUp={(e) => {
                miniDragRef.current = false;
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
              }}
              onPointerLeave={() => {
                miniDragRef.current = false;
                setMiniHoveredRoomId(null);
                setMiniHoveredRoomName(null);
              }}
              className="h-full w-full cursor-crosshair"
            >
            {project.rooms.map((rm) => {
              if (rm.polygon.length < 3) return null;
              const isHover = rm.id === miniHoveredRoomId;
              return (
                <polygon
                  key={rm.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`Jump to ${rm.name}`}
                  points={rm.polygon.map((p) => `${p.x},${p.y}`).join(' ')}
                  fill={isHover ? 'rgba(37, 99, 235, 0.25)' : 'rgba(241, 245, 249, 0.6)'}
                  stroke={isHover ? '#2563EB' : 'none'}
                  strokeWidth={isHover ? 160 : 0}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (e.clientX === 0 && e.clientY === 0) {
                      jumpToWorldPoint(rm.center);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      jumpToWorldPoint(rm.center);
                    }
                  }}
                  className="cursor-pointer outline-none"
                />
              );
            })}
            {project.walls.map((w) => {
              const poly = wallToPolygon(w);
              return (
                <polygon
                  key={w.id}
                  points={poly.map((p) => `${p.x},${p.y}`).join(' ')}
                  fill={w.role === 'boundary' ? '#1E293B' : '#64748B'}
                />
              );
            })}
            {miniPose &&
              (navMode === 'walk' ? (
                (() => {
                  const halfRad = Math.min(
                    1.25,
                    Math.max(0.35, ((miniPose.hFovDeg || 80) * Math.PI) / 360)
                  );
                  const coneLen = 2800;
                  const coneHalfW = Math.round(Math.tan(halfRad) * coneLen);
                  return (
                    <g
                      transform={`translate(${miniPose.xMm}, ${miniPose.yMm}) rotate(${(miniPose.yawRad * 180) / Math.PI})`}
                    >
                      <path
                        d={`M0,0 L${coneLen},${-coneHalfW} L${coneLen},${coneHalfW} Z`}
                        fill="rgba(37, 99, 235, 0.25)"
                      />
                      <circle
                        cx="0"
                        cy="0"
                        r="350"
                        fill="#2563EB"
                        stroke="#FFFFFF"
                        strokeWidth="140"
                      />
                    </g>
                  );
                })()
              ) : (
                <g transform={`translate(${miniPose.targetXMm}, ${miniPose.targetYMm})`}>
                  <circle
                    cx="0"
                    cy="0"
                    r="520"
                    fill="rgba(37, 99, 235, 0.16)"
                    stroke="#2563EB"
                    strokeWidth="150"
                  />
                  <line
                    x1="-750"
                    y1="0"
                    x2="750"
                    y2="0"
                    stroke="#2563EB"
                    strokeWidth="120"
                  />
                  <line
                    x1="0"
                    y1="-750"
                    x2="0"
                    y2="750"
                    stroke="#2563EB"
                    strokeWidth="120"
                  />
                  <circle cx="0" cy="0" r="220" fill="#2563EB" />
                </g>
              ))}
            </svg>
          </div>
        </div>
      )}

      {/* Time-of-Day Sunlight Slider */}
      <SunTimeControl className="left-4 bottom-5" />

      {/* Top-Right Controls Hint (hidden in narrow compact Split pane) */}
      {!compact && (
        <div className="pointer-events-none absolute top-4 right-5 z-10 hidden rounded-full border border-slate-200 bg-white/90 px-3 py-1 text-[11px] font-medium text-slate-600 shadow-xs xl:block">
          {navMode === 'walk'
            ? 'Hold ↑ or WASD to move · Drag to look · Scroll to widen view'
            : editable
              ? 'Click or drag items to edit · Drag scene to orbit'
              : 'Drag to orbit · Scroll to zoom'}
        </div>
      )}
    </div>
  );
};
