import * as THREE from 'three';
import { FURNITURE_MATERIALS } from './materials3d.ts';
import {
  buildCompoundStairAssembly,
  type ResolvedStairAssembly,
} from '../core/stairs.ts';
import {
  buildKitchenCabinetSpec,
  isKitchenCabinetItem,
} from '../core/kitchenCabinets.ts';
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
const matBrassGold = new THREE.MeshStandardMaterial({
  color: 0xd9a426,
  roughness: 0.24,
  metalness: 0.85,
});
const matTeakRich = new THREE.MeshStandardMaterial({
  color: 0x7c4a26,
  roughness: 0.52,
});
const matTeakTrim = new THREE.MeshStandardMaterial({
  color: 0x4f2c15,
  roughness: 0.48,
});
const matWarmMarble = new THREE.MeshStandardMaterial({
  color: 0xfaf6ef,
  roughness: 0.28,
});
const matFlameGlow = new THREE.MeshStandardMaterial({
  color: 0xffd166,
  emissive: 0xff8c00,
  emissiveIntensity: 1.55,
  roughness: 0.2,
});
const matSanctumAura = new THREE.MeshStandardMaterial({
  color: 0xfef3c7,
  emissive: 0xf59e0b,
  emissiveIntensity: 0.55,
  roughness: 0.4,
});

let cachedMandalaTex: THREE.CanvasTexture | null = null;
let cachedJaaliTex: THREE.CanvasTexture | null = null;

function getMandalaBackdropTexture(): THREE.CanvasTexture | null {
  if (cachedMandalaTex) return cachedMandalaTex;
  if (typeof document === 'undefined') return null;

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const cx = 128;
  const cy = 132;

  // Warm sanctuary radial gradient
  const bg = ctx.createRadialGradient(cx, cy, 12, cx, cy, 145);
  bg.addColorStop(0, '#FEF3C7');
  bg.addColorStop(0.28, '#D97706');
  bg.addColorStop(0.62, '#78350F');
  bg.addColorStop(1, '#3E1F0D');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 256);

  // Ornamental border frame
  ctx.strokeStyle = 'rgba(253, 224, 71, 0.55)';
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 10, 236, 236);
  ctx.lineWidth = 1.5;
  ctx.strokeRect(18, 18, 220, 220);

  // Sacred 12-petal lotus mandala rings
  for (let ring = 0; ring < 2; ring++) {
    const petals = ring === 0 ? 12 : 8;
    const rInner = ring === 0 ? 48 : 22;
    const rOuter = ring === 0 ? 84 : 44;
    ctx.strokeStyle = ring === 0 ? 'rgba(254, 240, 138, 0.72)' : 'rgba(255, 251, 235, 0.9)';
    ctx.fillStyle = ring === 0 ? 'rgba(245, 158, 11, 0.25)' : 'rgba(254, 243, 199, 0.35)';
    ctx.lineWidth = 1.8;
    for (let i = 0; i < petals; i++) {
      const a0 = (i * Math.PI * 2) / petals;
      const aMid = ((i + 0.5) * Math.PI * 2) / petals;
      const a1 = ((i + 1) * Math.PI * 2) / petals;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a0) * rInner, cy + Math.sin(a0) * rInner);
      ctx.quadraticCurveTo(
        cx + Math.cos(aMid) * rOuter,
        cy + Math.sin(aMid) * rOuter,
        cx + Math.cos(a1) * rInner,
        cy + Math.sin(a1) * rInner
      );
      ctx.fill();
      ctx.stroke();
    }
  }

  // Concentric halo rings
  for (const r of [20, 50, 88]) {
    ctx.strokeStyle = 'rgba(254, 249, 195, 0.78)';
    ctx.lineWidth = r === 50 ? 2 : 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedMandalaTex = tex;
  return tex;
}

function getJaaliLatticeTexture(): THREE.CanvasTexture | null {
  if (cachedJaaliTex) return cachedJaaliTex;
  if (typeof document === 'undefined') return null;

  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, 128, 128);
  ctx.strokeStyle = '#C8925A';
  ctx.lineWidth = 7;

  // Border frame
  ctx.strokeRect(3.5, 3.5, 121, 121);

  // Diagonal lattice jaali bars
  ctx.lineWidth = 5;
  const step = 32;
  for (let offset = -128; offset <= 256; offset += step) {
    ctx.beginPath();
    ctx.moveTo(offset, 0);
    ctx.lineTo(offset + 128, 128);
    ctx.moveTo(offset + 128, 0);
    ctx.lineTo(offset, 128);
    ctx.stroke();
  }

  // Small gold intersection studs
  ctx.fillStyle = '#F59E0B';
  for (let x = 16; x < 128; x += 32) {
    for (let y = 16; y < 128; y += 32) {
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedJaaliTex = tex;
  return tex;
}

function buildPujaTemple3D(
  item: FurnitureItem,
  w: number,
  h: number,
  d: number,
  customMat: THREE.MeshStandardMaterial | null
): THREE.Group {
  const g = new THREE.Group();
  const isMarble = item.materialId === 'marble';
  const isDark = item.materialId === 'walnut' || item.materialId === 'matte-black';

  const bodyMat = customMat ?? matTeakRich;
  const trimMat = isMarble
    ? new THREE.MeshStandardMaterial({ color: 0xe2d5c3, roughness: 0.35 })
    : customMat && !isDark
      ? matTeakTrim
      : customMat ?? matTeakTrim;
  const altarMat = isDark ? matWarmMarble : matWarmMarble;

  // Exact vertical budget summing to total height `h`
  const isCompact = h < 1.15;
  const baseShare = isCompact ? 0.22 : 0.29;
  const spireShare = isCompact ? 0.25 : 0.29;
  const baseH = Math.max(0.08, Math.min(0.78, h * baseShare));
  const spireH = Math.max(0.10, h * spireShare);
  const sanctumH = Math.max(0.12, h - baseH - spireH);
  const sanctumTopY = baseH + sanctumH;

  // 1. Lower Plinth, Storage Cabinet & Marble Altar Slab (0 .. baseH)
  const plinthH = Math.min(0.07, baseH * 0.22);
  const slabH = Math.min(0.038, baseH * 0.16);
  const cabH = Math.max(0.02, baseH - plinthH - slabH);

  g.add(box(w, plinthH, d, trimMat, 0, plinthH / 2, 0));
  g.add(box(w * 0.94, cabH, d * 0.94, bodyMat, 0, plinthH + cabH / 2, -d * 0.01));

  // Drawer / Cabinet front panels & brass handles when tall enough
  if (cabH >= 0.12) {
    const frontZ = -d * 0.01 + (d * 0.94) / 2;
    const panelW = w * 0.41;
    const panelH = cabH * 0.72;
    const panelY = plinthH + cabH / 2;
    for (const side of [-1, 1]) {
      g.add(
        box(
          panelW,
          panelH,
          0.014,
          trimMat,
          side * (w * 0.23),
          panelY,
          frontZ + 0.006
        )
      );
      const knob = new THREE.Mesh(
        new THREE.SphereGeometry(Math.min(0.016, panelW * 0.08), 10, 8),
        matBrassGold
      );
      knob.position.set(side * (w * 0.08), panelY, frontZ + 0.02);
      knob.castShadow = true;
      g.add(knob);
    }
  }

  // Polished Altar Slab (flush back at -d/2, slight chamfered edge at sides/front)
  g.add(box(w * 0.98, slabH, d * 0.98, altarMat, 0, baseH - slabH / 2, 0));

  // 2. Sanctum Chamber (baseH .. sanctumTopY)
  const minHoriz = Math.min(w, d);
  const pillarR = Math.max(0.016, Math.min(0.042, minHoriz * 0.042));
  const px = w * 0.44;
  const pz = d * 0.43;
  const backWallThick = Math.min(0.04, d * 0.08);
  const backWallZ = -d / 2 + backWallThick / 2;

  // Back wall
  g.add(
    box(
      w * 0.94,
      sanctumH,
      backWallThick,
      bodyMat,
      0,
      baseH + sanctumH / 2,
      backWallZ
    )
  );

  // Carved sacred mandala backdrop panel inside sanctum
  const mandalaTex = getMandalaBackdropTexture();
  const backdropMat = mandalaTex
    ? new THREE.MeshStandardMaterial({
        map: mandalaTex,
        emissive: new THREE.Color(0x78350f),
        emissiveIntensity: 0.28,
        roughness: 0.45,
      })
    : matSanctumAura;
  const backdropW = Math.max(0.12, w * 0.8);
  const backdropH = Math.max(0.1, sanctumH * 0.84);
  const backdropMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(backdropW, backdropH),
    backdropMat
  );
  backdropMesh.position.set(
    0,
    baseH + sanctumH * 0.48,
    backWallZ + backWallThick / 2 + 0.004
  );
  g.add(backdropMesh);

  // Two-tier Deity Pedestal (Vedi) + Sacred Golden Kalash / Idol Silhouette
  const step1H = Math.min(0.05, sanctumH * 0.11);
  const step2H = Math.min(0.045, sanctumH * 0.1);
  const pedZ = -d * 0.12;
  g.add(
    box(
      w * 0.56,
      step1H,
      d * 0.4,
      altarMat,
      0,
      baseH + step1H / 2,
      pedZ
    )
  );
  g.add(
    box(
      w * 0.4,
      step2H,
      d * 0.28,
      trimMat,
      0,
      baseH + step1H + step2H / 2,
      pedZ - d * 0.03
    )
  );

  // Glowing golden halo & central sacred brass kalash/symbol on pedestal
  const pedTopY = baseH + step1H + step2H;
  const haloR = Math.max(0.05, Math.min(w * 0.18, sanctumH * 0.22));
  const haloDisc = new THREE.Mesh(
    new THREE.CircleGeometry(haloR, 24),
    matSanctumAura
  );
  haloDisc.position.set(
    0,
    Math.min(sanctumTopY - haloR - 0.04, pedTopY + haloR * 1.15),
    pedZ - d * 0.12
  );
  g.add(haloDisc);

  const idolScale = Math.max(0.45, Math.min(1.3, minHoriz * 1.1));
  const idolBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04 * idolScale, 0.055 * idolScale, 0.03 * idolScale, 14),
    matBrassGold
  );
  idolBase.position.set(0, pedTopY + 0.015 * idolScale, pedZ - d * 0.03);
  idolBase.castShadow = true;
  g.add(idolBase);

  const idolBody = new THREE.Mesh(
    new THREE.SphereGeometry(0.045 * idolScale, 14, 12),
    matBrassGold
  );
  idolBody.position.set(0, pedTopY + 0.068 * idolScale, pedZ - d * 0.03);
  idolBody.scale.set(1, 1.25, 1);
  idolBody.castShadow = true;
  g.add(idolBody);

  const idolCrown = new THREE.Mesh(
    new THREE.ConeGeometry(0.024 * idolScale, 0.05 * idolScale, 12),
    matBrassGold
  );
  idolCrown.position.set(0, pedTopY + 0.135 * idolScale, pedZ - d * 0.03);
  idolCrown.castShadow = true;
  g.add(idolCrown);

  // Two Glowing Brass Diyas on front corners of altar deck
  const diyaScale = Math.max(0.65, Math.min(1.25, minHoriz * 1.2));
  for (const side of [-1, 1]) {
    const dx = side * Math.min(px - pillarR * 2, w * 0.3);
    const dz = Math.min(pz - pillarR * 2, d * 0.24);
    const diyaCup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.028 * diyaScale, 0.016 * diyaScale, 0.02 * diyaScale, 12),
      matBrassGold
    );
    diyaCup.position.set(dx, baseH + 0.01 * diyaScale, dz);
    diyaCup.castShadow = true;
    g.add(diyaCup);

    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.011 * diyaScale, 0.032 * diyaScale, 10),
      matFlameGlow
    );
    flame.position.set(dx, baseH + 0.034 * diyaScale, dz);
    g.add(flame);
  }

  // Four Turned Corner Pillars (Stambha)
  const capH = Math.min(0.045, sanctumH * 0.1);
  const shaftH = Math.max(0.06, sanctumH - capH * 2);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const cx = sx * px;
      const cz = sz * pz;
      // Base & capital blocks
      g.add(box(pillarR * 2.4, capH, pillarR * 2.4, trimMat, cx, baseH + capH / 2, cz));
      g.add(
        box(
          pillarR * 2.4,
          capH,
          pillarR * 2.4,
          trimMat,
          cx,
          sanctumTopY - capH / 2,
          cz
        )
      );
      // Turned shaft
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(pillarR * 0.85, pillarR * 0.95, shaftH, 12),
        bodyMat
      );
      shaft.position.set(cx, baseH + capH + shaftH / 2, cz);
      shaft.castShadow = true;
      shaft.receiveShadow = true;
      g.add(shaft);

      // Decorative brass/trim collar rings
      for (const frac of [0.22, 0.78]) {
        const ring = new THREE.Mesh(
          new THREE.CylinderGeometry(pillarR * 1.12, pillarR * 1.12, Math.min(0.02, shaftH * 0.08), 12),
          matBrassGold
        );
        ring.position.set(cx, baseH + capH + shaftH * frac, cz);
        g.add(ring);
      }
    }
  }

  // Carved Jaali Side Screens (Left & Right)
  const jaaliTex = getJaaliLatticeTexture();
  const jaaliMat = jaaliTex
    ? new THREE.MeshStandardMaterial({
        map: jaaliTex,
        color: isMarble ? 0xf5efe6 : 0xffffff,
        alphaTest: 0.35,
        transparent: true,
        side: THREE.DoubleSide,
        roughness: 0.55,
      })
    : new THREE.MeshStandardMaterial({
        color: 0xc8925a,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
      });
  const sideSpanD = Math.max(0.1, pz * 2 - pillarR * 2.4);
  const sideH = Math.max(0.08, sanctumH * 0.78);
  for (const sx of [-1, 1]) {
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(sideSpanD, sideH),
      jaaliMat
    );
    screen.position.set(sx * px, baseH + sideH / 2 + 0.01, 0);
    screen.rotation.y = Math.PI / 2;
    g.add(screen);
  }

  // Front Cusped Arch (Torana) + Hanging Brass Bell (Ghanta)
  const archSpanW = Math.max(0.14, px * 2 - pillarR * 2.1);
  const archBarH = Math.max(0.06, Math.min(0.24, sanctumH * 0.24));
  const archRise = archBarH * 0.72;
  const pierW = Math.min(0.06, archSpanW * 0.14);
  const archShape = new THREE.Shape();
  archShape.moveTo(-archSpanW / 2, archBarH);
  archShape.lineTo(archSpanW / 2, archBarH);
  archShape.lineTo(archSpanW / 2, 0);
  archShape.lineTo(archSpanW / 2 - pierW, 0);
  archShape.quadraticCurveTo(
    archSpanW * 0.22,
    archRise * 0.38,
    archSpanW * 0.13,
    archRise * 0.72
  );
  archShape.quadraticCurveTo(0, archRise * 1.05, -archSpanW * 0.13, archRise * 0.72);
  archShape.quadraticCurveTo(
    -archSpanW * 0.22,
    archRise * 0.38,
    -archSpanW / 2 + pierW,
    0
  );
  archShape.lineTo(-archSpanW / 2, 0);
  archShape.closePath();

  const archThick = Math.min(0.032, d * 0.06);
  const archGeo = new THREE.ExtrudeGeometry(archShape, {
    depth: archThick,
    bevelEnabled: false,
  });
  const archMesh = new THREE.Mesh(archGeo, trimMat);
  archMesh.position.set(0, sanctumTopY - archBarH, pz - archThick / 2);
  archMesh.castShadow = true;
  g.add(archMesh);

  // Brass trim strip across front arch header
  g.add(
    box(
      archSpanW,
      Math.min(0.014, archBarH * 0.12),
      archThick + 0.008,
      matBrassGold,
      0,
      sanctumTopY - archBarH * 0.1,
      pz
    )
  );

  // Hanging Brass Temple Bell (Ghanta)
  const bellScale = Math.max(0.55, Math.min(1.2, minHoriz * 1.1));
  const chainLen = Math.max(0.025, Math.min(0.09, sanctumH * 0.09));
  const bellAttachY = sanctumTopY - archBarH * 0.22;
  const bellZ = pz * 0.78;
  const chain = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0035, 0.0035, chainLen, 8),
    matBrassGold
  );
  chain.position.set(0, bellAttachY - chainLen / 2, bellZ);
  g.add(chain);

  const bellPts = [
    new THREE.Vector2(0.026 * bellScale, 0),
    new THREE.Vector2(0.017 * bellScale, 0.016 * bellScale),
    new THREE.Vector2(0.014 * bellScale, 0.034 * bellScale),
    new THREE.Vector2(0.005 * bellScale, 0.044 * bellScale),
    new THREE.Vector2(0.001, 0.048 * bellScale),
  ];
  const bellMesh = new THREE.Mesh(
    new THREE.LatheGeometry(bellPts, 14),
    matBrassGold
  );
  bellMesh.position.set(0, bellAttachY - chainLen - 0.046 * bellScale, bellZ);
  bellMesh.castShadow = true;
  g.add(bellMesh);

  // 3. Cornice Eaves (Chhajja) & Multi-Tiered Nagara Shikhara Dome Spire (sanctumTopY .. h)
  const eaveH = Math.max(0.02, spireH * 0.14);
  g.add(box(w, eaveH, d, trimMat, 0, sanctumTopY + eaveH / 2, 0));
  g.add(
    box(
      w * 0.99,
      Math.max(0.008, eaveH * 0.22),
      d * 0.99,
      matBrassGold,
      0,
      sanctumTopY + eaveH + Math.max(0.004, eaveH * 0.11),
      0
    )
  );

  const domeStartY = sanctumTopY + eaveH * 1.22;
  const domeAvailH = Math.max(0.06, h - domeStartY);
  const kalashH = Math.max(0.035, domeAvailH * 0.26);
  const amalakaH = Math.max(0.014, domeAvailH * 0.08);
  const tiersTotalH = Math.max(0.03, domeAvailH - kalashH - amalakaH);

  // 3 stepped tapered pyramid Shikhara tiers scaled cleanly to w : d aspect
  const tier1H = tiersTotalH * 0.48;
  const tier2H = tiersTotalH * 0.32;
  const tier3H = tiersTotalH * 0.2;
  const zRatio = d / Math.max(0.1, w);
  const sqrt2Inv = Math.SQRT1_2;

  const addSpireTier = (
    yBase: number,
    tH: number,
    botScale: number,
    topScale: number,
    mat: THREE.Material,
    withCornerFinials: boolean
  ) => {
    const rBot = w * botScale * sqrt2Inv;
    const rTop = w * topScale * sqrt2Inv;
    const tierGeo = new THREE.CylinderGeometry(rTop, rBot, tH, 4, 1);
    tierGeo.rotateY(Math.PI / 4);
    tierGeo.scale(1, 1, zRatio);
    tierGeo.computeVertexNormals();
    tierGeo.computeBoundingBox();
    const mesh = new THREE.Mesh(tierGeo, mat);
    mesh.position.set(0, yBase + tH / 2, 0);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);

    if (withCornerFinials && tH >= 0.04) {
      const finR = Math.max(0.008, w * botScale * 0.045);
      const finH = Math.min(tH * 0.65, finR * 3);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const finial = new THREE.Mesh(
            new THREE.ConeGeometry(finR, finH, 8),
            matBrassGold
          );
          finial.position.set(
            sx * (w * botScale * 0.42),
            yBase + finH / 2,
            sz * (d * botScale * 0.42)
          );
          g.add(finial);
        }
      }
    }
  };

  addSpireTier(domeStartY, tier1H, 0.9, 0.66, bodyMat, true);
  addSpireTier(domeStartY + tier1H, tier2H, 0.68, 0.44, trimMat, true);
  addSpireTier(domeStartY + tier1H + tier2H, tier3H, 0.46, 0.24, bodyMat, false);

  // Ribbed Golden Amalaka Disc
  const amalakaY = domeStartY + tiersTotalH;
  const amalakaR = Math.max(0.025, minHoriz * 0.14);
  const amalaka = new THREE.Mesh(
    new THREE.CylinderGeometry(amalakaR, amalakaR * 0.92, amalakaH, 16),
    matBrassGold
  );
  amalaka.position.set(0, amalakaY + amalakaH / 2, 0);
  amalaka.castShadow = true;
  g.add(amalaka);

  // Sculpted Golden Kalash Finial peaking cleanly at y = h
  const kalashBaseY = amalakaY + amalakaH;
  const kR = Math.max(0.018, amalakaR * 0.68);
  const kalashPts = [
    new THREE.Vector2(kR * 0.6, 0),
    new THREE.Vector2(kR, kalashH * 0.28),
    new THREE.Vector2(kR * 0.45, kalashH * 0.55),
    new THREE.Vector2(kR * 0.65, kalashH * 0.68),
    new THREE.Vector2(0.002, kalashH),
  ];
  const kalash = new THREE.Mesh(
    new THREE.LatheGeometry(kalashPts, 16),
    matBrassGold
  );
  kalash.position.set(0, kalashBaseY, 0);
  kalash.castShadow = true;
  g.add(kalash);

  return g;
}

const matSkinTone = new THREE.MeshStandardMaterial({ color: 0xe6b89c, roughness: 0.6 });
const matHairDark = new THREE.MeshStandardMaterial({ color: 0x292524, roughness: 0.78 });
const matPersonTopPrimary = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.72 });
const matPersonTopSecond = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.72 });
const matPersonPants = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.78 });
const matShoes = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55 });

function buildSingleHuman3D(
  bw: number,
  bh: number,
  bd: number,
  pose: 'standing' | 'walking' | 'seated',
  topMat: THREE.Material,
  pantsMat: THREE.Material
): THREE.Group {
  const person = new THREE.Group();
  const bodyDepth = Math.max(0.1, Math.min(bd * 0.45, bw * 0.36));
  const armR = Math.max(0.022, Math.min(bw * 0.082, bd * 0.14));
  const legR = Math.max(0.03, Math.min(bw * 0.11, bd * 0.16));
  const hipX = Math.max(legR * 1.15, bw * 0.145);
  const shoulderX = Math.max(bw * 0.28, bw * 0.36);

  if (pose === 'seated') {
    const seatY = bh * 0.36;
    const upperH = Math.max(0.25, bh - seatY);
    const headR = Math.max(0.04, Math.min(bw * 0.21, upperH * 0.16));
    const neckH = upperH * 0.06;
    const pelvisH = upperH * 0.13;
    const torsoH = Math.max(0.08, upperH - headR * 2 - neckH - pelvisH);

    // Seated pelvis & upright torso
    const hipZ = -bd * 0.14;
    person.add(box(bw * 0.5, pelvisH, bodyDepth, pantsMat, 0, seatY + pelvisH / 2, hipZ));
    person.add(
      box(
        bw * 0.56,
        torsoH,
        bodyDepth,
        topMat,
        0,
        seatY + pelvisH + torsoH / 2,
        hipZ
      )
    );

    // Thighs extending forward (+Z) and shins dropping down to y = 0
    const kneeZ = bd * 0.26;
    const thighLen = Math.max(0.08, kneeZ - hipZ);
    const shoeH = Math.min(0.05, seatY * 0.14);
    const shinLen = Math.max(0.06, seatY - shoeH);
    for (const side of [-1, 1]) {
      const thigh = new THREE.Mesh(
        new THREE.CylinderGeometry(legR * 0.95, legR * 0.85, thighLen, 10),
        pantsMat
      );
      thigh.rotation.x = Math.PI / 2;
      thigh.position.set(side * hipX, seatY, (hipZ + kneeZ) / 2);
      thigh.castShadow = true;
      person.add(thigh);

      const shin = new THREE.Mesh(
        new THREE.CylinderGeometry(legR * 0.82, legR * 0.72, shinLen, 10),
        pantsMat
      );
      shin.position.set(side * hipX, shoeH + shinLen / 2, kneeZ);
      shin.castShadow = true;
      person.add(shin);

      person.add(
        box(
          legR * 1.9,
          shoeH,
          Math.min(bd * 0.26, 0.22),
          matShoes,
          side * hipX,
          shoeH / 2,
          kneeZ + 0.03
        )
      );
    }

    // Relaxed seated arms reaching slightly forward
    const armLen = Math.max(0.1, torsoH * 0.88);
    const shoulderY = seatY + pelvisH + torsoH - armR * 0.6;
    for (const side of [-1, 1]) {
      const arm = new THREE.Mesh(
        new THREE.CylinderGeometry(armR, armR * 0.85, armLen, 10),
        topMat
      );
      arm.rotation.x = -0.55;
      arm.position.set(
        side * shoulderX,
        shoulderY - armLen * 0.36,
        hipZ + armLen * 0.25
      );
      arm.castShadow = true;
      person.add(arm);
    }

    // Neck & Head peaking at exact y = bh
    const neckY = seatY + pelvisH + torsoH + neckH / 2;
    const neck = new THREE.Mesh(
      new THREE.CylinderGeometry(headR * 0.38, headR * 0.44, neckH, 10),
      matSkinTone
    );
    neck.position.set(0, neckY, hipZ);
    person.add(neck);

    const head = new THREE.Mesh(
      new THREE.SphereGeometry(headR, 14, 12),
      matSkinTone
    );
    head.position.set(0, bh - headR, hipZ);
    head.castShadow = true;
    person.add(head);

    const hair = new THREE.Mesh(
      new THREE.SphereGeometry(headR * 1.02, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
      matHairDark
    );
    hair.position.set(0, bh - headR + headR * 0.05, hipZ - headR * 0.04);
    hair.rotation.x = -0.25;
    person.add(hair);

    return person;
  }

  // Standing or Walking pose (feet at y = 0, crown at y = bh)
  const headR = Math.max(0.038, Math.min(bw * 0.21, bh * 0.068));
  const neckH = bh * 0.026;
  const torsoH = bh * 0.31;
  const pelvisH = bh * 0.09;
  const legH = Math.max(0.1, bh - headR * 2 - neckH - torsoH - pelvisH);
  const shoeH = Math.min(0.055, legH * 0.14);
  const limbH = Math.max(0.06, legH - shoeH);
  const shoeLen = Math.min(bd * 0.32, 0.23);

  const strideZ =
    pose === 'walking' ? Math.min(bd * 0.26, legH * 0.3) : 0;

  for (const side of [-1, 1]) {
    const zOffset = side === -1 ? strideZ : -strideZ;
    const legSpan = Math.hypot(limbH, zOffset);
    const legMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(legR, legR * 0.78, legSpan, 10),
      pantsMat
    );
    legMesh.position.set(side * hipX, shoeH + limbH / 2, zOffset / 2);
    if (Math.abs(zOffset) > 0.005) {
      legMesh.rotation.x = -Math.atan2(zOffset, limbH);
    }
    legMesh.castShadow = true;
    person.add(legMesh);

    person.add(
      box(
        legR * 1.9,
        shoeH,
        shoeLen,
        matShoes,
        side * hipX,
        shoeH / 2,
        zOffset + 0.025
      )
    );
  }

  // Pelvis & Torso
  person.add(box(bw * 0.5, pelvisH, bodyDepth * 0.94, pantsMat, 0, legH + pelvisH / 2, 0));
  person.add(box(bw * 0.58, torsoH, bodyDepth, topMat, 0, legH + pelvisH + torsoH / 2, 0));

  // Shoulders & Arms
  const armLen = torsoH * 1.05;
  const shoulderY = legH + pelvisH + torsoH - armR * 0.7;
  for (const side of [-1, 1]) {
    const swing = pose === 'walking' ? side * 0.28 : 0;
    const shoulder = new THREE.Mesh(
      new THREE.SphereGeometry(armR * 1.12, 10, 8),
      topMat
    );
    shoulder.position.set(side * shoulderX, shoulderY, 0);
    person.add(shoulder);

    const arm = new THREE.Mesh(
      new THREE.CylinderGeometry(armR, armR * 0.82, armLen, 10),
      topMat
    );
    arm.rotation.x = swing;
    arm.position.set(
      side * shoulderX,
      shoulderY - Math.cos(swing) * (armLen / 2),
      -Math.sin(swing) * (armLen / 2)
    );
    arm.castShadow = true;
    person.add(arm);

    const hand = new THREE.Mesh(
      new THREE.SphereGeometry(armR * 0.88, 8, 8),
      matSkinTone
    );
    hand.position.set(
      side * shoulderX,
      shoulderY - Math.cos(swing) * armLen,
      -Math.sin(swing) * armLen
    );
    person.add(hand);
  }

  // Neck & Head (top touches exact y = bh)
  const neck = new THREE.Mesh(
    new THREE.CylinderGeometry(headR * 0.38, headR * 0.45, neckH, 10),
    matSkinTone
  );
  neck.position.set(0, legH + pelvisH + torsoH + neckH / 2, 0);
  person.add(neck);

  const head = new THREE.Mesh(
    new THREE.SphereGeometry(headR, 14, 12),
    matSkinTone
  );
  head.position.set(0, bh - headR, 0);
  head.castShadow = true;
  person.add(head);

  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(headR * 1.03, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
    matHairDark
  );
  hair.position.set(0, bh - headR + headR * 0.05, -headR * 0.05);
  hair.rotation.x = -0.25;
  person.add(hair);

  return person;
}

function buildPerson3D(
  item: FurnitureItem,
  w: number,
  h: number,
  d: number,
  customMat: THREE.MeshStandardMaterial | null
): THREE.Group {
  const topMat = customMat ?? matPersonTopPrimary;
  if (item.catalogId === 'person-couple') {
    const group = new THREE.Group();
    const p1 = buildSingleHuman3D(
      w * 0.46,
      h,
      d,
      'standing',
      topMat,
      matPersonPants
    );
    p1.position.x = -w * 0.25;
    const p2 = buildSingleHuman3D(
      w * 0.44,
      h * 0.94,
      d,
      'standing',
      customMat ?? matPersonTopSecond,
      matPersonPants
    );
    p2.position.x = w * 0.25;
    group.add(p1, p2);
    return group;
  }

  const pose: 'standing' | 'walking' | 'seated' =
    item.catalogId === 'person-walking'
      ? 'walking'
      : item.catalogId === 'person-seated'
        ? 'seated'
        : 'standing';
  return buildSingleHuman3D(w, h, d, pose, topMat, matPersonPants);
}

function buildKitchenCabinet3D(
  item: FurnitureItem,
  h: number,
  customMeta: { id: string; swatchHex: string; roughness: number } | null,
  customMat: THREE.MeshStandardMaterial | null
): THREE.Group {
  const g = new THREE.Group();
  const spec = buildKitchenCabinetSpec(item);

  const isStonePick =
    customMeta?.id === 'marble' ||
    customMeta?.id === 'charcoal' ||
    customMeta?.id === 'matte-black';

  const carcassMat =
    customMat && !isStonePick
      ? customMat
      : customMeta?.id === 'charcoal' || customMeta?.id === 'matte-black'
        ? customMat!
        : matFabricWarm;

  const doorMat =
    customMat && customMeta?.id !== 'marble'
      ? customMat
      : new THREE.MeshStandardMaterial({ color: 0xe7dfd3, roughness: 0.65 });

  const counterMat =
    customMeta?.id === 'marble' || customMeta?.id === 'charcoal'
      ? customMat!
      : matStoneTop;

  const toeKickMat = matDarkScreen;
  const sinkBasinMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.32,
    metalness: 0.65,
  });

  const kickH = Math.min(0.1, h * 0.12);
  const topH = Math.min(0.045, h * 0.06);
  const carcassH = Math.max(0.12, h - kickH - topH);
  const overhangM = spec.overhangDepthMm * 0.001;

  // 1. Base Carcass, Recessed Toe-Kick, Countertop Slab & Modular Doors per Arm
  for (const arm of spec.arms) {
    const ax = arm.cx * 0.001;
    const az = arm.cy * 0.001;
    const armW = arm.sizeX * 0.001;
    const armD = arm.sizeY * 0.001;
    const fx = arm.frontFaceDir.x;
    const fz = arm.frontFaceDir.y;
    const bx = arm.wallBackDir.x;
    const bz = arm.wallBackDir.y;

    const baseD = spec.isOpenSlab ? Math.max(0.22, armD - overhangM) : armD;
    const baseAz = spec.isOpenSlab ? az - overhangM / 2 : az;

    // Recessed toe-kick plinth along working front
    const kickInset = 0.035;
    g.add(
      box(
        Math.max(0.1, armW - Math.abs(fx) * kickInset),
        kickH,
        Math.max(0.1, baseD - Math.abs(fz) * kickInset),
        toeKickMat,
        ax + bx * (kickInset / 2),
        kickH / 2,
        baseAz + bz * (kickInset / 2)
      )
    );

    // Cabinet carcass box (recessed on seating side for open slabs)
    g.add(box(armW, carcassH, baseD, carcassMat, ax, kickH + carcassH / 2, baseAz));

    // Finished wood/laminate modesty back panel on seating side under overhang
    if (spec.isOpenSlab) {
      g.add(
        box(
          armW * 0.96,
          carcassH * 0.92,
          0.016,
          doorMat,
          ax,
          kickH + carcassH / 2,
          baseAz + baseD / 2 + 0.008
        )
      );
    }

    // Countertop stone slab with subtle working-front overhang (full armD for open slab overhang)
    const overhang = 0.016;
    g.add(
      box(
        armW + Math.abs(fx) * overhang,
        topH,
        armD + (spec.isOpenSlab ? 0 : Math.abs(fz) * overhang),
        counterMat,
        ax + fx * (overhang / 2),
        h - topH / 2,
        az + (spec.isOpenSlab ? 0 : fz * (overhang / 2))
      )
    );

    // Waterfall countertop side cheeks on Kitchen Island Slab
    if (spec.kind === 'island') {
      const cheekT = 0.034;
      for (const side of [-1, 1]) {
        g.add(
          box(
            cheekT,
            h - topH,
            armD,
            counterMat,
            side * (armW / 2 - cheekT / 2),
            (h - topH) / 2,
            az
          )
        );
      }
    }

    // Modular shutter doors, top drawers & brushed steel bar handles along exposed front
    const expStartM = arm.exposedStartOffset * 0.001;
    const expEndM = arm.exposedEndOffset * 0.001;
    const expLenM = expEndM - expStartM;
    if (expLenM >= 0.24) {
      const doorCount = Math.max(1, Math.round(expLenM / 0.52));
      const modW = expLenM / doorCount;
      const panelW = Math.max(0.12, modW - 0.016);
      const drawerH = Math.min(0.14, carcassH * 0.22);
      const lowerH = Math.max(0.08, carcassH - drawerH - 0.025);
      const armRotY = -Math.atan2(bx, -bz);

      for (let i = 0; i < doorCount; i++) {
        const off = expStartM + modW * (i + 0.5);
        const mx =
          ax +
          arm.alongDir.x * off +
          fx * ((arm.counterDepth * 0.001) / 2 + 0.008);
        const mz =
          az +
          arm.alongDir.y * off +
          fz * ((arm.counterDepth * 0.001) / 2 + 0.008);

        const dg = new THREE.Group();
        dg.position.set(mx, 0, mz);
        dg.rotation.y = armRotY;

        if (carcassH >= 0.38) {
          const drawerY = kickH + lowerH + 0.015 + drawerH / 2;
          dg.add(box(panelW, drawerH, 0.016, doorMat, 0, drawerY, 0));
          dg.add(
            box(
              Math.min(0.16, panelW * 0.36),
              0.012,
              0.018,
              matMetal,
              0,
              drawerY,
              0.012
            )
          );
          const shutterY = kickH + 0.006 + lowerH / 2;
          dg.add(box(panelW, lowerH, 0.016, doorMat, 0, shutterY, 0));
          dg.add(
            box(
              0.012,
              Math.min(0.18, lowerH * 0.34),
              0.018,
              matMetal,
              panelW * 0.34,
              shutterY + lowerH * 0.22,
              0.012
            )
          );
        } else {
          dg.add(
            box(
              panelW,
              carcassH * 0.86,
              0.016,
              doorMat,
              0,
              kickH + carcassH / 2,
              0
            )
          );
        }
        g.add(dg);
      }
    }
  }

  // 2. Countertop Backsplash Upstands along Wall Back Edges
  const splashH = 0.08;
  const splashT = 0.022;
  for (const edge of spec.backWallEdges) {
    const ax = edge.a.x * 0.001;
    const az = edge.a.y * 0.001;
    const bx = edge.b.x * 0.001;
    const bz = edge.b.y * 0.001;
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.1) continue;
    const mx = (ax + bx) / 2 + edge.inwardDir.x * (splashT / 2);
    const mz = (az + bz) / 2 + edge.inwardDir.y * (splashT / 2);
    const horiz = Math.abs(bx - ax) >= Math.abs(bz - az);
    g.add(
      box(
        horiz ? len : splashT,
        splashH,
        horiz ? splashT : len,
        counterMat,
        mx,
        h + splashH / 2,
        mz
      )
    );
  }

  // 3. Detailed 3D Single or Double Sink + Drainboard + Swivel Gooseneck Faucet
  if (spec.sink) {
    const sk = spec.sink;
    const sw = sk.widthMm * 0.001;
    const sd = sk.depthMm * 0.001;
    const sg = new THREE.Group();
    sg.position.set(sk.cx * 0.001, h, sk.cy * 0.001);
    sg.rotation.y = -(sk.rotDeg * Math.PI) / 180;

    // Stainless sink deck rim
    sg.add(box(sw, 0.012, sd, matMetal, 0, 0.006, 0));

    const hasDrainboard =
      sk.type === 'double' ? sk.widthMm >= 740 : sk.widthMm >= 490;
    const dbRatio = hasDrainboard ? 0.28 : 0;
    const bowlAreaW = sw * (1 - dbRatio);
    const bowlCenterX = hasDrainboard
      ? -sk.drainboardSide * (sw * dbRatio * 0.5)
      : 0;
    const padX = Math.max(0.02, sw * 0.045);
    const padZ = Math.max(0.025, sd * 0.15);

    if (sk.type === 'double') {
      const gap = Math.max(0.022, bowlAreaW * 0.06);
      const innerW = Math.max(0.12, bowlAreaW - padX * 2 - gap);
      const b1W = innerW * 0.52;
      const b2W = innerW * 0.48;
      const bD = Math.max(0.1, sd - padZ * 2);
      const leftEdge = bowlCenterX - bowlAreaW / 2 + padX;
      const firstIsLarger = sk.drainboardSide > 0;
      const wL = firstIsLarger ? b1W : b2W;
      const wR = firstIsLarger ? b2W : b1W;
      const xL = leftEdge + wL / 2;
      const xR = leftEdge + wL + gap + wR / 2;

      for (const [bx, bw] of [
        [xL, wL],
        [xR, wR],
      ] as Array<[number, number]>) {
        sg.add(box(bw, 0.008, bD, sinkBasinMat, bx, 0.011, 0.015));
        const drain = new THREE.Mesh(
          new THREE.CylinderGeometry(0.024, 0.024, 0.006, 14),
          matMetal
        );
        drain.position.set(bx, 0.016, 0.015);
        sg.add(drain);
      }
    } else {
      const bw = Math.max(0.12, bowlAreaW - padX * 2);
      const bD = Math.max(0.1, sd - padZ * 2);
      sg.add(box(bw, 0.008, bD, sinkBasinMat, bowlCenterX, 0.011, 0.015));
      const drain = new THREE.Mesh(
        new THREE.CylinderGeometry(0.026, 0.026, 0.006, 14),
        matMetal
      );
      drain.position.set(bowlCenterX, 0.016, 0.015);
      sg.add(drain);
    }

    // Fluted drainboard ribs
    if (hasDrainboard) {
      const dbCenterX = sk.drainboardSide * (sw * (0.5 - dbRatio * 0.5));
      const ribW = sw * dbRatio * 0.72;
      for (let r = 0; r < 4; r++) {
        const rz = -sd * 0.25 + (r * sd * 0.5) / 3;
        sg.add(box(ribW, 0.004, 0.008, matStoneTop, dbCenterX, 0.014, rz));
      }
    }

    // Swivel gooseneck chrome faucet anchored behind bowls
    const tapZ = -sd * 0.36;
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.02, 0.22, 12),
      matMetal
    );
    stem.position.set(bowlCenterX, 0.11, tapZ);
    stem.castShadow = true;
    sg.add(stem);

    const spout = new THREE.Mesh(
      new THREE.CylinderGeometry(0.011, 0.011, 0.14, 10),
      matMetal
    );
    spout.rotation.x = Math.PI / 2;
    spout.position.set(bowlCenterX, 0.21, tapZ + 0.065);
    spout.castShadow = true;
    sg.add(spout);

    const tip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.01, 0.04, 10),
      matMetal
    );
    tip.position.set(bowlCenterX, 0.19, tapZ + 0.13);
    sg.add(tip);

    g.add(sg);
  }

  // 4. Optional Integrated 4-Burner Glass Cooktop / Hob
  if (spec.hob) {
    const hb = spec.hob;
    const hw = hb.widthMm * 0.001;
    const hd = hb.depthMm * 0.001;
    const hg = new THREE.Group();
    hg.position.set(hb.cx * 0.001, h, hb.cy * 0.001);
    hg.rotation.y = -(hb.rotDeg * Math.PI) / 180;

    hg.add(box(hw, 0.016, hd, matDarkScreen, 0, 0.008, 0));
    const burnerCoords: Array<[number, number, number]> = [
      [-hw * 0.24, -hd * 0.2, 0.068],
      [hw * 0.24, -hd * 0.2, 0.078],
      [-hw * 0.24, hd * 0.18, 0.082],
      [hw * 0.24, hd * 0.18, 0.062],
    ];
    for (const [bx, bz, r] of burnerCoords) {
      const burner = new THREE.Mesh(
        new THREE.CylinderGeometry(r, r * 1.1, 0.012, 16),
        matMetal
      );
      burner.position.set(bx, 0.02, bz);
      hg.add(burner);
    }
    // Front rotary control knobs
    for (let k = 0; k < 4; k++) {
      const kx = -hw * 0.3 + (k * hw * 0.6) / 3;
      const knob = new THREE.Mesh(
        new THREE.CylinderGeometry(0.015, 0.015, 0.014, 10),
        matMetal
      );
      knob.position.set(kx, 0.022, hd * 0.42);
      hg.add(knob);
    }
    g.add(hg);
  }

  // 5. Optional Overhead Wall Cabinets + Chimney Hood above Hob
  if (spec.upperCabinets) {
    const upY0 = Math.max(h + 0.52, 1.42);
    const upH = 0.68;
    const upY = upY0 + upH / 2;
    const upD = Math.min(0.35, spec.counterDepthMm * 0.001 * 0.56);

    const addUpperSegment = (
      arm: (typeof spec.arms)[number],
      segStartOff: number,
      segEndOff: number
    ) => {
      const segLen = segEndOff - segStartOff;
      if (segLen < 0.18) return;
      const midOff = (segStartOff + segEndOff) / 2;
      const cxM =
        arm.cx * 0.001 +
        arm.alongDir.x * midOff +
        arm.wallBackDir.x * ((arm.counterDepth * 0.001 - upD) / 2);
      const czM =
        arm.cy * 0.001 +
        arm.alongDir.y * midOff +
        arm.wallBackDir.y * ((arm.counterDepth * 0.001 - upD) / 2);

      const bx = arm.wallBackDir.x;
      const bz = arm.wallBackDir.y;
      const ug = new THREE.Group();
      ug.position.set(cxM, upY, czM);
      ug.rotation.y = -Math.atan2(bx, -bz);

      ug.add(box(segLen, upH, upD, doorMat, 0, 0, 0));
      const uDoors = Math.max(1, Math.round(segLen / 0.52));
      const uModW = segLen / uDoors;
      for (let i = 0; i < uDoors; i++) {
        const dx = -segLen / 2 + uModW * (i + 0.5);
        ug.add(box(uModW - 0.015, upH - 0.02, 0.014, doorMat, dx, 0, upD / 2 + 0.007));
        ug.add(
          box(
            0.012,
            Math.min(0.18, upH * 0.3),
            0.014,
            matMetal,
            dx + (uModW - 0.015) * 0.35,
            -upH * 0.25,
            upD / 2 + 0.018
          )
        );
      }
      g.add(ug);
    };

    for (const arm of spec.arms) {
      const halfRun = (arm.runLen * 0.001) / 2;
      // Trim corner junction on wings by upD so upper wall cabinets meet without intersecting
      const segMin = -halfRun;
      const segMax = arm.id === 'main' ? halfRun : halfRun - upD;

      if (spec.hob && spec.hob.armId === arm.id) {
        const hb = spec.hob;
        const hobAlong =
          (hb.cx * 0.001 - arm.cx * 0.001) * arm.alongDir.x +
          (hb.cy * 0.001 - arm.cy * 0.001) * arm.alongDir.y;
        const gapHalf = (hb.widthMm * 0.001 + 0.1) / 2;
        addUpperSegment(arm, segMin, Math.min(segMax, hobAlong - gapHalf));
        addUpperSegment(arm, Math.max(segMin, hobAlong + gapHalf), segMax);
      } else {
        addUpperSegment(arm, segMin, segMax);
      }
    }

    if (spec.hob) {
      const hb = spec.hob;
      const hw = hb.widthMm * 0.001;
      const hood = new THREE.Group();
      hood.position.set(hb.cx * 0.001, upY0, hb.cy * 0.001);
      hood.rotation.y = -(hb.rotDeg * Math.PI) / 180;
      hood.add(box(hw + 0.08, 0.08, 0.44, matMetal, 0, 0.04, 0));
      hood.add(box(0.24, upH - 0.08, 0.22, matMetal, 0, 0.08 + (upH - 0.08) / 2, -0.08));
      g.add(hood);
    }
  }

  // 5b. Two-Tier Raised Serving Ledge & Bar Stools for Open Kitchen Slabs / Islands
  if (spec.isOpenSlab) {
    const slabW = spec.widthMm * 0.001;
    const slabD = spec.depthMm * 0.001;

    if (spec.raisedLedge) {
      const riserH = 0.14;
      const barD = Math.min(0.32, Math.max(0.22, overhangM + 0.08));
      const barZ = slabD / 2 - barD / 2 + 0.02;
      const riserZ = slabD / 2 - Math.max(0.08, overhangM * 0.65);

      g.add(
        box(
          slabW * 0.94,
          riserH,
          0.028,
          doorMat,
          0,
          h + riserH / 2,
          riserZ
        )
      );

      const postCount = Math.max(2, Math.min(4, Math.round(slabW / 0.85) + 1));
      for (let i = 0; i < postCount; i++) {
        const px =
          postCount === 1
            ? 0
            : -slabW * 0.42 + (slabW * 0.84 * i) / (postCount - 1);
        const post = new THREE.Mesh(
          new THREE.CylinderGeometry(0.016, 0.016, riserH + 0.01, 10),
          matMetal
        );
        post.position.set(px, h + riserH / 2, barZ - barD * 0.25);
        g.add(post);
      }

      g.add(
        box(
          slabW + 0.02,
          0.036,
          barD,
          counterMat,
          0,
          h + riserH + 0.018,
          barZ
        )
      );
    }

    if (spec.stools.length > 0) {
      const stoolTopY = spec.raisedLedge
        ? Math.min(h + 0.14 - 0.25, 0.78)
        : Math.max(0.45, h - 0.26);
      for (const stool of spec.stools) {
        const sx = stool.cx * 0.001;
        const sz = stool.cy * 0.001;
        const sr = stool.radiusMm * 0.001;

        const baseDisc = new THREE.Mesh(
          new THREE.CylinderGeometry(sr * 0.92, sr * 0.98, 0.014, 16),
          matMetal
        );
        baseDisc.position.set(sx, 0.007, sz);
        baseDisc.receiveShadow = true;
        g.add(baseDisc);

        const col = new THREE.Mesh(
          new THREE.CylinderGeometry(0.022, 0.026, stoolTopY - 0.04, 12),
          matMetal
        );
        col.position.set(sx, 0.014 + (stoolTopY - 0.04) / 2, sz);
        col.castShadow = true;
        g.add(col);

        const footRing = new THREE.Mesh(
          new THREE.CylinderGeometry(sr * 0.72, sr * 0.72, 0.012, 16),
          matMetal
        );
        footRing.position.set(sx, Math.min(0.25, stoolTopY * 0.36), sz);
        g.add(footRing);

        const seat = new THREE.Mesh(
          new THREE.CylinderGeometry(sr, sr * 0.94, 0.055, 18),
          matFabricSlate
        );
        seat.position.set(sx, stoolTopY - 0.027, sz);
        seat.castShadow = true;
        g.add(seat);

        // Low back lip on seating outer edge (+Z)
        g.add(
          box(
            sr * 1.25,
            0.09,
            0.032,
            matWoodDark,
            sx,
            stoolTopY + 0.04,
            sz + sr * 0.78
          )
        );
      }
    }
  }

  return g;
}

/**
 * Builds a detailed procedural multi-part 3D furniture group sized exactly to item dims (in meters).
 */
export function buildFurnitureMesh3D(item: FurnitureItem): THREE.Group {
  const g = new THREE.Group();
  const w = Math.max(0.2, item.widthMm * 0.001);
  const h = Math.max(0.2, Math.min(item.heightMm * 0.001, 6.0));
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

  const id = item.catalogId;

  if (isKitchenCabinetItem(item)) {
    return buildKitchenCabinet3D(item, h, customMeta ?? null, customMat);
  }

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

  if (id.startsWith('puja-temple')) {
    return buildPujaTemple3D(item, w, h, d, customMat);
  }

  if (id.startsWith('person-')) {
    return buildPerson3D(item, w, h, d, customMat);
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
