import type {
  FloorLevel,
  FloorPlanProject,
  FurnitureItem,
  MepItem,
  MepRunType,
  Opening,
  Point2D,
  RoomZone,
  WallSegment,
} from '../types/floorplan.ts';
import {
  add,
  angleDeg,
  dist,
  dot,
  getCompassMapping,
  getMiteredWallPolygons,
  getWallOffsets,
  lerp,
  normalize,
  perpCW,
  scale,
  sub,
} from '../core/geometry.ts';
import { analyzeProjectInsights } from '../core/insights.ts';
import {
  resolveFloorStairAssemblies,
  type ResolvedStairAssembly,
} from '../core/stairs.ts';
import {
  buildKitchenCabinetSpec,
  isKitchenCabinetItem,
} from '../core/kitchenCabinets.ts';
import { computeSolarVector, formatSunHour } from '../core/sunlight.ts';
import {
  formatArea,
  formatLength,
  getAdaptiveGridStepMm,
} from '../core/units.ts';
import type { CameraState } from '../store/studioStore.ts';
import {
  findAxisWallClearances,
  type SnapResult,
} from '../core/wallOps.ts';

export interface RenderOverlayState {
  selectedWallId?: string | null;
  selectedOpeningId?: string | null;
  selectedFurnitureId?: string | null;
  selectedRoomId?: string | null;
  selectedPillarId?: string | null;
  selectedMepId?: string | null;
  selectedMepRunId?: string | null;
  hoveredWallId?: string | null;
  hoveredOpeningId?: string | null;

  gridEnabled?: boolean;
  dimensionsEnabled?: boolean;
  showVastuGrid?: boolean;
  showMepLayer?: boolean;
  showBelowGhost?: boolean;
  belowFloor?: FloorLevel | null;
  nbcHighlightRoomIds?: string[];
  climateOverlay?: {
    rooms: Array<{ roomId: string; thermalLevel: 'cool' | 'comfortable' | 'warm' | 'hot' }>;
    airflowPaths: Array<{ from: Point2D; to: Point2D }>;
  } | null;

  underlayImage?: HTMLImageElement | null;
  calibrateStart?: Point2D | null;
  calibrateEnd?: Point2D | null;

  // Live drawing previews
  wallDraftStart?: Point2D | null;
  wallDraftEnd?: Point2D | null;
  wallDraftThicknessMm?: number;
  wallDraftRole?: 'boundary' | 'interior' | 'divider';
  snapResult?: SnapResult | null;
  activePointerWorld?: Point2D | null;
  showWallClearances?: boolean;
  draggingWallId?: string | null;

  shapeGhostWalls?: WallSegment[] | null;
  shapeGhostLabel?: string | null;

  openingGhost?: {
    wall: WallSegment;
    offsetRatio: number;
    opening: Omit<Opening, 'id'>;
    valid: boolean;
  } | null;

  measureStart?: Point2D | null;
  measureEnd?: Point2D | null;

  mepDraftRunStart?: Point2D | null;
  mepDraftRunEnd?: Point2D | null;
  mepDraftRunType?: MepRunType;

  showSwapHandle?: boolean;
  swapPickSourceRoomId?: string | null;
  hoveredRoomId?: string | null;
  openingDragState?: {
    opening: Opening;
    hostWall: WallSegment | null;
    tooShortWall: WallSegment | null;
    pointerWorld: Point2D;
    snappedToMidpoint: boolean;
  } | null;
  roomSwapOverlay?: {
    sourceRoomId: string;
    targetRoomId: string | null;
    pointerWorld: Point2D;
    sourcePreviewItems?: FurnitureItem[];
    targetPreviewItems?: FurnitureItem[];
  } | null;

  backgroundHex?: string;
}

export function getRoomSwapHandleBoxPx(
  room: RoomZone,
  cam: CameraState
): { x: number; y: number; w: number; h: number } | null {
  const z = cam.zoomPxPerMm;
  const scrW = room.widthMm * z;
  const scrH = room.heightMm * z;
  if (scrW < 42 || scrH < 32) return null;
  const c = worldToScreen(room.center, cam);
  const compact = scrW < 68 || scrH < 46;
  const offsetY = compact ? -20 : -31;
  const w = compact ? 68 : 96;
  const h = 19;
  return { x: c.x - w / 2, y: c.y + offsetY - h / 2, w, h };
}

export function worldToScreen(pt: Point2D, cam: CameraState): Point2D {
  return {
    x: cam.panX + pt.x * cam.zoomPxPerMm,
    y: cam.panY + pt.y * cam.zoomPxPerMm,
  };
}

export function screenToWorld(px: Point2D, cam: CameraState): Point2D {
  return {
    x: (px.x - cam.panX) / cam.zoomPxPerMm,
    y: (px.y - cam.panY) / cam.zoomPxPerMm,
  };
}

export function renderFloorPlan2D(
  ctx: CanvasRenderingContext2D,
  widthPx: number,
  heightPx: number,
  project: FloorPlanProject,
  cam: CameraState,
  overlay: RenderOverlayState = {}
): void {
  const { config, walls, openings, rooms, furniture } = project;
  const z = cam.zoomPxPerMm;
  const bg = overlay.backgroundHex ?? '#F8FAFC';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, widthPx, heightPx);

  // 1. Adaptive Grid
  if (overlay.gridEnabled !== false) {
    const { minorMm, majorMm } = getAdaptiveGridStepMm(config.unit, z);
    const minorPx = minorMm * z;
    const majorPx = majorMm * z;

    if (minorPx >= 8) {
      ctx.strokeStyle = '#EEF2F6';
      ctx.lineWidth = 1;
      const sx = ((cam.panX % minorPx) + minorPx) % minorPx;
      const sy = ((cam.panY % minorPx) + minorPx) % minorPx;
      ctx.beginPath();
      for (let x = sx; x < widthPx; x += minorPx) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, heightPx);
      }
      for (let y = sy; y < heightPx; y += minorPx) {
        ctx.moveTo(0, y);
        ctx.lineTo(widthPx, y);
      }
      ctx.stroke();
    }

    if (majorPx >= 20) {
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1;
      const sx = ((cam.panX % majorPx) + majorPx) % majorPx;
      const sy = ((cam.panY % majorPx) + majorPx) % majorPx;
      ctx.beginPath();
      for (let x = sx; x < widthPx; x += majorPx) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, heightPx);
      }
      for (let y = sy; y < heightPx; y += majorPx) {
        ctx.moveTo(0, y);
        ctx.lineTo(widthPx, y);
      }
      ctx.stroke();
    }
  }

  const compass = getCompassMapping(config.facing, config.orientationMode);
  const sunHour = config.sunHour ?? 9.5;
  const solar = computeSolarVector(
    config.facing,
    config.orientationMode,
    sunHour
  );

  // 2. Sunlight orientation arcs + live active solar orb outside plot footprint
  if (config.showSunlight) {
    const centerWorld = {
      x: config.breadthMm / 2,
      y: config.lengthMm / 2,
    };
    const centerScr = worldToScreen(centerWorld, cam);
    const radiusPx =
      Math.max(config.breadthMm, config.lengthMm) * z * 0.5 + 52;

    const suns: Array<{
      dir: 'east' | 'south' | 'west';
      label: string;
      rgba: string;
    }> = [
      { dir: 'east', label: 'AM Sun (East)', rgba: 'rgba(245, 158, 11, 0.14)' },
      { dir: 'south', label: 'Noon Sun (South)', rgba: 'rgba(251, 191, 36, 0.12)' },
      { dir: 'west', label: 'PM Sun (West)', rgba: 'rgba(249, 115, 22, 0.12)' },
    ];

    for (const sun of suns) {
      const vec = compass.directionVectors[sun.dir];
      const sx = centerScr.x + vec.x * radiusPx;
      const sy = centerScr.y + vec.y * radiusPx;
      const grad = ctx.createRadialGradient(sx, sy, 4, sx, sy, 48);
      grad.addColorStop(0, sun.rgba);
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(sx, sy, 48, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#B45309';
      ctx.font = '600 10px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`☀ ${sun.label}`, sx, sy);
    }

    // Active Live Sun Orb at current sunHour
    const orbX = centerScr.x + solar.toSun2D.x * (radiusPx + 18);
    const orbY = centerScr.y + solar.toSun2D.y * (radiusPx + 18);
    const orbGrad = ctx.createRadialGradient(orbX, orbY, 2, orbX, orbY, 30);
    orbGrad.addColorStop(0, 'rgba(245, 158, 11, 0.95)');
    orbGrad.addColorStop(0.45, 'rgba(251, 191, 36, 0.35)');
    orbGrad.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.fillStyle = orbGrad;
    ctx.beginPath();
    ctx.arc(orbX, orbY, 30, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.arc(orbX, orbY, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#92400E';
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(formatSunHour(sunHour), orbX, orbY + 17);
  }

  // 3. Plot background sheet & Front road strip
  const pTL = worldToScreen({ x: 0, y: 0 }, cam);
  const pBR = worldToScreen({ x: config.breadthMm, y: config.lengthMm }, cam);

  ctx.save();
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(pTL.x, pTL.y, pBR.x - pTL.x, pBR.y - pTL.y);
  ctx.restore();

  // 3b. Blueprint / Sketch Underlay Image Layer
  if (
    project.underlay &&
    project.underlay.visible &&
    overlay.underlayImage &&
    overlay.underlayImage.complete
  ) {
    const ul = project.underlay;
    const ulTL = worldToScreen({ x: ul.xMm, y: ul.yMm }, cam);
    ctx.save();
    ctx.globalAlpha = Math.max(0.05, Math.min(1, ul.opacity));
    ctx.drawImage(
      overlay.underlayImage,
      ulTL.x,
      ulTL.y,
      ul.widthMm * z,
      ul.heightMm * z
    );
    ctx.restore();
  }

  // Front road marker
  ctx.save();
  const roadW = 20;
  ctx.fillStyle = '#EFF6FF';
  ctx.strokeStyle = '#93C5FD';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  const fe = compass.frontEdge;
  if (fe === 'bottom') {
    ctx.fillRect(pTL.x, pBR.y + 10, pBR.x - pTL.x, roadW);
    ctx.strokeRect(pTL.x, pBR.y + 10, pBR.x - pTL.x, roadW);
    ctx.fillStyle = '#1D4ED8';
    ctx.font = '700 10px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      `FRONT ROAD · ${config.facing.toUpperCase()} FACING`,
      (pTL.x + pBR.x) / 2,
      pBR.y + 10 + roadW / 2
    );
  } else if (fe === 'top') {
    ctx.fillRect(pTL.x, pTL.y - 10 - roadW, pBR.x - pTL.x, roadW);
    ctx.strokeRect(pTL.x, pTL.y - 10 - roadW, pBR.x - pTL.x, roadW);
    ctx.fillStyle = '#1D4ED8';
    ctx.font = '700 10px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      `FRONT ROAD · ${config.facing.toUpperCase()} FACING`,
      (pTL.x + pBR.x) / 2,
      pTL.y - 10 - roadW / 2
    );
  } else if (fe === 'right') {
    ctx.fillRect(pBR.x + 10, pTL.y, roadW, pBR.y - pTL.y);
    ctx.strokeRect(pBR.x + 10, pTL.y, roadW, pBR.y - pTL.y);
    ctx.translate(pBR.x + 10 + roadW / 2, (pTL.y + pBR.y) / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = '#1D4ED8';
    ctx.font = '700 10px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`FRONT · ${config.facing.toUpperCase()}`, 0, 0);
  } else {
    ctx.fillRect(pTL.x - 10 - roadW, pTL.y, roadW, pBR.y - pTL.y);
    ctx.strokeRect(pTL.x - 10 - roadW, pTL.y, roadW, pBR.y - pTL.y);
    ctx.translate(pTL.x - 10 - roadW / 2, (pTL.y + pBR.y) / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = '#1D4ED8';
    ctx.font = '700 10px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`FRONT · ${config.facing.toUpperCase()}`, 0, 0);
  }
  ctx.restore();

  // 4. Detected Room Fills & Labels
  for (const room of rooms) {
    if (room.polygon.length < 3) continue;
    const isSel = overlay.selectedRoomId === room.id;

    ctx.save();
    ctx.fillStyle = isSel ? 'rgba(37, 99, 235, 0.14)' : room.fill;
    ctx.beginPath();
    room.polygon.forEach((pt, idx) => {
      const sp = worldToScreen(pt, cam);
      if (idx === 0) ctx.moveTo(sp.x, sp.y);
      else ctx.lineTo(sp.x, sp.y);
    });
    ctx.closePath();
    ctx.fill();
    if (isSel) {
      ctx.strokeStyle = '#2563EB';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 4b. Ghosted Floor Below (helps align upper-floor walls, pillars, stairs & plumbing shafts)
  if (overlay.showBelowGhost && overlay.belowFloor) {
    drawBelowFloorGhost(ctx, overlay.belowFloor, cam);
  }

  // 4c. 3x3 Vastu Mandala & Quadrant Compliance Grid
  if (overlay.showVastuGrid) {
    drawVastuGridOverlay(ctx, project, cam, compass);
  }

  // 4d. NBC Non-Compliant Highlight & Indian Summer Thermal/Airflow Overlay
  if (overlay.nbcHighlightRoomIds && overlay.nbcHighlightRoomIds.length > 0) {
    const warnSet = new Set(overlay.nbcHighlightRoomIds);
    for (const room of rooms) {
      if (!warnSet.has(room.id) || room.polygon.length < 3) continue;
      ctx.save();
      ctx.fillStyle = 'rgba(225, 29, 72, 0.14)';
      ctx.strokeStyle = '#BE123C';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      room.polygon.forEach((pt, idx) => {
        const sp = worldToScreen(pt, cam);
        if (idx === 0) ctx.moveTo(sp.x, sp.y);
        else ctx.lineTo(sp.x, sp.y);
      });
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      const c = worldToScreen(room.center, cam);
      ctx.fillStyle = '#9F1239';
      ctx.font = 'bold 10px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('NBC REVIEW', c.x, c.y + 24);
      ctx.restore();
    }
  }

  if (overlay.climateOverlay) {
    const levelColor: Record<string, string> = {
      cool: 'rgba(14, 165, 233, 0.14)',
      comfortable: 'rgba(16, 185, 129, 0.11)',
      warm: 'rgba(245, 158, 11, 0.16)',
      hot: 'rgba(239, 68, 68, 0.2)',
    };
    for (const cr of overlay.climateOverlay.rooms) {
      const room = rooms.find((r) => r.id === cr.roomId);
      if (!room || room.polygon.length < 3) continue;
      ctx.save();
      ctx.fillStyle = levelColor[cr.thermalLevel] ?? 'rgba(148,163,184,0.1)';
      ctx.beginPath();
      room.polygon.forEach((pt, idx) => {
        const sp = worldToScreen(pt, cam);
        if (idx === 0) ctx.moveTo(sp.x, sp.y);
        else ctx.lineTo(sp.x, sp.y);
      });
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    for (const path of overlay.climateOverlay.airflowPaths) {
      const p1 = worldToScreen(path.from, cam);
      const p2 = worldToScreen(path.to, cam);
      ctx.save();
      ctx.strokeStyle = '#0284C7';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      ctx.setLineDash([]);
      const ang = Math.atan2(p2.y - p1.y, p2.x - p1.x);
      ctx.fillStyle = '#0284C7';
      ctx.beginPath();
      ctx.moveTo(p2.x, p2.y);
      ctx.lineTo(p2.x - Math.cos(ang - 0.45) * 9, p2.y - Math.sin(ang - 0.45) * 9);
      ctx.lineTo(p2.x - Math.cos(ang + 0.45) * 9, p2.y - Math.sin(ang + 0.45) * 9);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  // 5. Furniture & Joined Staircase Layer (under walls edges cleanly)
  const { assemblies: stairAssemblies, consumedIds: stairIds } =
    resolveFloorStairAssemblies(furniture);
  for (const item of furniture) {
    if (stairIds.has(item.id)) continue;
    drawFurnitureItem2D(
      ctx,
      item,
      cam,
      overlay.selectedFurnitureId === item.id
    );
  }
  for (const asm of stairAssemblies) {
    const isSel =
      Boolean(overlay.selectedFurnitureId) &&
      asm.sourceIds.includes(overlay.selectedFurnitureId!);
    drawStairAssembly2D(
      ctx,
      asm,
      cam,
      isSel,
      overlay.selectedFurnitureId ?? null
    );
  }

  // 5b. Live Sunbeams entering through exterior windows / glass doors
  if (config.showSunlight) {
    const beamLenMm = Math.min(
      4200,
      Math.max(1200, 2200 / Math.tan(solar.altitudeRad))
    );
    const beamDir = scale(solar.toSun2D, -1);

    for (const op of openings) {
      if (!op.type.startsWith('window') && op.type !== 'door-sliding') continue;
      const host = walls.find((w) => w.id === op.wallId);
      if (!host || host.role !== 'boundary') continue;

      const wDir = normalize(sub(host.end, host.start));
      // For clockwise boundary walls, -perpCW points outward
      const outwardN = scale(perpCW(wDir), -1);
      const intensity = dot(outwardN, solar.toSun2D);
      if (intensity <= 0.12) continue;

      const c = lerp(host.start, host.end, op.offsetRatio);
      const pA = add(c, scale(wDir, -op.widthMm / 2));
      const pB = add(c, scale(wDir, op.widthMm / 2));
      const pAEnd = add(pA, scale(beamDir, beamLenMm));
      const pBEnd = add(pB, scale(beamDir, beamLenMm));

      const sA = worldToScreen(pA, cam);
      const sB = worldToScreen(pB, cam);
      const sAE = worldToScreen(pAEnd, cam);
      const sBE = worldToScreen(pBEnd, cam);

      ctx.save();
      const midStart = { x: (sA.x + sB.x) / 2, y: (sA.y + sB.y) / 2 };
      const midEnd = { x: (sAE.x + sBE.x) / 2, y: (sAE.y + sBE.y) / 2 };
      const grad = ctx.createLinearGradient(
        midStart.x,
        midStart.y,
        midEnd.x,
        midEnd.y
      );
      grad.addColorStop(0, `rgba(251, 191, 36, ${(0.34 * intensity).toFixed(2)})`);
      grad.addColorStop(1, 'rgba(251, 191, 36, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(sA.x, sA.y);
      ctx.lineTo(sB.x, sB.y);
      ctx.lineTo(sBE.x, sBE.y);
      ctx.lineTo(sAE.x, sAE.y);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  // 6. Mitered Wall Polygons & Virtual Dividers
  const mitered = getMiteredWallPolygons(walls);
  for (const wall of walls) {
    const isSel = overlay.selectedWallId === wall.id;
    const isHover = overlay.hoveredWallId === wall.id;

    if (wall.role === 'divider') {
      const s0 = worldToScreen(wall.start, cam);
      const s1 = worldToScreen(wall.end, cam);
      ctx.save();
      ctx.strokeStyle = isSel ? '#2563EB' : isHover ? '#0D9488' : '#14B8A6';
      ctx.lineWidth = isSel ? 2.5 : 1.75;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.moveTo(s0.x, s0.y);
      ctx.lineTo(s1.x, s1.y);
      ctx.stroke();
      ctx.restore();
      continue;
    }

    const poly = mitered.get(wall.id);
    if (!poly) continue;

    ctx.save();
    if (isSel) {
      ctx.fillStyle = '#2563EB';
      ctx.strokeStyle = '#1D4ED8';
    } else if (isHover) {
      ctx.fillStyle = wall.role === 'boundary' ? '#334155' : '#64748B';
      ctx.strokeStyle = '#2563EB';
    } else {
      ctx.fillStyle = wall.role === 'boundary' ? '#1E293B' : '#475569';
      ctx.strokeStyle = wall.role === 'boundary' ? '#0F172A' : '#334155';
    }
    ctx.lineWidth = isSel || isHover ? 1.5 : 0.75;

    ctx.beginPath();
    poly.forEach((pt, idx) => {
      const sp = worldToScreen(pt, cam);
      if (idx === 0) ctx.moveTo(sp.x, sp.y);
      else ctx.lineTo(sp.x, sp.y);
    });
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // 6b. Structural Pillars / Columns
  for (const pillar of project.pillars ?? []) {
    const sp = worldToScreen({ x: pillar.x, y: pillar.y }, cam);
    const pw = Math.max(6, pillar.widthMm * z);
    const pd = Math.max(6, pillar.depthMm * z);
    const isSel = overlay.selectedPillarId === pillar.id;

    ctx.save();
    ctx.fillStyle = isSel ? '#2563EB' : '#0F172A';
    ctx.strokeStyle = isSel ? '#93C5FD' : '#334155';
    ctx.lineWidth = isSel ? 2 : 1;

    if (pillar.shape === 'round') {
      ctx.beginPath();
      ctx.ellipse(sp.x, sp.y, pw / 2, pd / 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillRect(sp.x - pw / 2, sp.y - pd / 2, pw, pd);
      ctx.strokeRect(sp.x - pw / 2, sp.y - pd / 2, pw, pd);
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      ctx.moveTo(sp.x - pw / 2, sp.y - pd / 2);
      ctx.lineTo(sp.x + pw / 2, sp.y + pd / 2);
      ctx.moveTo(sp.x + pw / 2, sp.y - pd / 2);
      ctx.lineTo(sp.x - pw / 2, sp.y + pd / 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 7. Cut openings out of host walls & draw architectural door/window symbols
  for (const op of openings) {
    const host = walls.find((w) => w.id === op.wallId);
    if (!host) continue;
    drawOpening2D(
      ctx,
      op,
      host,
      cam,
      overlay.selectedOpeningId === op.id ||
        overlay.hoveredOpeningId === op.id,
      false,
      true,
      overlay.selectedOpeningId === op.id
    );
  }

  if (overlay.openingGhost) {
    drawOpening2D(
      ctx,
      { ...overlay.openingGhost.opening, id: 'ghost' },
      overlay.openingGhost.wall,
      cam,
      false,
      true,
      overlay.openingGhost.valid
    );
  }

  // 8. Room Labels (clipped & halo-backed so adjacent room names and furniture stay legible)
  for (const room of rooms) {
    const scrW = room.widthMm * z;
    const scrH = room.heightMm * z;
    if (scrW < 34 || scrH < 24) continue;

    const c = worldToScreen(room.center, cam);
    const maxTextW = Math.max(24, scrW - 10);
    const compact = scrW < 68 || scrH < 46;

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Soft translucent paper halo behind label
    const boxW = Math.min(maxTextW + 6, compact ? 64 : 112);
    const boxH = compact ? 16 : 38;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.beginPath();
    ctx.roundRect(c.x - boxW / 2, c.y - boxH / 2, boxW, boxH, 4);
    ctx.fill();

    ctx.fillStyle = '#0F172A';
    ctx.font = compact
      ? '700 9.5px "Plus Jakarta Sans", sans-serif'
      : '700 10.5px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(room.name, c.x, compact ? c.y : c.y - 10, maxTextW);

    if (!compact) {
      ctx.fillStyle = '#475569';
      ctx.font = '500 9px "JetBrains Mono", monospace';
      ctx.fillText(
        `${formatLength(room.widthMm, config.unit, {
          showUnit: false,
          feetInches: config.useFeetInches,
        })} × ${formatLength(room.heightMm, config.unit, {
          feetInches: config.useFeetInches,
        })}`,
        c.x,
        c.y + 2,
        maxTextW
      );

      ctx.fillStyle = '#2563EB';
      ctx.font = '600 9px "JetBrains Mono", monospace';
      ctx.fillText(formatArea(room.areaSqMm, config.unit), c.x, c.y + 13, maxTextW);
    }
    ctx.restore();

    if (
      overlay.showSwapHandle &&
      overlay.selectedRoomId === room.id &&
      !overlay.roomSwapOverlay &&
      !overlay.swapPickSourceRoomId
    ) {
      const box = getRoomSwapHandleBoxPx(room, cam);
      if (box) {
        ctx.save();
        ctx.fillStyle = '#2563EB';
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.roundRect(box.x, box.y, box.w, box.h, 9.5);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 9.5px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(
          compact ? '⇄ Swap' : '⇄ Hold & Drag',
          box.x + box.w / 2,
          box.y + box.h / 2 + 0.5
        );
        ctx.restore();
      }
    }
  }

  // 8b. Vastu status badges next to rooms when Vastu grid is toggled on
  if (overlay.showVastuGrid && rooms.length > 0) {
    const insights = analyzeProjectInsights(project);
    for (const ri of insights.rooms) {
      const rm = rooms.find((r) => r.id === ri.roomId);
      if (!rm) continue;
      if (rm.widthMm * z < 48 || rm.heightMm * z < 36) continue;
      const c = worldToScreen(rm.center, cam);
      const badgeColor =
        ri.vastuStatus === 'ideal'
          ? '#059669'
          : ri.vastuStatus === 'warning'
            ? '#D97706'
            : '#475569';
      const prefix =
        ri.vastuStatus === 'ideal'
          ? '✓ '
          : ri.vastuStatus === 'warning'
            ? '! '
            : '';
      drawFloatingPill(
        ctx,
        c.x,
        c.y + 30,
        `${prefix}${ri.compassZone}`,
        badgeColor
      );
    }
  }

  // 9. Dimension Callouts
  if (overlay.dimensionsEnabled !== false) {
    // Overall plot dimensions
    drawDimLine(
      ctx,
      worldToScreen({ x: 0, y: 0 }, cam),
      worldToScreen({ x: config.breadthMm, y: 0 }, cam),
      fe === 'top' ? -44 : -24,
      `B: ${formatLength(config.breadthMm, config.unit, {
        feetInches: config.useFeetInches,
      })}`,
      '#0F172A'
    );
    drawDimLine(
      ctx,
      worldToScreen({ x: 0, y: config.lengthMm }, cam),
      worldToScreen({ x: 0, y: 0 }, cam),
      fe === 'left' ? -44 : -24,
      `L: ${formatLength(config.lengthMm, config.unit, {
        feetInches: config.useFeetInches,
      })}`,
      '#0F172A'
    );

    // Individual interior wall lengths (show cleanly when selected/hovered/drawing, or very long >= 130px)
    for (const w of walls) {
      const isSel = overlay.selectedWallId === w.id;
      const isHov = overlay.hoveredWallId === w.id;
      const activelyDrafting =
        Boolean(overlay.wallDraftStart) || Boolean(overlay.draggingWallId);
      if (w.role === 'boundary' && !isSel) continue;
      if (w.role === 'divider' && !isSel && !isHov && !activelyDrafting) continue;
      const lenMm = dist(w.start, w.end);
      const lenPx = lenMm * z;
      if (!isSel && !isHov && !activelyDrafting && lenPx < 130) continue;
      if (lenPx < 36) continue;

      const s0 = worldToScreen(w.start, cam);
      const s1 = worldToScreen(w.end, cam);
      const dir = normalize(sub(s1, s0));
      const n = perpCW(dir);
      const offsetPx = isSel ? -16 : 0;
      const mx = (s0.x + s1.x) / 2 + n.x * offsetPx;
      const my = (s0.y + s1.y) / 2 + n.y * offsetPx;

      const label = formatLength(lenMm, config.unit, {
        feetInches: config.useFeetInches,
      });

      ctx.save();
      ctx.font = isSel
        ? '600 10px "JetBrains Mono", monospace'
        : '600 8.5px "JetBrains Mono", monospace';
      const tw = ctx.measureText(label).width + 7;
      ctx.fillStyle = isSel ? '#2563EB' : 'rgba(255,255,255,0.88)';
      ctx.strokeStyle = isSel ? '#1D4ED8' : '#CBD5E1';
      ctx.lineWidth = 0.75;
      ctx.fillRect(mx - tw / 2, my - 7, tw, 14);
      ctx.strokeRect(mx - tw / 2, my - 7, tw, 14);
      ctx.fillStyle = isSel ? '#FFFFFF' : '#475569';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, mx, my);
      ctx.restore();
    }
  }

  // 10. Selection handles on selected wall
  if (overlay.selectedWallId) {
    const selWall = walls.find((w) => w.id === overlay.selectedWallId);
    if (selWall && !selWall.locked) {
      for (const pt of [selWall.start, selWall.end]) {
        const sp = worldToScreen(pt, cam);
        ctx.save();
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#2563EB';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  // 11. Shape ghost preview
  if (overlay.shapeGhostWalls && overlay.shapeGhostWalls.length > 0) {
    ctx.save();
    for (const gw of overlay.shapeGhostWalls) {
      const s0 = worldToScreen(gw.start, cam);
      const s1 = worldToScreen(gw.end, cam);
      ctx.strokeStyle = '#2563EB';
      ctx.lineWidth = Math.max(2, gw.thicknessMm * z);
      ctx.globalAlpha = 0.45;
      ctx.beginPath();
      ctx.moveTo(s0.x, s0.y);
      ctx.lineTo(s1.x, s1.y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    if (overlay.shapeGhostLabel) {
      const first = worldToScreen(overlay.shapeGhostWalls[0].start, cam);
      drawFloatingPill(ctx, first.x, first.y - 20, overlay.shapeGhostLabel);
    }
    ctx.restore();
  }

  // 12. Alignment inference & Snap guides
  if (overlay.snapResult) {
    for (const g of overlay.snapResult.guides) {
      const f = worldToScreen(g.from, cam);
      const t = worldToScreen(g.to, cam);
      ctx.save();
      ctx.strokeStyle = '#0EA5E9';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(f.x, f.y);
      ctx.lineTo(t.x, t.y);
      ctx.stroke();
      ctx.restore();
    }

    if (overlay.snapResult.type !== 'none') {
      const sp = worldToScreen(overlay.snapResult.point, cam);
      ctx.save();
      ctx.strokeStyle = '#0EA5E9';
      ctx.fillStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      if (overlay.snapResult.type === 'endpoint') {
        ctx.strokeRect(sp.x - 5, sp.y - 5, 10, 10);
      } else if (overlay.snapResult.type === 'midpoint') {
        ctx.beginPath();
        ctx.moveTo(sp.x, sp.y - 6);
        ctx.lineTo(sp.x + 6, sp.y + 5);
        ctx.lineTo(sp.x - 6, sp.y + 5);
        ctx.closePath();
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // 13. Free-draw live wall rubber-band
  if (overlay.wallDraftStart && overlay.wallDraftEnd) {
    const s0 = worldToScreen(overlay.wallDraftStart, cam);
    const s1 = worldToScreen(overlay.wallDraftEnd, cam);
    const isDiv = overlay.wallDraftRole === 'divider';
    const thickPx = isDiv
      ? 2
      : Math.max(
          2,
          (overlay.wallDraftThicknessMm ?? config.innerWallWidthMm) * z
        );

    ctx.save();
    ctx.strokeStyle = isDiv
      ? '#14B8A6'
      : overlay.wallDraftRole === 'boundary'
        ? 'rgba(30, 41, 59, 0.7)'
        : 'rgba(37, 99, 235, 0.65)';
    ctx.lineWidth = thickPx;
    ctx.lineCap = 'square';
    if (isDiv) ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.moveTo(s0.x, s0.y);
    ctx.lineTo(s1.x, s1.y);
    ctx.stroke();

    if (!isDiv) {
      ctx.strokeStyle = '#1D4ED8';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(s0.x, s0.y);
      ctx.lineTo(s1.x, s1.y);
      ctx.stroke();
    }

    const lenMm = dist(overlay.wallDraftStart, overlay.wallDraftEnd);
    const ang = Math.round(angleDeg(overlay.wallDraftStart, overlay.wallDraftEnd));
    const label = `${formatLength(lenMm, config.unit, {
      feetInches: config.useFeetInches,
    })} · ${ang}°`;
    drawFloatingPill(
      ctx,
      (s0.x + s1.x) / 2,
      (s0.y + s1.y) / 2 - 22,
      label,
      isDiv ? '#0F766E' : '#0F172A'
    );
    ctx.restore();
  }

  // 13b. Live Above / Below / Left / Right Split & Clearance Lengths while drawing walls
  if (overlay.showWallClearances) {
    // A) Split lengths along hovered/target host wall (e.g. hovering on left boundary wall)
    if (overlay.snapResult?.targetWallId) {
      const host = walls.find(
        (w) => w.id === overlay.snapResult!.targetWallId
      );
      if (host) {
        const pt = overlay.snapResult.point;
        const isVert =
          Math.abs(host.end.y - host.start.y) >=
          Math.abs(host.end.x - host.start.x);
        const wDir = normalize(sub(host.end, host.start));
        // For CW boundary walls, perpCW(wDir) points strictly inward into the room!
        const inwardN = perpCW(wDir);
        const bracketShiftPx =
          host.role === 'boundary' ? host.thicknessMm * z + 22 : 22;
        const shiftVec = scale(inwardN, bracketShiftPx);

        if (isVert) {
          const topPt = host.start.y <= host.end.y ? host.start : host.end;
          const botPt = host.start.y <= host.end.y ? host.end : host.start;
          const lenAbove = dist(topPt, pt);
          const lenBelow = dist(pt, botPt);
          if (lenAbove > 30) {
            drawOffsetSpanBracket(
              ctx,
              worldToScreen(topPt, cam),
              worldToScreen(pt, cam),
              shiftVec,
              `↑ ${formatLength(lenAbove, config.unit, {
                feetInches: config.useFeetInches,
              })}`,
              '#0284C7'
            );
          }
          if (lenBelow > 30) {
            drawOffsetSpanBracket(
              ctx,
              worldToScreen(pt, cam),
              worldToScreen(botPt, cam),
              shiftVec,
              `↓ ${formatLength(lenBelow, config.unit, {
                feetInches: config.useFeetInches,
              })}`,
              '#0284C7'
            );
          }
        } else {
          const leftPt = host.start.x <= host.end.x ? host.start : host.end;
          const rightPt = host.start.x <= host.end.x ? host.end : host.start;
          const lenLeft = dist(leftPt, pt);
          const lenRight = dist(pt, rightPt);
          if (lenLeft > 30) {
            drawOffsetSpanBracket(
              ctx,
              worldToScreen(leftPt, cam),
              worldToScreen(pt, cam),
              shiftVec,
              `← ${formatLength(lenLeft, config.unit, {
                feetInches: config.useFeetInches,
              })}`,
              '#0284C7'
            );
          }
          if (lenRight > 30) {
            drawOffsetSpanBracket(
              ctx,
              worldToScreen(pt, cam),
              worldToScreen(rightPt, cam),
              shiftVec,
              `→ ${formatLength(lenRight, config.unit, {
                feetInches: config.useFeetInches,
              })}`,
              '#0284C7'
            );
          }
        }
      }
    }

    // B) Live Above / Below / Left / Right clearance guides from wall midpoint, dragged wall, or pointer
    const draggedWall = overlay.draggingWallId
      ? walls.find((w) => w.id === overlay.draggingWallId)
      : null;
    const spanA = overlay.wallDraftStart ?? draggedWall?.start ?? null;
    const spanB = overlay.wallDraftEnd ?? draggedWall?.end ?? null;

    const probePt =
      spanA && spanB
        ? lerp(spanA, spanB, 0.5)
        : !overlay.snapResult?.targetWallId
          ? overlay.activePointerWorld
          : null;

    if (probePt) {
      const targetWalls = overlay.draggingWallId
        ? walls.filter((w) => w.id !== overlay.draggingWallId)
        : walls;
      const clr = findAxisWallClearances(probePt, targetWalls);
      const isDragging = Boolean(spanA && spanB);
      const dx = isDragging ? Math.abs(spanB!.x - spanA!.x) : 1;
      const dy = isDragging ? Math.abs(spanB!.y - spanA!.y) : 1;

      const showVert = !isDragging || dx >= dy * 0.4;
      const showHoriz = !isDragging || dy >= dx * 0.4;

      if (showVert && clr.up) {
        drawClearanceRay(
          ctx,
          worldToScreen(probePt, cam),
          worldToScreen(clr.up.hitPt, cam),
          `↑ ${formatLength(clr.up.distMm, config.unit, {
            feetInches: config.useFeetInches,
          })}`
        );
      }
      if (showVert && clr.down) {
        drawClearanceRay(
          ctx,
          worldToScreen(probePt, cam),
          worldToScreen(clr.down.hitPt, cam),
          `↓ ${formatLength(clr.down.distMm, config.unit, {
            feetInches: config.useFeetInches,
          })}`
        );
      }
      if (showHoriz && clr.left) {
        drawClearanceRay(
          ctx,
          worldToScreen(probePt, cam),
          worldToScreen(clr.left.hitPt, cam),
          `← ${formatLength(clr.left.distMm, config.unit, {
            feetInches: config.useFeetInches,
          })}`
        );
      }
      if (showHoriz && clr.right) {
        drawClearanceRay(
          ctx,
          worldToScreen(probePt, cam),
          worldToScreen(clr.right.hitPt, cam),
          `→ ${formatLength(clr.right.distMm, config.unit, {
            feetInches: config.useFeetInches,
          })}`
        );
      }
    }
  }

  // 13c. Blueprint 2-Point Calibration Line
  if (overlay.calibrateStart && overlay.calibrateEnd) {
    const c0 = worldToScreen(overlay.calibrateStart, cam);
    const c1 = worldToScreen(overlay.calibrateEnd, cam);
    ctx.save();
    ctx.strokeStyle = '#E11D48';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(c0.x, c0.y);
    ctx.lineTo(c1.x, c1.y);
    ctx.stroke();
    for (const pt of [c0, c1]) {
      ctx.fillStyle = '#E11D48';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 13d. Smart Plumbing & Electrical (MEP) Overlay
  if (overlay.showMepLayer) {
    drawMepOverlay(ctx, project, cam, overlay);
  }

  // 14. Measure / Tape tool line
  if (overlay.measureStart && overlay.measureEnd) {
    const m0 = worldToScreen(overlay.measureStart, cam);
    const m1 = worldToScreen(overlay.measureEnd, cam);
    ctx.save();
    ctx.strokeStyle = '#D97706';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(m0.x, m0.y);
    ctx.lineTo(m1.x, m1.y);
    ctx.stroke();

    const lenMm = dist(overlay.measureStart, overlay.measureEnd);
    drawFloatingPill(
      ctx,
      (m0.x + m1.x) / 2,
      (m0.y + m1.y) / 2 - 18,
      formatLength(lenMm, config.unit, { feetInches: config.useFeetInches }),
      '#D97706'
    );
    ctx.restore();
  }

  // 14b. Live Opening Drag Overlay & Wall-Clearance Dimensions
  if (overlay.openingDragState) {
    drawOpeningDragOverlay(
      ctx,
      project,
      cam,
      mitered,
      overlay.openingDragState
    );
  }

  // 14c. Live Room Swap Drag Overlay & Target Pick Overlay
  if (overlay.roomSwapOverlay) {
    drawRoomSwapDragOverlay(ctx, project, cam, overlay.roomSwapOverlay);
  } else if (overlay.swapPickSourceRoomId) {
    drawRoomSwapPickOverlay(
      ctx,
      project,
      cam,
      overlay.swapPickSourceRoomId,
      overlay.hoveredRoomId ?? null
    );
  }

  // 15. Rotating Compass Rose HUD (Top-Right)
  drawCompassRose(ctx, widthPx - 40, 40, compass.northAngleDeg);
}

function drawDimLine(
  ctx: CanvasRenderingContext2D,
  p1: Point2D,
  p2: Point2D,
  normalOffsetPx: number,
  label: string,
  color: string
): void {
  const d = dist(p1, p2);
  if (d < 30) return;
  const dir = normalize(sub(p2, p1));
  const n = perpCW(dir);
  const a = add(p1, scale(n, normalOffsetPx));
  const b = add(p2, scale(n, normalOffsetPx));

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  // Ticks
  ctx.moveTo(a.x - n.x * 4, a.y - n.y * 4);
  ctx.lineTo(a.x + n.x * 4, a.y + n.y * 4);
  ctx.moveTo(b.x - n.x * 4, b.y - n.y * 4);
  ctx.lineTo(b.x + n.x * 4, b.y + n.y * 4);
  ctx.stroke();

  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  ctx.font = '600 11px "JetBrains Mono", monospace';
  const tw = ctx.measureText(label).width + 10;
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(mx - tw / 2, my - 9, tw, 18);
  ctx.strokeStyle = '#CBD5E1';
  ctx.strokeRect(mx - tw / 2, my - 9, tw, 18);
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, mx, my);
  ctx.restore();
}

function drawFloatingPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  bgColor = '#0F172A'
): void {
  ctx.save();
  ctx.font = '600 11px "JetBrains Mono", monospace';
  const w = ctx.measureText(text).width + 14;
  ctx.fillStyle = bgColor;
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - 11, w, 22, 6);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
  ctx.restore();
}

function drawOffsetSpanBracket(
  ctx: CanvasRenderingContext2D,
  p1: Point2D,
  p2: Point2D,
  shiftPx: Point2D,
  label: string,
  color: string
): void {
  if (dist(p1, p2) < 26) return;
  const a = add(p1, shiftPx);
  const b = add(p2, shiftPx);
  const dir = normalize(sub(b, a));
  const n = perpCW(dir);

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.25;
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.moveTo(a.x - n.x * 4, a.y - n.y * 4);
  ctx.lineTo(a.x + n.x * 4, a.y + n.y * 4);
  ctx.moveTo(b.x - n.x * 4, b.y - n.y * 4);
  ctx.lineTo(b.x + n.x * 4, b.y + n.y * 4);
  ctx.stroke();

  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  ctx.font = '600 10px "JetBrains Mono", monospace';
  const tw = ctx.measureText(label).width + 10;
  ctx.fillStyle = '#EFF6FF';
  ctx.strokeStyle = '#7DD3FC';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(mx - tw / 2, my - 9, tw, 18, 4);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, mx, my);
  ctx.restore();
}

function drawClearanceRay(
  ctx: CanvasRenderingContext2D,
  fromScr: Point2D,
  toScr: Point2D,
  label: string
): void {
  if (dist(fromScr, toScr) < 28) return;
  ctx.save();
  ctx.strokeStyle = '#0284C7';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(fromScr.x, fromScr.y);
  ctx.lineTo(toScr.x, toScr.y);
  ctx.stroke();

  const mx = (fromScr.x + toScr.x) / 2;
  const my = (fromScr.y + toScr.y) / 2;
  ctx.font = '600 10px "JetBrains Mono", monospace';
  const tw = ctx.measureText(label).width + 10;
  ctx.fillStyle = 'rgba(240, 249, 255, 0.96)';
  ctx.strokeStyle = '#38BDF8';
  ctx.lineWidth = 0.9;
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.roundRect(mx - tw / 2, my - 8.5, tw, 17, 4);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#0369A1';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, mx, my);
  ctx.restore();
}

function drawCompassRose(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  northDeg: number
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, 24, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.rotate((northDeg * Math.PI) / 180);
  ctx.fillStyle = '#DC2626';
  ctx.beginPath();
  ctx.moveTo(0, -16);
  ctx.lineTo(5, 0);
  ctx.lineTo(-5, 0);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#94A3B8';
  ctx.beginPath();
  ctx.moveTo(0, 16);
  ctx.lineTo(5, 0);
  ctx.lineTo(-5, 0);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#DC2626';
  ctx.font = '700 9px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('N', 0, -20);
  ctx.restore();
}

function drawOpening2D(
  ctx: CanvasRenderingContext2D,
  op: Opening,
  host: WallSegment,
  cam: CameraState,
  selected: boolean,
  isGhost: boolean,
  valid = true,
  showGrabHandle = false
): void {
  const z = cam.zoomPxPerMm;
  const wallLen = dist(host.start, host.end);
  if (wallLen < 50) return;

  const dir = normalize(sub(host.end, host.start));
  const n = perpCW(dir);
  const { leftOffset, rightOffset } = getWallOffsets(
    host.thicknessMm,
    host.alignment
  );
  const centerOffset = (leftOffset + rightOffset) / 2;

  const centerWorld = add(
    lerp(host.start, host.end, op.offsetRatio),
    scale(n, centerOffset)
  );
  const scrCenter = worldToScreen(centerWorld, cam);
  const wallAngleRad = Math.atan2(dir.y, dir.x);
  const wPx = op.widthMm * z;
  const tPx = host.thicknessMm * z;

  ctx.save();
  ctx.translate(scrCenter.x, scrCenter.y);
  ctx.rotate(wallAngleRad);
  if (isGhost) ctx.globalAlpha = 0.7;

  // Punch crisp gap out of host wall
  ctx.fillStyle = isGhost ? (valid ? '#DBEAFE' : '#FEE2E2') : '#FFFFFF';
  ctx.fillRect(-wPx / 2, -tPx / 2 - 0.5, wPx, tPx + 1);

  const strokeColor = !valid
    ? '#DC2626'
    : selected
      ? '#2563EB'
      : op.type.startsWith('window')
        ? '#0284C7'
        : '#0F172A';

  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = selected ? 2 : 1.25;

  // Jamb ticks
  ctx.beginPath();
  ctx.moveTo(-wPx / 2, -tPx / 2);
  ctx.lineTo(-wPx / 2, tPx / 2);
  ctx.moveTo(wPx / 2, -tPx / 2);
  ctx.lineTo(wPx / 2, tPx / 2);
  ctx.stroke();

  if (op.type.startsWith('window')) {
    // Window sill + double glazing lines
    ctx.strokeRect(-wPx / 2, -tPx / 2, wPx, tPx);
    ctx.beginPath();
    ctx.moveTo(-wPx / 2, -tPx * 0.12);
    ctx.lineTo(wPx / 2, -tPx * 0.12);
    ctx.moveTo(-wPx / 2, tPx * 0.12);
    ctx.lineTo(wPx / 2, tPx * 0.12);
    ctx.stroke();
  } else if (op.type === 'archway') {
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(-wPx / 2, 0);
    ctx.lineTo(wPx / 2, 0);
    ctx.stroke();
  } else if (op.type === 'door-sliding') {
    ctx.beginPath();
    ctx.moveTo(-wPx / 2, -tPx * 0.18);
    ctx.lineTo(wPx * 0.08, -tPx * 0.18);
    ctx.moveTo(-wPx * 0.08, tPx * 0.18);
    ctx.lineTo(wPx / 2, tPx * 0.18);
    ctx.stroke();
  } else if (op.type === 'door-double') {
    const dirY = op.swingDirection === 'right' ? 1 : -1;
    const half = wPx / 2;
    ctx.beginPath();
    // Left leaf
    ctx.moveTo(-half, 0);
    ctx.lineTo(-half, dirY * half);
    // Right leaf
    ctx.moveTo(half, 0);
    ctx.lineTo(half, dirY * half);
    ctx.stroke();

    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(
      -half,
      0,
      half,
      dirY > 0 ? 0 : -Math.PI / 2,
      dirY > 0 ? Math.PI / 2 : 0
    );
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(
      half,
      0,
      half,
      dirY > 0 ? Math.PI / 2 : Math.PI,
      dirY > 0 ? Math.PI : Math.PI * 1.5
    );
    ctx.stroke();
  } else {
    // Single / Main hinged door
    const hingeX = op.hingeSide === 'start' ? -wPx / 2 : wPx / 2;
    const dirY = op.swingDirection === 'right' ? 1 : -1;
    const sweepEnd = op.hingeSide === 'start' ? 0 : Math.PI;
    void sweepEnd;

    // Door leaf
    ctx.lineWidth = selected ? 2.5 : 2;
    ctx.beginPath();
    ctx.moveTo(hingeX, 0);
    ctx.lineTo(hingeX, dirY * wPx);
    ctx.stroke();

    // Swing quarter-circle arc
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    if (op.hingeSide === 'start') {
      ctx.arc(
        hingeX,
        0,
        wPx,
        dirY > 0 ? 0 : -Math.PI / 2,
        dirY > 0 ? Math.PI / 2 : 0
      );
    } else {
      ctx.arc(
        hingeX,
        0,
        wPx,
        dirY > 0 ? Math.PI / 2 : Math.PI,
        dirY > 0 ? Math.PI : Math.PI * 1.5
      );
    }
    ctx.stroke();
  }

  if (showGrabHandle && !isGhost) {
    ctx.setLineDash([]);
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#2563EB';
    ctx.lineWidth = 1.75;
    ctx.beginPath();
    ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

function drawOpeningDragOverlay(
  ctx: CanvasRenderingContext2D,
  project: FloorPlanProject,
  cam: CameraState,
  mitered: Map<string, Point2D[]>,
  drag: NonNullable<RenderOverlayState['openingDragState']>
): void {
  const { config } = project;
  const z = cam.zoomPxPerMm;

  if (drag.hostWall) {
    const host = drag.hostWall;
    const poly = mitered.get(host.id);
    if (poly && poly.length >= 3) {
      ctx.save();
      ctx.strokeStyle = '#2563EB';
      ctx.lineWidth = 2;
      ctx.beginPath();
      poly.forEach((pt, idx) => {
        const sp = worldToScreen(pt, cam);
        if (idx === 0) ctx.moveTo(sp.x, sp.y);
        else ctx.lineTo(sp.x, sp.y);
      });
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }

    const wallLen = dist(host.start, host.end);
    const dir = normalize(sub(host.end, host.start));
    const n = perpCW(dir);
    const { leftOffset, rightOffset } = getWallOffsets(
      host.thicknessMm,
      host.alignment
    );
    const centerOffset = (leftOffset + rightOffset) / 2;
    const visStart = add(host.start, scale(n, centerOffset));
    const visEnd = add(host.end, scale(n, centerOffset));
    const opCenter = lerp(visStart, visEnd, drag.opening.offsetRatio);

    const halfW = drag.opening.widthMm / 2;
    const jambA = sub(opCenter, scale(dir, halfW));
    const jambB = add(opCenter, scale(dir, halfW));

    const lenA = Math.max(0, drag.opening.offsetRatio * wallLen - halfW);
    const lenB = Math.max(0, (1 - drag.opening.offsetRatio) * wallLen - halfW);
    const shiftPx = scale(n, Math.max(24, (host.thicknessMm * z) / 2 + 18));

    if (lenA >= 20) {
      drawOffsetSpanBracket(
        ctx,
        worldToScreen(visStart, cam),
        worldToScreen(jambA, cam),
        shiftPx,
        formatLength(lenA, config.unit, { feetInches: config.useFeetInches }),
        '#0284C7'
      );
    }
    if (lenB >= 20) {
      drawOffsetSpanBracket(
        ctx,
        worldToScreen(jambB, cam),
        worldToScreen(visEnd, cam),
        shiftPx,
        formatLength(lenB, config.unit, { feetInches: config.useFeetInches }),
        '#0284C7'
      );
    }

    if (drag.snappedToMidpoint) {
      const sp = worldToScreen(opCenter, cam);
      ctx.save();
      ctx.fillStyle = '#0EA5E9';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(sp.x, sp.y - 7);
      ctx.lineTo(sp.x + 7, sp.y);
      ctx.lineTo(sp.x, sp.y + 7);
      ctx.lineTo(sp.x - 7, sp.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      drawFloatingPill(ctx, sp.x, sp.y - 22, 'Centered on wall', '#0284C7');
      ctx.restore();
    }
    return;
  }

  // Floating ghost when cursor is away from valid walls or over a too-short wall
  const angleRad = drag.tooShortWall
    ? Math.atan2(
        drag.tooShortWall.end.y - drag.tooShortWall.start.y,
        drag.tooShortWall.end.x - drag.tooShortWall.start.x
      )
    : 0;
  const scr = worldToScreen(drag.pointerWorld, cam);
  const wPx = Math.max(18, drag.opening.widthMm * z);
  const tPx = Math.max(8, 160 * z);
  const isTooShort = Boolean(drag.tooShortWall);
  const col = isTooShort ? '#DC2626' : '#2563EB';

  ctx.save();
  ctx.translate(scr.x, scr.y);
  ctx.rotate(angleRad);
  ctx.fillStyle = isTooShort
    ? 'rgba(254, 226, 226, 0.9)'
    : 'rgba(219, 234, 254, 0.9)';
  ctx.strokeStyle = col;
  ctx.lineWidth = 1.8;
  ctx.setLineDash([4, 3]);
  ctx.fillRect(-wPx / 2, -tPx / 2, wPx, tPx);
  ctx.strokeRect(-wPx / 2, -tPx / 2, wPx, tPx);
  ctx.restore();

  drawFloatingPill(
    ctx,
    scr.x,
    scr.y - 24,
    isTooShort
      ? 'Wall too short for this opening'
      : 'Move cursor onto any wall to place',
    col
  );
}

function drawFurnitureItem2D(
  ctx: CanvasRenderingContext2D,
  item: FurnitureItem,
  cam: CameraState,
  selected: boolean
): void {
  const z = cam.zoomPxPerMm;
  const scr = worldToScreen({ x: item.x, y: item.y }, cam);
  const w = item.widthMm * z;
  const d = item.depthMm * z;

  ctx.save();
  ctx.translate(scr.x, scr.y);
  ctx.rotate((item.rotationDeg * Math.PI) / 180);

  const isPuja = item.catalogId.startsWith('puja-temple');
  const isPerson = item.catalogId.startsWith('person-');

  if (isPerson) {
    drawPersonItem2D(ctx, item, w, d, z, selected);
    ctx.restore();
    return;
  }

  if (isKitchenCabinetItem(item)) {
    ctx.restore();
    drawKitchenCabinet2D(ctx, item, cam, selected, false);
    return;
  }

  // Base footprint box
  ctx.fillStyle = selected
    ? 'rgba(219, 234, 254, 0.9)'
    : isPuja
      ? '#FFFBEB'
      : '#F8FAFC';
  ctx.strokeStyle = selected ? '#2563EB' : isPuja ? '#B45309' : '#64748B';
  ctx.lineWidth = selected ? 1.8 : 1;
  ctx.beginPath();
  ctx.roundRect(-w / 2, -d / 2, w, d, Math.min(4, w * 0.08));
  ctx.fill();
  ctx.stroke();

  // Architectural glyph details by catalogId
  ctx.strokeStyle = selected ? '#1D4ED8' : isPuja ? '#D97706' : '#94A3B8';
  ctx.lineWidth = 0.9;

  if (item.catalogId.startsWith('bed')) {
    // Headboard + two pillows + blanket line
    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(-w * 0.42, -d * 0.44, w * 0.38, d * 0.16);
    ctx.fillRect(w * 0.04, -d * 0.44, w * 0.38, d * 0.16);
    ctx.strokeRect(-w * 0.42, -d * 0.44, w * 0.38, d * 0.16);
    ctx.strokeRect(w * 0.04, -d * 0.44, w * 0.38, d * 0.16);
    ctx.beginPath();
    ctx.moveTo(-w / 2, -d * 0.1);
    ctx.lineTo(w / 2, -d * 0.1);
    ctx.stroke();
  } else if (item.catalogId.startsWith('sofa')) {
    // Backrest & armrests
    ctx.strokeRect(-w / 2, -d / 2, w, d * 0.25);
    ctx.strokeRect(-w / 2, -d / 2, w * 0.12, d);
    ctx.strokeRect(w * 0.38, -d / 2, w * 0.12, d);
  } else if (item.catalogId.startsWith('dining')) {
    const seats = item.catalogId === 'dining-6' ? 3 : 2;
    for (let i = 0; i < seats; i++) {
      const cx = -w * 0.32 + (i * (w * 0.64)) / Math.max(1, seats - 1);
      ctx.strokeRect(cx - w * 0.1, -d / 2 - 4, w * 0.2, 4);
      ctx.strokeRect(cx - w * 0.1, d / 2, w * 0.2, 4);
    }
  } else if (item.catalogId === 'stove-hob') {
    const r = Math.min(w, d) * 0.16;
    [
      [-w * 0.24, -d * 0.22],
      [w * 0.24, -d * 0.22],
      [-w * 0.24, d * 0.22],
      [w * 0.24, d * 0.22],
    ].forEach(([bx, by]) => {
      ctx.beginPath();
      ctx.arc(bx, by, r, 0, Math.PI * 2);
      ctx.stroke();
    });
  } else if (item.catalogId === 'toilet') {
    ctx.strokeRect(-w * 0.42, -d / 2, w * 0.84, d * 0.28);
    ctx.beginPath();
    ctx.ellipse(0, d * 0.14, w * 0.36, d * 0.32, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (item.catalogId === 'stairs-straight') {
    const steps = 10;
    for (let i = 1; i < steps; i++) {
      const sy = -d / 2 + (d * i) / steps;
      ctx.beginPath();
      ctx.moveTo(-w / 2, sy);
      ctx.lineTo(w / 2, sy);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(0, d * 0.35);
    ctx.lineTo(0, -d * 0.35);
    ctx.lineTo(-w * 0.18, -d * 0.18);
    ctx.moveTo(0, -d * 0.35);
    ctx.lineTo(w * 0.18, -d * 0.18);
    ctx.stroke();
  } else if (item.catalogId === 'vanity-sink') {
    ctx.beginPath();
    ctx.ellipse(0, 0, w * 0.34, d * 0.3, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (item.catalogId === 'bathtub') {
    ctx.beginPath();
    ctx.roundRect(-w * 0.42, -d * 0.36, w * 0.84, d * 0.72, d * 0.2);
    ctx.stroke();
  } else if (isPuja) {
    // Stepped inner cornice border + 4 corner pillars + shikhara mandala + front entry mark
    ctx.strokeRect(-w * 0.42, -d * 0.42, w * 0.84, d * 0.84);
    const pr = Math.max(1.8, Math.min(w, d) * 0.07);
    ctx.fillStyle = selected ? '#1D4ED8' : '#92400E';
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        ctx.fillRect(
          sx * (w * 0.42) - pr / 2,
          sy * (d * 0.42) - pr / 2,
          pr,
          pr
        );
      }
    }

    // Concentric Shikhara / Kalash top-down mandala projection
    const mr = Math.max(4, Math.min(w, d) * 0.26);
    ctx.beginPath();
    ctx.arc(0, 0, mr, 0, Math.PI * 2);
    ctx.stroke();

    // 8-point sacred temple spire star
    ctx.beginPath();
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      const r = k % 2 === 0 ? mr : mr * 0.55;
      const vx = Math.cos(a) * r;
      const vy = Math.sin(a) * r;
      if (k === 0) ctx.moveTo(vx, vy);
      else ctx.lineTo(vx, vy);
    }
    ctx.closePath();
    ctx.stroke();

    // Center golden Kalash dot
    ctx.fillStyle = selected ? '#2563EB' : '#D97706';
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(1.8, mr * 0.24), 0, Math.PI * 2);
    ctx.fill();

    // Front open entry threshold bar along +d/2
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-w * 0.26, d * 0.48);
    ctx.lineTo(w * 0.26, d * 0.48);
    ctx.stroke();
  }

  // Name label inside large furniture
  if (w > 34 && d > 18) {
    ctx.fillStyle = selected ? '#1D4ED8' : isPuja ? '#78350F' : '#475569';
    ctx.font = '600 9px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(item.name, 0, isPuja ? -d * 0.28 : 0, w - 6);
  }

  ctx.restore();
}

function drawPersonItem2D(
  ctx: CanvasRenderingContext2D,
  item: FurnitureItem,
  w: number,
  d: number,
  z: number,
  selected: boolean
): void {
  // Subtle movement / personal-space clearance envelope (~130mm radial around body)
  const padPx = 130 * z;
  const envRx = w / 2 + padPx;
  const envRy = d / 2 + padPx;

  ctx.save();
  ctx.fillStyle = selected
    ? 'rgba(37, 99, 235, 0.14)'
    : 'rgba(14, 165, 233, 0.11)';
  ctx.strokeStyle = selected ? '#2563EB' : 'rgba(2, 132, 199, 0.55)';
  ctx.lineWidth = selected ? 1.5 : 1;
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.ellipse(0, 0, Math.max(4, envRx), Math.max(4, envRy), 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.setLineDash([]);

  const drawSingle2D = (cx: number, cy: number, pw: number, pd: number) => {
    const bodyCol = selected ? '#DBEAFE' : '#E0F2FE';
    const strokeCol = selected ? '#1D4ED8' : '#0369A1';
    const headCol = selected ? '#2563EB' : '#0F172A';

    if (item.catalogId === 'person-walking') {
      // Stride shoe hints
      ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
      ctx.beginPath();
      ctx.ellipse(cx - pw * 0.16, cy + pd * 0.32, pw * 0.12, pd * 0.14, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + pw * 0.16, cy - pd * 0.3, pw * 0.12, pd * 0.14, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (item.catalogId === 'person-seated') {
      // Forward seated knees/legs silhouette toward +Y
      ctx.fillStyle = selected ? 'rgba(147, 197, 253, 0.7)' : 'rgba(186, 230, 253, 0.8)';
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(cx - pw * 0.34, cy - pd * 0.05, pw * 0.68, pd * 0.5, 4);
      ctx.fill();
      ctx.stroke();
    }

    const torsoY = item.catalogId === 'person-seated' ? cy - pd * 0.16 : cy;
    const shoulderRy =
      item.catalogId === 'person-walking' || item.catalogId === 'person-seated'
        ? pd * 0.25
        : pd * 0.42;

    // Shoulders ellipse
    ctx.fillStyle = bodyCol;
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = selected ? 1.6 : 1.15;
    ctx.beginPath();
    ctx.ellipse(
      cx,
      torsoY,
      Math.max(3, pw * 0.47),
      Math.max(2.5, shoulderRy),
      0,
      0,
      Math.PI * 2
    );
    ctx.fill();
    ctx.stroke();

    // Facing direction indicator (+Y)
    const dirY = torsoY + shoulderRy;
    ctx.fillStyle = strokeCol;
    ctx.beginPath();
    ctx.moveTo(cx, dirY + Math.max(2.5, Math.min(pw, pd) * 0.12));
    ctx.lineTo(cx - Math.max(2, pw * 0.11), dirY - 1);
    ctx.lineTo(cx + Math.max(2, pw * 0.11), dirY - 1);
    ctx.closePath();
    ctx.fill();

    // Head circle
    const headR = Math.max(2.5, Math.min(pw * 0.22, shoulderRy * 0.75));
    ctx.fillStyle = headCol;
    ctx.beginPath();
    ctx.arc(cx, torsoY, headR, 0, Math.PI * 2);
    ctx.fill();
  };

  if (item.catalogId === 'person-couple') {
    drawSingle2D(-w * 0.25, 0, w * 0.46, d);
    drawSingle2D(w * 0.25, 0, w * 0.46, d);
  } else {
    drawSingle2D(0, 0, w, d);
  }

  if (selected && w > 18) {
    ctx.fillStyle = '#1D4ED8';
    ctx.font = '700 8.5px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(item.name, 0, -envRy - 3);
  }
  ctx.restore();
}

export function drawKitchenCabinet2D(
  ctx: CanvasRenderingContext2D,
  item: FurnitureItem,
  cam: CameraState,
  selected: boolean,
  isGhost = false
): void {
  const z = cam.zoomPxPerMm;
  const scr = worldToScreen({ x: item.x, y: item.y }, cam);
  const spec = buildKitchenCabinetSpec(item);

  ctx.save();
  ctx.translate(scr.x, scr.y);
  ctx.rotate((item.rotationDeg * Math.PI) / 180);

  if (isGhost) {
    ctx.globalAlpha = 0.72;
    ctx.setLineDash([4, 3]);
  }

  // 1. Crisp seamless polygon outline (hollow interior for L & U shapes)
  ctx.fillStyle = isGhost
    ? 'rgba(37, 99, 235, 0.16)'
    : selected
      ? 'rgba(219, 234, 254, 0.92)'
      : '#F8FAFC';
  ctx.strokeStyle = isGhost || selected ? '#2563EB' : '#475569';
  ctx.lineWidth = selected ? 1.8 : 1.15;

  ctx.beginPath();
  spec.outlineLocal.forEach((pt, idx) => {
    const px = pt.x * z;
    const py = pt.y * z;
    if (idx === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  if (isGhost) {
    ctx.setLineDash([]);
  }

  // 2. Wall backsplash lines along back wall edges
  ctx.strokeStyle = isGhost
    ? 'rgba(37, 99, 235, 0.5)'
    : selected
      ? '#60A5FA'
      : '#CBD5E1';
  ctx.lineWidth = Math.max(1, Math.min(2.4, 22 * z));
  const insetMm = 26;
  for (const edge of spec.backWallEdges) {
    ctx.beginPath();
    ctx.moveTo(
      (edge.a.x + edge.inwardDir.x * insetMm) * z,
      (edge.a.y + edge.inwardDir.y * insetMm) * z
    );
    ctx.lineTo(
      (edge.b.x + edge.inwardDir.x * insetMm) * z,
      (edge.b.y + edge.inwardDir.y * insetMm) * z
    );
    ctx.stroke();
  }

  // 3. Modular cabinet door joinery ticks along working front edges
  if (!isGhost) {
    ctx.strokeStyle = selected
      ? 'rgba(29, 78, 216, 0.35)'
      : 'rgba(100, 116, 139, 0.35)';
    ctx.lineWidth = 0.85;
    for (const arm of spec.arms) {
      const expSpan = arm.exposedEndOffset - arm.exposedStartOffset;
      if (expSpan < 450) continue;
      const doors = Math.max(1, Math.round(expSpan / 580));
      const tickMm = Math.min(52, arm.counterDepth * 0.1);
      for (let i = 1; i < doors; i++) {
        const off = arm.exposedStartOffset + (expSpan * i) / doors;
        const fx =
          arm.cx +
          arm.alongDir.x * off +
          arm.frontFaceDir.x * (arm.counterDepth / 2);
        const fy =
          arm.cy +
          arm.alongDir.y * off +
          arm.frontFaceDir.y * (arm.counterDepth / 2);
        ctx.beginPath();
        ctx.moveTo(fx * z, fy * z);
        ctx.lineTo(
          (fx + arm.wallBackDir.x * tickMm) * z,
          (fy + arm.wallBackDir.y * tickMm) * z
        );
        ctx.stroke();
      }
    }
  }

  // 4. Optional overhead wall cabinet dashed projection
  if (spec.upperCabinets) {
    ctx.save();
    ctx.strokeStyle = isGhost || selected ? '#2563EB' : '#64748B';
    ctx.lineWidth = 0.9;
    ctx.setLineDash([4, 3]);
    for (const arm of spec.arms) {
      const upDepth = Math.min(340, arm.counterDepth * 0.56);
      const fromBack = arm.counterDepth / 2 - upDepth;
      const pA = {
        x: arm.cx - arm.alongDir.x * (arm.runLen / 2) + arm.wallBackDir.x * fromBack,
        y: arm.cy - arm.alongDir.y * (arm.runLen / 2) + arm.wallBackDir.y * fromBack,
      };
      const pB = {
        x: arm.cx + arm.alongDir.x * (arm.runLen / 2) + arm.wallBackDir.x * fromBack,
        y: arm.cy + arm.alongDir.y * (arm.runLen / 2) + arm.wallBackDir.y * fromBack,
      };
      ctx.beginPath();
      ctx.moveTo(pA.x * z, pA.y * z);
      ctx.lineTo(pB.x * z, pB.y * z);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 4b. Open Kitchen Slab / Island overhang, raised serving ledge, and bar stools
  if (spec.isOpenSlab) {
    const W = spec.widthMm;
    const D = spec.depthMm;

    // Dashed knee-space under-cabinet boundary line on seating side (+D/2)
    if (spec.overhangDepthMm > 0) {
      const underY = (D / 2 - spec.overhangDepthMm) * z;
      ctx.save();
      ctx.strokeStyle = isGhost || selected ? '#2563EB' : '#94A3B8';
      ctx.lineWidth = 0.85;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo((-W / 2) * z, underY);
      ctx.lineTo((W / 2) * z, underY);
      ctx.stroke();
      ctx.restore();
    }

    // Two-tier raised serving ledge along seating edge (+D/2)
    if (spec.raisedLedge) {
      const ledgeD = Math.min(240, Math.max(150, D * 0.28));
      const ly = (D / 2 - ledgeD) * z;
      ctx.save();
      ctx.fillStyle = isGhost
        ? 'rgba(37, 99, 235, 0.14)'
        : selected
          ? 'rgba(191, 219, 254, 0.85)'
          : '#E2E8F0';
      ctx.strokeStyle = isGhost || selected ? '#1D4ED8' : '#475569';
      ctx.lineWidth = 1;
      ctx.fillRect((-W / 2) * z, ly, W * z, ledgeD * z);
      ctx.strokeRect((-W / 2) * z, ly, W * z, ledgeD * z);
      ctx.restore();
    }

    // Architectural bar stools tucked under seating overhang
    for (const stool of spec.stools) {
      const sx = stool.cx * z;
      const sy = stool.cy * z;
      const sr = Math.max(3.5, stool.radiusMm * z);
      ctx.save();
      ctx.fillStyle = isGhost
        ? 'rgba(37, 99, 235, 0.16)'
        : selected
          ? '#DBEAFE'
          : '#FFFFFF';
      ctx.strokeStyle = isGhost || selected ? '#2563EB' : '#475569';
      ctx.lineWidth = selected ? 1.4 : 1;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Inner seat ring + outer backrest arc hint
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      ctx.arc(sx, sy, sr * 0.65, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(sx, sy, sr * 0.92, Math.PI * 0.18, Math.PI * 0.82);
      ctx.stroke();
      ctx.restore();
    }
  }

  // 5. Sink glyph (Single or Double bowl + drainboard + faucet)
  if (spec.sink) {
    const sk = spec.sink;
    const sw = sk.widthMm * z;
    const sd = sk.depthMm * z;
    ctx.save();
    ctx.translate(sk.cx * z, sk.cy * z);
    ctx.rotate((sk.rotDeg * Math.PI) / 180);

    const strokeCol = isGhost || selected ? '#1D4ED8' : '#475569';
    ctx.fillStyle = isGhost
      ? 'rgba(219, 234, 254, 0.5)'
      : selected
        ? '#EFF6FF'
        : '#E2E8F0';
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(-sw / 2, -sd / 2, sw, sd, Math.min(4, sd * 0.14));
    ctx.fill();
    ctx.stroke();

    const hasDrainboard =
      sk.type === 'double'
        ? sk.widthMm >= 740
        : sk.widthMm >= 490;
    const dbRatio = hasDrainboard ? 0.28 : 0;
    const bowlAreaW = sw * (1 - dbRatio);
    const bowlAreaCenterX = hasDrainboard
      ? -sk.drainboardSide * (sw * dbRatio * 0.5)
      : 0;
    const padX = Math.max(2, sw * 0.045);
    const padY = Math.max(2, sd * 0.14);

    if (sk.type === 'double') {
      const gap = Math.max(1.8, bowlAreaW * 0.06);
      const innerW = Math.max(4, bowlAreaW - padX * 2 - gap);
      const b1W = innerW * 0.52;
      const b2W = innerW * 0.48;
      const bH = Math.max(3, sd - padY * 2);
      const leftEdge = bowlAreaCenterX - bowlAreaW / 2 + padX;
      // Put larger bowl away from drainboard for natural mirror symmetry
      const firstIsLarger = sk.drainboardSide > 0;
      const wL = firstIsLarger ? b1W : b2W;
      const wR = firstIsLarger ? b2W : b1W;
      const xL = leftEdge + wL / 2;
      const xR = leftEdge + wL + gap + wR / 2;

      for (const [bx, bw] of [
        [xL, wL],
        [xR, wR],
      ] as Array<[number, number]>) {
        ctx.fillStyle = isGhost ? 'transparent' : '#F8FAFC';
        ctx.beginPath();
        ctx.roundRect(
          bx - bw / 2,
          -bH / 2 + padY * 0.15,
          bw,
          bH - padY * 0.3,
          Math.min(3, bw * 0.15)
        );
        ctx.fill();
        ctx.stroke();

        // Drain hole
        const dr = Math.max(1.2, Math.min(bw, bH) * 0.12);
        ctx.beginPath();
        ctx.arc(bx, 0, dr, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else {
      const bw = Math.max(4, bowlAreaW - padX * 2);
      const bH = Math.max(3, sd - padY * 2);
      ctx.fillStyle = isGhost ? 'transparent' : '#F8FAFC';
      ctx.beginPath();
      ctx.roundRect(
        bowlAreaCenterX - bw / 2,
        -bH / 2 + padY * 0.15,
        bw,
        bH - padY * 0.3,
        Math.min(3, bw * 0.15)
      );
      ctx.fill();
      ctx.stroke();

      const dr = Math.max(1.2, Math.min(bw, bH) * 0.13);
      ctx.beginPath();
      ctx.arc(bowlAreaCenterX, 0, dr, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Fluted drainboard grooves
    if (hasDrainboard) {
      const dbCenter = sk.drainboardSide * (sw * (0.5 - dbRatio * 0.5));
      const dbHalfW = sw * dbRatio * 0.36;
      const grooveLines = 4;
      ctx.lineWidth = 0.75;
      for (let g = 0; g < grooveLines; g++) {
        const gy = -sd * 0.28 + (g * sd * 0.56) / (grooveLines - 1);
        ctx.beginPath();
        ctx.moveTo(dbCenter - dbHalfW, gy);
        ctx.lineTo(dbCenter + dbHalfW, gy);
        ctx.stroke();
      }
    }

    // Faucet spout anchored on back edge (-sd/2)
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(bowlAreaCenterX, -sd * 0.44);
    ctx.lineTo(bowlAreaCenterX, -sd * 0.12);
    ctx.stroke();
    ctx.fillStyle = strokeCol;
    ctx.beginPath();
    ctx.arc(bowlAreaCenterX, -sd * 0.42, Math.max(1.4, sd * 0.06), 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  // 6. Optional integrated 4-burner Cooktop / Hob glyph
  if (spec.hob) {
    const hb = spec.hob;
    const hw = hb.widthMm * z;
    const hd = hb.depthMm * z;
    ctx.save();
    ctx.translate(hb.cx * z, hb.cy * z);
    ctx.rotate((hb.rotDeg * Math.PI) / 180);

    ctx.fillStyle = isGhost ? 'rgba(30, 41, 59, 0.12)' : '#E2E8F0';
    ctx.strokeStyle = isGhost || selected ? '#1D4ED8' : '#334155';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(-hw / 2, -hd / 2, hw, hd, Math.min(3, hw * 0.06));
    ctx.fill();
    ctx.stroke();

    const r = Math.max(2, Math.min(hw, hd) * 0.15);
    const burners: Array<[number, number, number]> = [
      [-hw * 0.24, -hd * 0.2, 0.9],
      [hw * 0.24, -hd * 0.2, 1.08],
      [-hw * 0.24, hd * 0.18, 1.12],
      [hw * 0.24, hd * 0.18, 0.85],
    ];
    for (const [bx, by, scaleR] of burners) {
      ctx.beginPath();
      ctx.arc(bx, by, r * scaleR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(bx, by, Math.max(1, r * scaleR * 0.42), 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  // 7. Compact label when selected or spacious without overlapping fixtures
  if (!isGhost && (selected || spec.isOpenSlab) && spec.arms.length > 0) {
    const cornerArm = spec.arms[0];
    const labelW = Math.max(32, cornerArm.sizeX * z);
    if (selected && labelW > 36) {
      ctx.fillStyle = '#1D4ED8';
      ctx.font = '700 8.5px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      const topY = -spec.depthMm * 0.5 * z - 4;
      ctx.fillText(
        spec.mirrored ? `${item.name} (Reversed)` : item.name,
        0,
        topY
      );
    } else if (
      spec.isOpenSlab &&
      !spec.sink &&
      !spec.hob &&
      labelW > 42 &&
      spec.depthMm * z > 20
    ) {
      ctx.fillStyle = '#475569';
      ctx.font = '600 8.5px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(item.name, 0, -spec.overhangDepthMm * 0.35 * z, labelW - 8);
    }
  }

  ctx.restore();
}

export function drawStairAssembly2D(
  ctx: CanvasRenderingContext2D,
  asm: ResolvedStairAssembly,
  cam: CameraState,
  selected: boolean,
  selectedSourceId: string | null = null,
  isGhost = false
): void {
  const z = cam.zoomPxPerMm;
  ctx.save();
  if (isGhost) {
    ctx.globalAlpha = 0.65;
    ctx.setLineDash([4, 3]);
  }

  const fillCol = isGhost
    ? 'rgba(37, 99, 235, 0.16)'
    : selected
      ? 'rgba(219, 234, 254, 0.92)'
      : '#F8FAFC';
  const landFillCol = isGhost
    ? 'rgba(37, 99, 235, 0.2)'
    : selected
      ? 'rgba(191, 219, 254, 0.92)'
      : '#F1F5F9';
  const strokeCol = isGhost || selected ? '#2563EB' : '#64748B';
  const detailCol = isGhost || selected ? '#1D4ED8' : '#94A3B8';

  // 1. Landings (drawn underneath flights so edges align crisply)
  for (const land of asm.landings) {
    const scr = worldToScreen(land.center, cam);
    const lw = land.widthMm * z;
    const ld = land.depthMm * z;

    ctx.save();
    ctx.translate(scr.x, scr.y);
    ctx.rotate((land.rotationDeg * Math.PI) / 180);
    ctx.fillStyle = landFillCol;
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = selected ? 1.8 : 1;
    ctx.fillRect(-lw / 2, -ld / 2, lw, ld);
    ctx.strokeRect(-lw / 2, -ld / 2, lw, ld);
    ctx.restore();
  }

  // 2. Flights & step tread lines
  for (let fi = 0; fi < asm.flights.length; fi++) {
    const f = asm.flights[fi];
    const scr = worldToScreen(f.center, cam);
    const fw = f.widthMm * z;
    const fd = f.runLengthMm * z;
    const isThisFlightHighlighted =
      selected &&
      (asm.sourceIds.length <= 1 ||
        asm.sourceIds[fi] === selectedSourceId ||
        asm.sourceIds.includes(selectedSourceId ?? ''));

    ctx.save();
    ctx.translate(scr.x, scr.y);
    ctx.rotate((f.rotationDeg * Math.PI) / 180);

    ctx.fillStyle = fillCol;
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = isThisFlightHighlighted ? 1.8 : 1;
    ctx.fillRect(-fw / 2, -fd / 2, fw, fd);
    ctx.strokeRect(-fw / 2, -fd / 2, fw, fd);

    ctx.strokeStyle = detailCol;
    ctx.lineWidth = 0.9;
    ctx.setLineDash([]);
    const steps = Math.max(2, f.stepCount);
    for (let i = 1; i < steps; i++) {
      const sy = -fd / 2 + (fd * i) / steps;
      ctx.beginPath();
      ctx.moveTo(-fw / 2, sy);
      ctx.lineTo(fw / 2, sy);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 3. Continuous walk-line arrow across flights & landing(s)
  if (asm.walkPath.length >= 2) {
    const pts = asm.walkPath.map((p) => worldToScreen(p, cam));
    const pStart = lerp(pts[0], pts[1], 0.14);
    const lastIdx = pts.length - 1;
    const pEnd = lerp(pts[lastIdx - 1], pts[lastIdx], 0.86);

    ctx.save();
    ctx.strokeStyle = selected || isGhost ? '#1D4ED8' : '#475569';
    ctx.fillStyle = selected || isGhost ? '#1D4ED8' : '#475569';
    ctx.lineWidth = selected ? 1.6 : 1.25;
    ctx.setLineDash([]);

    ctx.beginPath();
    ctx.moveTo(pStart.x, pStart.y);
    for (let i = 1; i < lastIdx; i++) {
      ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.lineTo(pEnd.x, pEnd.y);
    ctx.stroke();

    // Entry circle dot
    ctx.beginPath();
    ctx.arc(pStart.x, pStart.y, 2.8, 0, Math.PI * 2);
    ctx.fill();

    // Arrowhead at top exit
    const dir = normalize(sub(pEnd, pts[lastIdx - 1]));
    const headLen = Math.min(8, Math.max(5, dist(pts[lastIdx - 1], pEnd) * 0.35));
    const perp = { x: -dir.y, y: dir.x };
    ctx.beginPath();
    ctx.moveTo(pEnd.x, pEnd.y);
    ctx.lineTo(
      pEnd.x - dir.x * headLen + perp.x * (headLen * 0.6),
      pEnd.y - dir.y * headLen + perp.y * (headLen * 0.6)
    );
    ctx.moveTo(pEnd.x, pEnd.y);
    ctx.lineTo(
      pEnd.x - dir.x * headLen - perp.x * (headLen * 0.6),
      pEnd.y - dir.y * headLen - perp.y * (headLen * 0.6)
    );
    ctx.stroke();

    // Clean label on landing or primary flight
    const labelAnchor =
      asm.landings.length > 0
        ? worldToScreen(asm.landings[0].center, cam)
        : worldToScreen(asm.flights[0].center, cam);
    const labelW =
      (asm.landings.length > 0
        ? asm.landings[0].widthMm
        : asm.flights[0].widthMm) * z;
    if (labelW > 26 && !isGhost) {
      ctx.fillStyle = selected ? '#1D4ED8' : '#334155';
      ctx.font = '700 8.5px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const tag =
        asm.sourceIds.length >= 2
          ? 'JOINED'
          : asm.landings.length > 0
            ? 'UP'
            : 'STAIRS';
      ctx.fillText(tag, labelAnchor.x, labelAnchor.y, Math.max(20, labelW - 6));
    }

    ctx.restore();
  }

  ctx.restore();
}

function drawBelowFloorGhost(
  ctx: CanvasRenderingContext2D,
  belowFloor: FloorLevel,
  cam: CameraState
): void {
  const z = cam.zoomPxPerMm;
  ctx.save();

  // Ghosted walls from floor below
  for (const w of belowFloor.walls) {
    const s0 = worldToScreen(w.start, cam);
    const s1 = worldToScreen(w.end, cam);
    ctx.strokeStyle = 'rgba(99, 102, 241, 0.25)';
    ctx.lineWidth = Math.max(2, w.thicknessMm * z);
    ctx.setLineDash([6, 5]);
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(s0.x, s0.y);
    ctx.lineTo(s1.x, s1.y);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(79, 70, 229, 0.45)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(s0.x, s0.y);
    ctx.lineTo(s1.x, s1.y);
    ctx.stroke();
  }

  // Ghosted pillars from floor below
  for (const p of belowFloor.pillars ?? []) {
    const sp = worldToScreen({ x: p.x, y: p.y }, cam);
    const pw = Math.max(6, p.widthMm * z);
    const pd = Math.max(6, p.depthMm * z);
    ctx.strokeStyle = 'rgba(79, 70, 229, 0.55)';
    ctx.fillStyle = 'rgba(99, 102, 241, 0.1)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([3, 3]);
    if (p.shape === 'round') {
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, pw / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillRect(sp.x - pw / 2, sp.y - pd / 2, pw, pd);
      ctx.strokeRect(sp.x - pw / 2, sp.y - pd / 2, pw, pd);
    }
  }

  // Ghosted staircases from floor below (supports straight, L-shaped, U-shaped & joined flights)
  const { assemblies: belowStairs } = resolveFloorStairAssemblies(
    belowFloor.furniture
  );
  for (const asm of belowStairs) {
    for (const land of asm.landings) {
      const sp = worldToScreen(land.center, cam);
      const lw = land.widthMm * z;
      const ld = land.depthMm * z;
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.rotate((land.rotationDeg * Math.PI) / 180);
      ctx.strokeStyle = 'rgba(79, 70, 229, 0.55)';
      ctx.fillStyle = 'rgba(99, 102, 241, 0.08)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 3]);
      ctx.fillRect(-lw / 2, -ld / 2, lw, ld);
      ctx.strokeRect(-lw / 2, -ld / 2, lw, ld);
      ctx.restore();
    }
    for (const f of asm.flights) {
      const sp = worldToScreen(f.center, cam);
      const fw = f.widthMm * z;
      const fd = f.runLengthMm * z;
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.rotate((f.rotationDeg * Math.PI) / 180);
      ctx.strokeStyle = 'rgba(79, 70, 229, 0.55)';
      ctx.fillStyle = 'rgba(99, 102, 241, 0.08)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 3]);
      ctx.fillRect(-fw / 2, -fd / 2, fw, fd);
      ctx.strokeRect(-fw / 2, -fd / 2, fw, fd);
      ctx.fillStyle = 'rgba(67, 56, 202, 0.7)';
      ctx.font = '600 8px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('STAIRS ↓', 0, 0);
      ctx.restore();
    }
  }

  // Ghosted plumbing shafts / risers from floor below
  for (const m of belowFloor.mepItems ?? []) {
    if (m.type !== 'drain-shaft' && m.type !== 'water-point') continue;
    const sp = worldToScreen({ x: m.x, y: m.y }, cam);
    ctx.strokeStyle = 'rgba(8, 145, 178, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, 8, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
}

const VASTU_ZONE_TIPS: Record<string, { tip: string; tint: string }> = {
  'North-East': { tip: 'NE · Entry / Puja', tint: 'rgba(16, 185, 129, 0.09)' },
  East: { tip: 'E · Living / Study', tint: 'rgba(14, 165, 233, 0.07)' },
  'South-East': { tip: 'SE · Kitchen (Fire)', tint: 'rgba(245, 158, 11, 0.09)' },
  South: { tip: 'S · Bedroom', tint: 'rgba(249, 115, 22, 0.05)' },
  'South-West': { tip: 'SW · Master Bed', tint: 'rgba(234, 179, 8, 0.08)' },
  West: { tip: 'W · Dining / Kids', tint: 'rgba(100, 116, 139, 0.06)' },
  'North-West': { tip: 'NW · Guest / Bath', tint: 'rgba(6, 182, 212, 0.07)' },
  North: { tip: 'N · Lounge / Office', tint: 'rgba(37, 99, 235, 0.07)' },
  Center: { tip: 'Brahmasthan · Open', tint: 'rgba(250, 204, 21, 0.06)' },
};

function drawVastuGridOverlay(
  ctx: CanvasRenderingContext2D,
  project: FloorPlanProject,
  cam: CameraState,
  compass: ReturnType<typeof getCompassMapping>
): void {
  const { breadthMm, lengthMm } = project.config;
  const cx = breadthMm / 2;
  const cy = lengthMm / 2;
  const stepX = breadthMm / 3;
  const stepY = lengthMm / 3;

  ctx.save();
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const wx = col * stepX;
      const wy = row * stepY;
      const centerX = wx + stepX / 2;
      const centerY = wy + stepY / 2;
      const dx = centerX - cx;
      const dy = centerY - cy;

      const ns = dot({ x: dx, y: dy }, compass.directionVectors.north);
      const ew = dot({ x: dx, y: dy }, compass.directionVectors.east);
      const nsL = ns > stepY * 0.3 ? 'North' : ns < -stepY * 0.3 ? 'South' : '';
      const ewL = ew > stepX * 0.3 ? 'East' : ew < -stepX * 0.3 ? 'West' : '';
      const zoneName =
        nsL && ewL ? `${nsL}-${ewL}` : nsL || ewL || 'Center';
      const meta = VASTU_ZONE_TIPS[zoneName] ?? VASTU_ZONE_TIPS.Center;

      const sTL = worldToScreen({ x: wx, y: wy }, cam);
      const sBR = worldToScreen({ x: wx + stepX, y: wy + stepY }, cam);
      const rw = sBR.x - sTL.x;
      const rh = sBR.y - sTL.y;

      ctx.fillStyle = meta.tint;
      ctx.fillRect(sTL.x, sTL.y, rw, rh);

      ctx.strokeStyle = 'rgba(217, 119, 6, 0.35)';
      ctx.lineWidth = 1;
      ctx.setLineDash([5, 4]);
      ctx.strokeRect(sTL.x, sTL.y, rw, rh);

      if (rw > 56 && rh > 28) {
        ctx.fillStyle = '#92400E';
        ctx.font = '700 9px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(meta.tip, sTL.x + 6, sTL.y + 5, rw - 10);
      }
    }
  }
  ctx.restore();
}

function getMepRunStyle(type: MepRunType): {
  color: string;
  dash: number[];
  label: string;
} {
  if (type === 'electrical-conduit') {
    return { color: '#D97706', dash: [6, 4], label: 'Electrical Conduit' };
  }
  if (type === 'water-supply') {
    return { color: '#0284C7', dash: [8, 4], label: 'Water Line' };
  }
  return { color: '#0D9488', dash: [10, 4, 3, 4], label: 'Drainage Pipe' };
}

function drawMepOverlay(
  ctx: CanvasRenderingContext2D,
  project: FloorPlanProject,
  cam: CameraState,
  overlay: RenderOverlayState
): void {
  const runs = project.mepRuns ?? [];
  const items = project.mepItems ?? [];

  for (const r of runs) {
    const style = getMepRunStyle(r.type);
    const isSel = overlay.selectedMepRunId === r.id;
    const s0 = worldToScreen(r.start, cam);
    const s1 = worldToScreen(r.end, cam);
    ctx.save();
    ctx.strokeStyle = isSel ? '#2563EB' : style.color;
    ctx.lineWidth = isSel ? 3.2 : 2;
    ctx.setLineDash(style.dash);
    ctx.beginPath();
    ctx.moveTo(s0.x, s0.y);
    ctx.lineTo(s1.x, s1.y);
    ctx.stroke();

    ctx.fillStyle = isSel ? '#2563EB' : style.color;
    for (const pt of [s0, s1]) {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    if (isSel) {
      drawFloatingPill(
        ctx,
        (s0.x + s1.x) / 2,
        (s0.y + s1.y) / 2 - 14,
        `${style.label} · ${formatLength(dist(r.start, r.end), project.config.unit)}`,
        '#2563EB'
      );
    }
    ctx.restore();
  }

  if (overlay.mepDraftRunStart && overlay.mepDraftRunEnd) {
    const style = getMepRunStyle(
      overlay.mepDraftRunType ?? 'electrical-conduit'
    );
    const s0 = worldToScreen(overlay.mepDraftRunStart, cam);
    const s1 = worldToScreen(overlay.mepDraftRunEnd, cam);
    ctx.save();
    ctx.strokeStyle = style.color;
    ctx.lineWidth = 2.2;
    ctx.setLineDash(style.dash);
    ctx.beginPath();
    ctx.moveTo(s0.x, s0.y);
    ctx.lineTo(s1.x, s1.y);
    ctx.stroke();
    drawFloatingPill(
      ctx,
      (s0.x + s1.x) / 2,
      (s0.y + s1.y) / 2 - 16,
      formatLength(
        dist(overlay.mepDraftRunStart, overlay.mepDraftRunEnd),
        project.config.unit
      ),
      style.color
    );
    ctx.restore();
  }

  for (const item of items) {
    drawMepSymbol2D(ctx, item, cam, overlay.selectedMepId === item.id);
  }
}

function drawMepSymbol2D(
  ctx: CanvasRenderingContext2D,
  item: MepItem,
  cam: CameraState,
  selected: boolean
): void {
  const sp = worldToScreen({ x: item.x, y: item.y }, cam);
  const isPlumbing = item.system === 'plumbing';
  const stroke = selected ? '#2563EB' : isPlumbing ? '#0284C7' : '#D97706';

  ctx.save();
  ctx.translate(sp.x, sp.y);
  ctx.fillStyle = selected ? '#DBEAFE' : '#FFFFFF';
  ctx.strokeStyle = stroke;
  ctx.lineWidth = selected ? 2.2 : 1.6;

  if (item.type === 'distribution-board') {
    ctx.fillStyle = selected ? '#DBEAFE' : '#1E293B';
    ctx.fillRect(-12, -8, 24, 16);
    ctx.strokeRect(-12, -8, 24, 16);
    ctx.fillStyle = '#F59E0B';
    ctx.font = '800 8.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('DB', 0, 0.5);
  } else if (item.type === 'switchboard') {
    ctx.fillRect(-10, -7, 20, 14);
    ctx.strokeRect(-10, -7, 20, 14);
    ctx.fillStyle = stroke;
    ctx.font = '700 8px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('SB', 0, 0.5);
  } else if (item.type === 'ceiling-light') {
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-6, -6);
    ctx.lineTo(6, 6);
    ctx.moveTo(6, -6);
    ctx.lineTo(-6, 6);
    ctx.stroke();
  } else if (item.type === 'ac-unit') {
    ctx.fillRect(-14, -6, 28, 12);
    ctx.strokeRect(-14, -6, 28, 12);
    ctx.fillStyle = stroke;
    ctx.font = '700 8px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('AC', 0, 0.5);
  } else if (item.type === 'power-socket') {
    ctx.beginPath();
    ctx.arc(0, 0, 7, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-2, -1);
    ctx.lineTo(-2, -5);
    ctx.moveTo(2, -1);
    ctx.lineTo(2, -5);
    ctx.stroke();
  } else if (item.type === 'drain-shaft') {
    ctx.beginPath();
    ctx.arc(0, 0, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = stroke;
    ctx.font = '700 7px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText('SHAFT', 0, 11);
  } else if (item.type === 'geyser') {
    ctx.beginPath();
    ctx.roundRect(-8, -8, 16, 16, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#E11D48';
    ctx.font = '700 8px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('G', 0, 0.5);
  } else {
    // water-point
    ctx.beginPath();
    ctx.arc(0, 0, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-4, 0);
    ctx.lineTo(4, 0);
    ctx.moveTo(0, -4);
    ctx.lineTo(0, 4);
    ctx.stroke();
  }

  ctx.restore();
}

function traceRoomPolygonPath(
  ctx: CanvasRenderingContext2D,
  poly: Point2D[],
  cam: CameraState
): void {
  ctx.beginPath();
  poly.forEach((pt, idx) => {
    const sp = worldToScreen(pt, cam);
    if (idx === 0) ctx.moveTo(sp.x, sp.y);
    else ctx.lineTo(sp.x, sp.y);
  });
  ctx.closePath();
}

function drawPreviewGhostItems(
  ctx: CanvasRenderingContext2D,
  items: FurnitureItem[],
  cam: CameraState,
  fill: string,
  stroke: string
): void {
  const z = cam.zoomPxPerMm;
  for (const item of items) {
    const scr = worldToScreen({ x: item.x, y: item.y }, cam);
    const w = Math.max(4, item.widthMm * z);
    const d = Math.max(4, item.depthMm * z);
    ctx.save();
    ctx.translate(scr.x, scr.y);
    ctx.rotate((item.rotationDeg * Math.PI) / 180);
    ctx.fillStyle = fill;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.roundRect(-w / 2, -d / 2, w, d, Math.min(4, w * 0.1));
    ctx.fill();
    ctx.stroke();
    if (w > 26 && d > 14) {
      ctx.fillStyle = stroke;
      ctx.font = '700 8.5px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(item.name, 0, 0, w - 4);
    }
    ctx.restore();
  }
}

function drawSwapConnectorArrow(
  ctx: CanvasRenderingContext2D,
  fromPt: Point2D,
  toPt: Point2D,
  label: string
): void {
  const d = dist(fromPt, toPt);
  if (d < 12) return;
  const dir = normalize(sub(toPt, fromPt));
  const n = perpCW(dir);
  const curveAmp = Math.min(48, d * 0.2);
  const mid = {
    x: (fromPt.x + toPt.x) / 2 + n.x * curveAmp,
    y: (fromPt.y + toPt.y) / 2 + n.y * curveAmp,
  };

  ctx.save();
  ctx.strokeStyle = '#059669';
  ctx.fillStyle = '#059669';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([7, 5]);
  ctx.beginPath();
  ctx.moveTo(fromPt.x, fromPt.y);
  ctx.quadraticCurveTo(mid.x, mid.y, toPt.x, toPt.y);
  ctx.stroke();

  const drawHead = (tip: Point2D, tangent: Point2D) => {
    const u = normalize(tangent);
    const p = perpCW(u);
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(tip.x, tip.y);
    ctx.lineTo(tip.x - u.x * 9 + p.x * 5, tip.y - u.y * 9 + p.y * 5);
    ctx.lineTo(tip.x - u.x * 9 - p.x * 5, tip.y - u.y * 9 - p.y * 5);
    ctx.closePath();
    ctx.fill();
  };

  drawHead(toPt, sub(toPt, mid));
  drawHead(fromPt, sub(fromPt, mid));

  const labelPt = {
    x: 0.25 * fromPt.x + 0.5 * mid.x + 0.25 * toPt.x,
    y: 0.25 * fromPt.y + 0.5 * mid.y + 0.25 * toPt.y,
  };
  drawFloatingPill(ctx, labelPt.x, labelPt.y, label, '#059669');
  ctx.restore();
}

function drawRoomSwapDragOverlay(
  ctx: CanvasRenderingContext2D,
  project: FloorPlanProject,
  cam: CameraState,
  swapOverlay: NonNullable<RenderOverlayState['roomSwapOverlay']>
): void {
  const srcRoom = project.rooms.find((r) => r.id === swapOverlay.sourceRoomId);
  if (!srcRoom) return;
  const dstRoom = swapOverlay.targetRoomId
    ? project.rooms.find((r) => r.id === swapOverlay.targetRoomId) ?? null
    : null;

  for (const r of project.rooms) {
    if (r.polygon.length < 3) continue;
    ctx.save();
    traceRoomPolygonPath(ctx, r.polygon, cam);
    if (r.id === srcRoom.id) {
      ctx.fillStyle = 'rgba(37, 99, 235, 0.16)';
      ctx.strokeStyle = '#2563EB';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 4]);
      ctx.fill();
      ctx.stroke();
    } else if (dstRoom && r.id === dstRoom.id) {
      ctx.fillStyle = 'rgba(16, 185, 129, 0.2)';
      ctx.strokeStyle = '#059669';
      ctx.lineWidth = 3;
      ctx.setLineDash([]);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.55)';
      ctx.lineWidth = 1.25;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
    }
    ctx.restore();
  }

  if (dstRoom) {
    if (swapOverlay.targetPreviewItems?.length) {
      drawPreviewGhostItems(
        ctx,
        swapOverlay.targetPreviewItems,
        cam,
        'rgba(16, 185, 129, 0.28)',
        '#047857'
      );
    }
    if (swapOverlay.sourcePreviewItems?.length) {
      drawPreviewGhostItems(
        ctx,
        swapOverlay.sourcePreviewItems,
        cam,
        'rgba(37, 99, 235, 0.22)',
        '#1D4ED8'
      );
    }
    drawSwapConnectorArrow(
      ctx,
      worldToScreen(srcRoom.center, cam),
      worldToScreen(dstRoom.center, cam),
      `Swap ${srcRoom.name} ↔ ${dstRoom.name}`
    );
  }

  // Floating lifted room pill near cursor
  const ptrScr = worldToScreen(swapOverlay.pointerWorld, cam);
  const cardText = dstRoom
    ? `Release to swap ${srcRoom.name} ↔ ${dstRoom.name}`
    : `Moving ${srcRoom.name} · Drop onto any room`;
  drawFloatingPill(
    ctx,
    ptrScr.x,
    ptrScr.y - 26,
    cardText,
    dstRoom ? '#059669' : '#2563EB'
  );
}

function drawRoomSwapPickOverlay(
  ctx: CanvasRenderingContext2D,
  project: FloorPlanProject,
  cam: CameraState,
  sourceRoomId: string,
  hoveredRoomId: string | null
): void {
  const srcRoom = project.rooms.find((r) => r.id === sourceRoomId);
  if (!srcRoom) return;

  for (const r of project.rooms) {
    if (r.polygon.length < 3) continue;
    ctx.save();
    traceRoomPolygonPath(ctx, r.polygon, cam);
    if (r.id === sourceRoomId) {
      ctx.fillStyle = 'rgba(37, 99, 235, 0.16)';
      ctx.strokeStyle = '#2563EB';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 4]);
      ctx.fill();
      ctx.stroke();
    } else if (hoveredRoomId && r.id === hoveredRoomId) {
      ctx.fillStyle = 'rgba(16, 185, 129, 0.2)';
      ctx.strokeStyle = '#059669';
      ctx.lineWidth = 2.5;
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
    }
    ctx.restore();
  }

  if (hoveredRoomId && hoveredRoomId !== sourceRoomId) {
    const dstRoom = project.rooms.find((r) => r.id === hoveredRoomId);
    if (dstRoom) {
      drawSwapConnectorArrow(
        ctx,
        worldToScreen(srcRoom.center, cam),
        worldToScreen(dstRoom.center, cam),
        `Click to swap ${srcRoom.name} ↔ ${dstRoom.name}`
      );
    }
  }
}
