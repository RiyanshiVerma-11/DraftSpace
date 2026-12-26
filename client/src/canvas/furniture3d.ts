import * as THREE from 'three';
import { FURNITURE_MATERIALS } from './materials3d.ts';
import {
  buildCompoundStairAssembly,
  type ResolvedStairAssembly,
} from '../core/stairs.ts';
import type { FurnitureItem } from '../types/floorplan.ts';

function box(
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

const matWoodOak = new THREE.MeshStandardMaterial({ color: 0xc28b58, roughness: 0.65 });
const matWoodDark = new THREE.MeshStandardMaterial({ color: 0x4a3525, roughness: 0.6 });
const matFabricSlate = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85 });
const matFabricWarm = new THREE.MeshStandardMaterial({ color: 0xd6cfc2, roughness: 0.88 });
const matCushionWhite = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.85 });
const matDuvet = new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.82 });
const matMetal = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.3, metalness: 0.75 });
const matDarkScreen = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.25, metalness: 0.4 });
const matPorcelain = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 });
const matGlass = new THREE.MeshStandardMaterial({
  color: 0xbae6fd,
  transparent: true,
  opacity: 0.35,
  roughness: 0.1,
});
const matStoneTop = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.3 });

/**
 * Builds a detailed procedural multi-part 3D furniture group sized exactly to item dims (in meters).
 */
export function buildFurnitureMesh3D(item: FurnitureItem): THREE.Group {
  const g = new THREE.Group();
  const w = Math.max(0.2, item.widthMm * 0.001);
  const h = Math.max(0.2, Math.min(item.heightMm * 0.001, 2.3));
  const d = Math.max(0.2, item.depthMm * 0.001);

  // Resolve custom furniture finish override when user picks a material/color
  const customMeta =
    item.materialId && item.materialId !== 'default'
      ? FURNITURE_MATERIALS.find((m) => m.id === item.materialId)
      : null;
  const customMat = customMeta
    ? new THREE.MeshStandardMaterial({
        color: new THREE.Color(customMeta.swatchHex),
        roughness: customMeta.roughness,
      })
    : null;

  const primaryWood = customMat ?? matWoodOak;
  const primaryFabric = customMat ?? matFabricSlate;
  const primaryDuvet = customMat ?? matDuvet;
  const primaryCounter = customMat ?? matStoneTop;

  const id = item.catalogId;

  if (id === 'sofa-3seat' || id === 'armchair' || id === 'sofa-l') {
    const legH = 0.08;
    const baseH = h * 0.32;
    const backH = h * 0.56;
    const armW = Math.min(0.16, w * 0.14);

    // 4 legs
    const lx = w / 2 - 0.06;
    const lz = d / 2 - 0.06;
    g.add(box(0.05, legH, 0.05, matWoodDark, -lx, legH / 2, -lz));
    g.add(box(0.05, legH, 0.05, matWoodDark, lx, legH / 2, -lz));
    g.add(box(0.05, legH, 0.05, matWoodDark, -lx, legH / 2, lz));
    g.add(box(0.05, legH, 0.05, matWoodDark, lx, legH / 2, lz));

    if (id === 'sofa-l') {
      const mainD = d * 0.52;
      const mainZ = -d / 2 + mainD / 2;
      g.add(box(w, baseH, mainD, primaryFabric, 0, legH + baseH / 2, mainZ));
      g.add(box(w, backH, mainD * 0.24, primaryFabric, 0, legH + baseH + backH / 2, -d / 2 + mainD * 0.12));
      g.add(box(armW, baseH * 1.4, mainD, primaryFabric, -w / 2 + armW / 2, legH + baseH * 0.7, mainZ));
      g.add(box(armW, baseH * 1.4, mainD, primaryFabric, w / 2 - armW / 2, legH + baseH * 0.7, mainZ));
      // Chaise wing on right
      const chaiseW = w * 0.36;
      const chaiseD = d - mainD;
      g.add(box(chaiseW, baseH, chaiseD, primaryFabric, w / 2 - chaiseW / 2, legH + baseH / 2, d / 2 - chaiseD / 2));
      g.add(box(w - armW * 2 - 0.04, 0.09, mainD * 0.72, matFabricWarm, 0, legH + baseH + 0.045, mainZ + 0.05));
    } else {
      g.add(box(w, baseH, d, primaryFabric, 0, legH + baseH / 2, 0));
      g.add(box(w, backH, d * 0.22, primaryFabric, 0, legH + baseH + backH / 2, -d / 2 + d * 0.11));
      g.add(box(armW, baseH * 1.4, d, primaryFabric, -w / 2 + armW / 2, legH + baseH * 0.7, 0));
      g.add(box(armW, baseH * 1.4, d, primaryFabric, w / 2 - armW / 2, legH + baseH * 0.7, 0));
      g.add(box(w - armW * 2 - 0.03, 0.08, d * 0.7, matFabricWarm, 0, legH + baseH + 0.04, d * 0.07));
    }
    return g;
  }

  if (id === 'coffee-table') {
    const legH = h - 0.05;
    g.add(box(w, 0.05, d, primaryWood, 0, h - 0.025, 0));
    const lx = w / 2 - 0.05;
    const lz = d / 2 - 0.05;
    g.add(box(0.04, legH, 0.04, matWoodDark, -lx, legH / 2, -lz));
    g.add(box(0.04, legH, 0.04, matWoodDark, lx, legH / 2, -lz));
    g.add(box(0.04, legH, 0.04, matWoodDark, -lx, legH / 2, lz));
    g.add(box(0.04, legH, 0.04, matWoodDark, lx, legH / 2, lz));
    return g;
  }

  if (id === 'tv-console') {
    g.add(box(w, h, d, customMat ?? matWoodDark, 0, h / 2, 0));
    const tvW = w * 0.72;
    const tvH = 0.68;
    g.add(box(0.08, 0.14, 0.06, matMetal, 0, h + 0.07, 0));
    g.add(box(tvW, tvH, 0.04, matDarkScreen, 0, h + 0.14 + tvH / 2, 0));
    return g;
  }

  if (id.startsWith('bed-')) {
    const frameH = h * 0.36;
    const mattH = h * 0.42;
    const headH = Math.max(h * 1.45, 0.92);
    g.add(box(w, frameH, d, matWoodDark, 0, frameH / 2, 0));
    g.add(box(w, headH, 0.08, primaryWood, 0, headH / 2, -d / 2 + 0.04));
    g.add(box(w - 0.06, mattH, d - 0.1, matCushionWhite, 0, frameH + mattH / 2, 0.03));
    g.add(box(w - 0.04, mattH * 0.35, d * 0.62, primaryDuvet, 0, frameH + mattH + 0.02, d * 0.16));
    if (id === 'bed-single') {
      g.add(box(w * 0.6, 0.1, 0.38, matCushionWhite, 0, frameH + mattH + 0.05, -d / 2 + 0.34));
    } else {
      g.add(box(w * 0.38, 0.1, 0.38, matCushionWhite, -w * 0.23, frameH + mattH + 0.05, -d / 2 + 0.34));
      g.add(box(w * 0.38, 0.1, 0.38, matCushionWhite, w * 0.23, frameH + mattH + 0.05, -d / 2 + 0.34));
    }
    return g;
  }

  if (id === 'wardrobe') {
    g.add(box(w, h, d, primaryWood, 0, h / 2, 0));
    g.add(box(0.015, h * 0.92, 0.015, matWoodDark, 0, h / 2, d / 2 + 0.005));
    g.add(box(0.02, 0.28, 0.02, matMetal, -0.08, h * 0.52, d / 2 + 0.015));
    g.add(box(0.02, 0.28, 0.02, matMetal, 0.08, h * 0.52, d / 2 + 0.015));
    return g;
  }

  if (id === 'study-desk') {
    const legH = h - 0.04;
    g.add(box(w, 0.04, d, primaryWood, 0, h - 0.02, 0));
    const lx = w / 2 - 0.05;
    const lz = d / 2 - 0.05;
    g.add(box(0.04, legH, 0.04, matMetal, -lx, legH / 2, -lz));
    g.add(box(0.04, legH, 0.04, matMetal, lx, legH / 2, -lz));
    g.add(box(0.04, legH, 0.04, matMetal, -lx, legH / 2, lz));
    g.add(box(0.04, legH, 0.04, matMetal, lx, legH / 2, lz));
    g.add(box(0.48, 0.3, 0.03, matDarkScreen, 0, h + 0.2, -d * 0.2));
    g.add(box(0.05, 0.12, 0.05, matMetal, 0, h + 0.06, -d * 0.2));
    g.add(box(0.46, 0.06, 0.44, matFabricSlate, 0, 0.44, d * 0.58));
    g.add(box(0.46, 0.42, 0.05, matFabricSlate, 0, 0.65, d * 0.78));
    return g;
  }

  if (id === 'dining-4' || id === 'dining-6') {
    const legH = h - 0.05;
    g.add(box(w, 0.05, d, primaryWood, 0, h - 0.025, 0));
    const lx = w / 2 - 0.06;
    const lz = d / 2 - 0.06;
    g.add(box(0.05, legH, 0.05, matWoodDark, -lx, legH / 2, -lz));
    g.add(box(0.05, legH, 0.05, matWoodDark, lx, legH / 2, -lz));
    g.add(box(0.05, legH, 0.05, matWoodDark, -lx, legH / 2, lz));
    g.add(box(0.05, legH, 0.05, matWoodDark, lx, legH / 2, lz));

    const chairsPerSide = id === 'dining-6' ? 3 : 2;
    for (let i = 0; i < chairsPerSide; i++) {
      const cx = -w * 0.3 + (i * (w * 0.6)) / Math.max(1, chairsPerSide - 1);
      g.add(box(0.38, 0.05, 0.38, matFabricWarm, cx, 0.44, -d / 2 - 0.22));
      g.add(box(0.38, 0.4, 0.04, matWoodDark, cx, 0.65, -d / 2 - 0.39));
      g.add(box(0.38, 0.05, 0.38, matFabricWarm, cx, 0.44, d / 2 + 0.22));
      g.add(box(0.38, 0.4, 0.04, matWoodDark, cx, 0.65, d / 2 + 0.39));
    }
    return g;
  }

  if (id === 'kitchen-counter') {
    g.add(box(w, h - 0.04, d, customMat ?? matFabricWarm, 0, (h - 0.04) / 2, 0));
    g.add(box(w + 0.02, 0.04, d + 0.02, primaryCounter, 0, h - 0.02, 0));
    g.add(box(0.55, 0.02, 0.42, matMetal, -w * 0.22, h + 0.005, 0));
    g.add(box(0.04, 0.22, 0.04, matMetal, -w * 0.22, h + 0.11, -d * 0.3));
    return g;
  }

  if (id === 'stove-hob') {
    g.add(box(w, h - 0.04, d, matFabricWarm, 0, (h - 0.04) / 2, 0));
    g.add(box(w, 0.04, d, matDarkScreen, 0, h - 0.02, 0));
    [
      [-w * 0.24, -d * 0.2],
      [w * 0.24, -d * 0.2],
      [-w * 0.24, d * 0.2],
      [w * 0.24, d * 0.2],
    ].forEach(([bx, bz]) => {
      const burner = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.09, 0.02, 16),
        matMetal
      );
      burner.position.set(bx, h + 0.01, bz);
      g.add(burner);
    });
    return g;
  }

  if (id === 'fridge') {
    g.add(box(w, h, d, matMetal, 0, h / 2, 0));
    g.add(box(w * 0.96, 0.02, 0.02, matDarkScreen, 0, h * 0.68, d / 2 + 0.005));
    g.add(box(0.025, h * 0.45, 0.03, matPorcelain, -w * 0.08, h * 0.4, d / 2 + 0.02));
    g.add(box(0.025, h * 0.22, 0.03, matPorcelain, -w * 0.08, h * 0.82, d / 2 + 0.02));
    return g;
  }

  if (id === 'toilet') {
    // Cistern tank
    g.add(box(w * 0.9, h * 0.95, d * 0.28, matPorcelain, 0, (h * 0.95) / 2, -d / 2 + d * 0.14));
    // Bowl pedestal
    const bowl = new THREE.Mesh(
      new THREE.CylinderGeometry(w * 0.42, w * 0.3, h * 0.52, 18),
      matPorcelain
    );
    bowl.position.set(0, h * 0.26, d * 0.12);
    bowl.castShadow = true;
    g.add(bowl);
    return g;
  }

  if (id === 'vanity-sink') {
    g.add(box(w, h - 0.04, d, matWoodOak, 0, (h - 0.04) / 2, 0));
    g.add(box(w + 0.02, 0.04, d + 0.02, matPorcelain, 0, h - 0.02, 0));
    g.add(box(w * 0.85, 0.7, 0.02, matGlass, 0, h + 0.55, -d / 2 + 0.02));
    return g;
  }

  if (id === 'shower') {
    g.add(box(w, 0.06, d, matPorcelain, 0, 0.03, 0));
    g.add(box(0.03, h, d, matGlass, w / 2 - 0.015, h / 2, 0));
    g.add(box(w, h, 0.03, matGlass, 0, h / 2, d / 2 - 0.015));
    return g;
  }

  if (id === 'bathtub') {
    g.add(box(w, h, d, matPorcelain, 0, h / 2, 0));
    g.add(box(w * 0.82, 0.04, d * 0.72, matGlass, 0, h - 0.04, 0));
    g.add(box(0.04, 0.16, 0.04, matMetal, -w * 0.38, h + 0.08, 0));
    return g;
  }

  if (id.startsWith('stairs')) {
    // Standalone staircase fallback (Scene3DView uses buildStairAssemblyMesh3D directly for joined stairs)
    const asm = buildCompoundStairAssembly({ ...item, x: 0, y: 0, rotationDeg: 0 });
    return buildStairAssemblyMesh3D(asm);
  }

  // Fallback
  g.add(box(w, h, d, matWoodOak, 0, h / 2, 0));
  return g;
}

/**
 * Builds a complete multi-flight 3D staircase assembly in world X/Z (meters)
 * with continuous elevation steps, landings, stringers, posts, and handrails.
 */
export function buildStairAssemblyMesh3D(asm: ResolvedStairAssembly): THREE.Group {
  const root = new THREE.Group();

  const customMeta =
    asm.materialId && asm.materialId !== 'default'
      ? FURNITURE_MATERIALS.find((m) => m.id === asm.materialId)
      : null;
  const treadMat = customMeta
    ? new THREE.MeshStandardMaterial({
        color: new THREE.Color(customMeta.swatchHex),
        roughness: customMeta.roughness,
      })
    : matWoodOak;

  for (const flight of asm.flights) {
    const fg = new THREE.Group();
    fg.position.set(flight.center.x * 0.001, 0, flight.center.y * 0.001);
    fg.rotation.y = -(flight.rotationDeg * Math.PI) / 180;

    const w = Math.max(0.25, flight.widthMm * 0.001);
    const run = Math.max(0.25, flight.runLengthMm * 0.001);
    const y0 = Math.max(0, flight.baseElevMm * 0.001);
    const y1 = Math.max(y0 + 0.15, flight.topElevMm * 0.001);
    const deltaH = y1 - y0;
    const steps = Math.max(2, flight.stepCount);
    const stepD = run / steps;
    const stepH = deltaH / steps;
    const isGroundFlight = y0 < 0.05;

    for (let i = 0; i < steps; i++) {
      const topY = y0 + stepH * (i + 1);
      const sz = run / 2 - stepD * (i + 0.5);
      if (isGroundFlight) {
        fg.add(box(w - 0.05, topY, stepD + 0.012, treadMat, 0, topY / 2, sz));
      } else {
        const slabH = Math.max(stepH + 0.05, 0.15);
        fg.add(
          box(w - 0.05, slabH, stepD + 0.025, treadMat, 0, topY - slabH / 2, sz)
        );
      }
    }

    // Sloped side stringers
    const slopeLen = Math.hypot(run, deltaH);
    const pitch = Math.atan2(deltaH, run);
    for (const side of [-1, 1]) {
      const stringer = box(
        0.04,
        0.14,
        slopeLen,
        matWoodDark,
        side * (w / 2 - 0.02),
        (y0 + y1) / 2 - 0.05,
        0
      );
      stringer.rotation.x = pitch;
      fg.add(stringer);
    }

    // Handrail + posts along left side
    const railX = -w / 2 + 0.025;
    const railH = 0.78;
    const rail = box(
      0.04,
      0.045,
      slopeLen,
      matWoodDark,
      railX,
      (y0 + y1) / 2 + railH,
      0
    );
    rail.rotation.x = pitch;
    fg.add(rail);
    fg.add(box(0.045, railH, 0.045, matWoodDark, railX, y0 + railH / 2, run / 2 - 0.04));
    fg.add(box(0.045, railH, 0.045, matWoodDark, railX, y1 + railH / 2, -run / 2 + 0.04));

    root.add(fg);
  }

  for (const land of asm.landings) {
    const lg = new THREE.Group();
    lg.position.set(land.center.x * 0.001, 0, land.center.y * 0.001);
    lg.rotation.y = -(land.rotationDeg * Math.PI) / 180;

    const lw = Math.max(0.25, land.widthMm * 0.001);
    const ld = Math.max(0.25, land.depthMm * 0.001);
    const elev = Math.max(0.18, land.elevMm * 0.001);
    const deckThick = Math.min(0.16, elev);

    lg.add(box(lw, deckThick, ld, treadMat, 0, elev - deckThick / 2, 0));

    // Corner support posts under elevated landing
    const postH = elev - deckThick;
    if (postH > 0.05) {
      const px = Math.max(0.05, lw / 2 - 0.05);
      const pz = Math.max(0.05, ld / 2 - 0.05);
      lg.add(box(0.065, postH, 0.065, matWoodDark, -px, postH / 2, -pz));
      lg.add(box(0.065, postH, 0.065, matWoodDark, px, postH / 2, -pz));
      lg.add(box(0.065, postH, 0.065, matWoodDark, -px, postH / 2, pz));
      lg.add(box(0.065, postH, 0.065, matWoodDark, px, postH / 2, pz));
    }

    root.add(lg);
  }

  return root;
}
