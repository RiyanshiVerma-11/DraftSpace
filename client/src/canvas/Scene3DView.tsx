import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Eye,
  Footprints,
  Layers,
  Maximize2,
  Minimize2,
  Orbit,
  RotateCcw,
  RotateCw,
  Shield,
} from 'lucide-react';
import {
  DEFAULT_WALK_FOV_DEG,
  ORBIT_CAMERA_FOV_DEG,
  computeDefaultWalkPose,
  computeEffectiveWalkFovDeg,
  computeHorizontalFovDeg,
} from '../core/cameraMath.ts';
import {
  closestPointOnSegment,
  dist,
  getCompassMapping,
  getWallOffsets,
  normalize,
  perpCW,
  sub,
  wallToPolygon,
} from '../core/geometry.ts';
import { computeSolarVector } from '../core/sunlight.ts';
import { resolveFloorStairAssemblies } from '../core/stairs.ts';
import { SunTimeControl } from '../components/studio/SunTimeControl.tsx';
import { useStudioStore } from '../store/studioStore.ts';
import {
  buildFurnitureMesh3D,
  buildStairAssemblyMesh3D,
} from './furniture3d.ts';
import {
  getFloorThreeMaterial,
  getWallThreeMaterial,
  resolveFloorMaterialForRoom,
} from './materials3d.ts';
import type { FloorLevel, FloorPlanProject } from '../types/floorplan.ts';

interface MiniMapPose {
  xMm: number;
  yMm: number;
  yawRad: number;
  hFovDeg: number;
}

const WALK_FOV_PRESETS = [
  { label: 'Normal', fov: 68 },
  { label: 'Wide', fov: DEFAULT_WALK_FOV_DEG },
  { label: 'Ultra', fov: 96 },
] as const;

export const Scene3DView: React.FC<{
  project: FloorPlanProject;
  compact?: boolean;
}> = ({ project, compact = false }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [cutaway, setCutaway] = useState(false);
  const [navMode, setNavMode] = useState<'orbit' | 'walk'>('orbit');
  const [walkFovDeg, setWalkFovDeg] = useState<number>(DEFAULT_WALK_FOV_DEG);
  const [solidWalls, setSolidWalls] = useState(true);
  const [camResetToken, setCamResetToken] = useState(0);
  const [miniPose, setMiniPose] = useState<MiniMapPose | null>(null);
  const {
    viewMode,
    setViewMode,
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

  // On-screen Walk D-Pad hold state
  const walkPadRef = useRef({
    forward: false,
    backward: false,
    left: false,
    right: false,
    turnLeft: false,
    turnRight: false,
  });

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
  const lastResetTokenRef = useRef(camResetToken);
  const tourFocusRef = useRef(tourFocusTarget);
  tourFocusRef.current = tourFocusTarget;
  const lastHandledTourNonceRef = useRef<number>(0);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 600;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#E8EEF5');
    scene.fog = new THREE.Fog('#E8EEF5', 28, 95);

    const aspect = width / Math.max(1, height);
    const initialFov =
      navModeRef.current === 'walk'
        ? computeEffectiveWalkFovDeg(walkFovRef.current, aspect)
        : ORBIT_CAMERA_FOV_DEG;
    const camera = new THREE.PerspectiveCamera(initialFov, aspect, 0.04, 200);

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
    controls.maxPolarAngle = Math.PI / 2 - 0.03;

    const { config, walls, openings, rooms, furniture } = project;
    const plotW = config.breadthMm * 0.001;
    const plotL = config.lengthMm * 0.001;
    const centerX = plotW / 2;
    const centerZ = plotL / 2;
    const maxSpan = Math.max(plotW, plotL, 6);

    // Walk camera state (eye level 1.65 m, facing open central space)
    const defaultWalk = computeDefaultWalkPose(rooms, centerX, centerZ);
    const shouldResetCam = lastResetTokenRef.current !== camResetToken;
    lastResetTokenRef.current = camResetToken;

    const walkState = {
      x: !shouldResetCam && savedWalkRef.current ? savedWalkRef.current.x : defaultWalk.x,
      y: defaultWalk.y,
      z: !shouldResetCam && savedWalkRef.current ? savedWalkRef.current.z : defaultWalk.z,
      yaw: !shouldResetCam && savedWalkRef.current ? savedWalkRef.current.yaw : defaultWalk.yaw,
      pitch: !shouldResetCam && savedWalkRef.current ? savedWalkRef.current.pitch : defaultWalk.pitch,
      stepPhase: 0,
      glideTarget: null as { x: number; z: number } | null,
      dragging: false,
      lastClientX: 0,
      lastClientY: 0,
    };

    const raycaster = new THREE.Raycaster();
    const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

    // Doorway-aware 2D collision push-out for realistic walking
    const resolveWalkCollision = (nx: number, nz: number): { x: number; z: number } => {
      if (!solidWallsRef.current) return { x: nx, z: nz };
      const activeFloor = allFloors[activeIdx] ?? allFloors[0];
      let px = nx * 1000;
      const py = nz * 1000;
      let pz = py;

      for (let iter = 0; iter < 2; iter++) {
        for (const w of activeFloor.walls) {
          if (w.role === 'divider') continue;
          const wallLen = dist(w.start, w.end);
          if (wallLen < 30) continue;
          const cp = closestPointOnSegment({ x: px, y: pz }, w.start, w.end);
          const minClear = w.thicknessMm / 2 + 210;
          if (cp.distance >= minClear) continue;

          // Check if walker is aligned with an open doorway / archway on this wall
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

    const keys = new Set<string>();

    const applyCameraMode = () => {
      const curAspect =
        (container.clientWidth || width) / Math.max(1, container.clientHeight || height);
      if (navModeRef.current === 'orbit') {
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
        }
        controls.update();
      } else {
        controls.enabled = false;
        camera.fov = computeEffectiveWalkFovDeg(walkFovRef.current, curAspect);
        camera.updateProjectionMatrix();
        camera.position.set(walkState.x, walkState.y, walkState.z);
        camera.rotation.order = 'YXZ';
        camera.rotation.y = walkState.yaw;
        camera.rotation.x = walkState.pitch;
      }
    };
    applyCameraMode();

    // Lighting with real Solar Time-of-Day arc
    const hemi = new THREE.HemisphereLight(0xffffff, 0xcbd5e1, 0.72);
    scene.add(hemi);

    const sunHour = config.sunHour ?? 9.5;
    const solar = computeSolarVector(
      config.facing,
      config.orientationMode,
      sunHour
    );

    const sunDist = maxSpan * 2.2;
    const sunHeight = Math.max(2.5, Math.sin(solar.altitudeRad) * sunDist);
    const horizDist = Math.cos(solar.altitudeRad) * sunDist;

    const dirLight = new THREE.DirectionalLight(
      new THREE.Color(solar.lightColorHex),
      config.showSunlight ? 1.35 : 0.85
    );
    dirLight.position.set(
      centerX + solar.toSun2D.x * horizDist,
      sunHeight,
      centerZ + solar.toSun2D.y * horizDist
    );
    dirLight.target.position.set(centerX, 0, centerZ);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(2048, 2048);
    const shadowBound = maxSpan * 0.9;
    dirLight.shadow.camera.left = -shadowBound;
    dirLight.shadow.camera.right = shadowBound;
    dirLight.shadow.camera.top = shadowBound;
    dirLight.shadow.camera.bottom = -shadowBound;
    dirLight.shadow.bias = -0.0005;
    scene.add(dirLight);
    scene.add(dirLight.target);

    // Subtle interior ambient point light so interior walls read crisply
    const fillLight = new THREE.PointLight(0xffffff, 0.45, maxSpan * 3);
    fillLight.position.set(centerX, 2.8, centerZ);
    scene.add(fillLight);

    // Base ground & plot pad
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(maxSpan * 6, maxSpan * 6),
      new THREE.MeshStandardMaterial({ color: 0xdbe4ee, roughness: 0.95 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(centerX, -0.03, centerZ);
    ground.receiveShadow = true;
    scene.add(ground);

    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(plotW, 0.04, plotL),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.85 })
    );
    slab.position.set(centerX, -0.015, centerZ);
    slab.receiveShadow = true;
    scene.add(slab);

    const grid = new THREE.GridHelper(
      Math.ceil(maxSpan * 3),
      Math.ceil(maxSpan * 3),
      0xcbd5e1,
      0xe2e8f0
    );
    grid.position.set(centerX, -0.025, centerZ);
    scene.add(grid);

    // Front entrance bar along facing edge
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
    scene.add(roadMesh);

    // Render active floor or stacked multi-story floors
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
            },
          ];

    const floorsToRender: Array<{ floor: FloorLevel; baseYM: number }> = [];
    if (showAllFloors3D && allFloors.length > 1) {
      let accY = 0;
      for (const fl of allFloors) {
        floorsToRender.push({ floor: fl, baseYM: accY });
        accY += fl.floorHeightMm * 0.001 + 0.14;
      }
    } else {
      floorsToRender.push({
        floor: allFloors[activeIdx] ?? allFloors[0],
        baseYM: 0,
      });
    }

    const heightScale = cutaway ? 0.45 : 1;

    for (let flIdx = 0; flIdx < floorsToRender.length; flIdx++) {
      const { floor, baseYM } = floorsToRender[flIdx];

      // Inter-story slab plate for upper stories
      if (flIdx > 0) {
        const floorSlab = new THREE.Mesh(
          new THREE.BoxGeometry(plotW, 0.14, plotL),
          upperSlabMat
        );
        floorSlab.position.set(centerX, baseYM - 0.07, centerZ);
        floorSlab.receiveShadow = true;
        floorSlab.castShadow = true;
        scene.add(floorSlab);
      }

      // Textured Room Floor Slabs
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
        scene.add(mesh);
      }

      // Solid Walls (skip Virtual Dividers) with door/window cutouts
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
          scene.add(mesh);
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

          if (op.type.startsWith('window')) {
            const pane = new THREE.Mesh(
              new THREE.BoxGeometry(opW, opH, 0.025),
              glassMat
            );
            pane.position.set(wx, baseYM + sillM + opH / 2, wz);
            pane.rotation.y = -angle;
            scene.add(pane);

            const sillBar = new THREE.Mesh(
              new THREE.BoxGeometry(opW, 0.04, wallThickM + 0.03),
              frameMat
            );
            sillBar.position.set(wx, baseYM + sillM + 0.02, wz);
            sillBar.rotation.y = -angle;
            scene.add(sillBar);
          } else if (op.type !== 'archway') {
            const doorLeaf = new THREE.Mesh(
              new THREE.BoxGeometry(opW * 0.92, opH, 0.045),
              doorMat
            );
            doorLeaf.position.set(wx, baseYM + opH / 2, wz);
            doorLeaf.rotation.y = -angle + 0.38;
            doorLeaf.castShadow = true;
            scene.add(doorLeaf);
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
        mesh.position.set(
          pillar.x * 0.001,
          baseYM + ph / 2,
          pillar.y * 0.001
        );
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        scene.add(mesh);
      }

      // Detailed Multi-Part 3D Furniture & Joined Staircase Assemblies
      const { assemblies: stairAssemblies, consumedIds: stairIds } =
        resolveFloorStairAssemblies(floor.furniture);
      for (const item of floor.furniture) {
        if (stairIds.has(item.id)) continue;
        const group = buildFurnitureMesh3D(item);
        group.position.set(item.x * 0.001, baseYM + 0.012, item.y * 0.001);
        group.rotation.y = -(item.rotationDeg * Math.PI) / 180;
        scene.add(group);
      }
      for (const asm of stairAssemblies) {
        const stairGroup = buildStairAssemblyMesh3D(asm);
        stairGroup.position.y = baseYM + 0.012;
        scene.add(stairGroup);
      }

      // 3D MEP Fixtures & Conduits/Pipes when MEP layer is enabled
      if (showMepLayer) {
        const floorH = floor.floorHeightMm * 0.001 * heightScale;
        for (const m of floor.mepItems ?? []) {
          const mx = m.x * 0.001;
          const mz = m.y * 0.001;
          if (m.type === 'ceiling-light') {
            const bulb = new THREE.Mesh(
              new THREE.SphereGeometry(0.11, 14, 10),
              new THREE.MeshStandardMaterial({
                color: 0xfef3c7,
                emissive: 0xf59e0b,
                emissiveIntensity: 0.9,
              })
            );
            bulb.position.set(mx, baseYM + Math.max(0.5, floorH - 0.14), mz);
            scene.add(bulb);
          } else if (m.type === 'ac-unit') {
            const ac = new THREE.Mesh(
              new THREE.BoxGeometry(0.88, 0.28, 0.22),
              new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 })
            );
            ac.position.set(mx, baseYM + Math.max(0.6, floorH - 0.45), mz);
            scene.add(ac);
          } else if (m.type === 'drain-shaft') {
            const pipe = new THREE.Mesh(
              new THREE.CylinderGeometry(0.08, 0.08, Math.max(0.5, floorH), 14),
              new THREE.MeshStandardMaterial({
                color: 0x0284c7,
                transparent: true,
                opacity: 0.65,
              })
            );
            pipe.position.set(mx, baseYM + floorH / 2, mz);
            scene.add(pipe);
          } else {
            const colorHex = m.system === 'plumbing' ? 0x0284c7 : 0xd97706;
            const yHeight =
              m.type === 'geyser' ? 1.85 : m.type === 'switchboard' ? 1.25 : 0.75;
            const box = new THREE.Mesh(
              new THREE.BoxGeometry(0.22, 0.24, 0.12),
              new THREE.MeshStandardMaterial({
                color: colorHex,
                roughness: 0.4,
              })
            );
            box.position.set(mx, baseYM + Math.min(floorH - 0.2, yHeight), mz);
            scene.add(box);
          }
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
              : baseYM + 0.07;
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
          scene.add(cyl);
        }
      }
    }

    // Walk mode mouse/keyboard listeners
    const dom = renderer.domElement;
    const onPointerDown = (e: PointerEvent) => {
      if (navModeRef.current !== 'walk') return;
      walkState.dragging = true;
      walkState.lastClientX = e.clientX;
      walkState.lastClientY = e.clientY;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (navModeRef.current !== 'walk' || !walkState.dragging) return;
      const dx = e.clientX - walkState.lastClientX;
      const dy = e.clientY - walkState.lastClientY;
      walkState.lastClientX = e.clientX;
      walkState.lastClientY = e.clientY;
      walkState.yaw -= dx * 0.0055;
      walkState.pitch = Math.max(
        -1.2,
        Math.min(1.2, walkState.pitch - dy * 0.0045)
      );
    };
    const onPointerUp = () => {
      walkState.dragging = false;
    };
    const onDblClick = (e: MouseEvent) => {
      if (navModeRef.current !== 'walk') return;
      const rect = dom.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(ndc, camera);
      const hitPt = new THREE.Vector3();
      if (raycaster.ray.intersectPlane(groundPlane, hitPt)) {
        walkState.glideTarget = {
          x: Math.max(-4, Math.min(plotW + 4, hitPt.x)),
          z: Math.max(-4, Math.min(plotL + 4, hitPt.z)),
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
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    let lastTime = performance.now();
    let frameTick = 0;
    let animId = 0;

    const animate = (now: number) => {
      animId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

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

        // Cancel auto-glide if manual movement starts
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
          walkState.x = Math.max(-4, Math.min(plotW + 4, next.x));
          walkState.z = Math.max(-4, Math.min(plotL + 4, next.z));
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

      // Throttle Mini-Map radar updates (~12 fps)
      frameTick += 1;
      if (frameTick % 5 === 0) {
        const lookDir = new THREE.Vector3();
        camera.getWorldDirection(lookDir);
        setMiniPose({
          xMm: camera.position.x * 1000,
          yMm: camera.position.z * 1000,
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
          camera.fov = computeEffectiveWalkFovDeg(
            walkFovRef.current,
            nextAspect
          );
        }
        camera.updateProjectionMatrix();
        renderer.setSize(cw, ch);
      }
    });
    obs.observe(container);

    return () => {
      if (navModeRef.current === 'orbit') {
        savedOrbitRef.current = {
          pos: [camera.position.x, camera.position.y, camera.position.z],
          target: [controls.target.x, controls.target.y, controls.target.z],
        };
      } else {
        savedWalkRef.current = {
          x: walkState.x,
          y: walkState.y,
          z: walkState.z,
          yaw: walkState.yaw,
          pitch: walkState.pitch,
        };
      }
      cancelAnimationFrame(animId);
      obs.disconnect();
      dom.removeEventListener('pointerdown', onPointerDown);
      dom.removeEventListener('dblclick', onDblClick);
      dom.removeEventListener('wheel', onWheel);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      controls.dispose();
      renderer.dispose();
    };
  }, [project, cutaway, camResetToken, navMode, showAllFloors3D, showMepLayer]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-slate-100 select-none">
      <div ref={mountRef} className="h-full w-full" />

      {/* Top-Left 3D Controls */}
      <div className="absolute left-4 top-4 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white/95 p-1.5 text-xs shadow-sm backdrop-blur">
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

        {(viewMode === 'split' || (compact && viewMode !== '3d') || (!compact && viewMode === '3d')) && (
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

      {/* On-Screen Walk Controls HUD (Hold to move forward, strafe, or turn) */}
      {navMode === 'walk' && (
        <div
          className={`absolute z-10 flex items-center gap-2 rounded-2xl border border-slate-200 bg-white/95 p-2 text-xs shadow-lg backdrop-blur ${
            compact
              ? 'right-4 bottom-24'
              : 'bottom-4 left-1/2 -translate-x-1/2'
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
              <ArrowDown className="h-3.5 w-3.5" />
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

      {/* Live 2D Mini-Map Radar (Bottom-Right) */}
      {!compact && (
        <div className="pointer-events-none absolute right-4 bottom-4 z-10 h-32 w-32 overflow-hidden rounded-xl border border-slate-300 bg-white/95 p-1.5 shadow-sm backdrop-blur">
          <svg
            viewBox={`-1200 -1200 ${project.config.breadthMm + 2400} ${project.config.lengthMm + 2400}`}
            className="h-full w-full"
          >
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
            {miniPose && (() => {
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
                  <circle cx="0" cy="0" r="350" fill="#2563EB" stroke="#FFFFFF" strokeWidth="140" />
                </g>
              );
            })()}
          </svg>
        </div>
      )}

      {/* Time-of-Day Sunlight Slider */}
      <SunTimeControl className="left-4 bottom-4" />

      {/* Top-Right Controls Hint */}
      <div className="pointer-events-none absolute top-4 right-4 z-10 hidden rounded-full border border-slate-200 bg-white/90 px-3 py-1 text-[11px] font-medium text-slate-600 shadow-xs xl:block">
        {navMode === 'walk'
          ? 'Hold ↑ or WASD to move · Drag to look · Scroll to widen view'
          : 'Drag to orbit · Scroll to zoom'}
      </div>
    </div>
  );
};
