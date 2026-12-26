import { jsPDF } from 'jspdf';
import { renderFloorPlan2D } from '../canvas/renderer2d.ts';
import { getMiteredWallPolygons } from './geometry.ts';
import { computePlotMetrics } from './plotGenerator.ts';
import { resolveFloorStairAssemblies } from './stairs.ts';
import {
  buildKitchenCabinetSpec,
  getKitchenCabinetWorldArms,
  isKitchenCabinetItem,
} from './kitchenCabinets.ts';
import { formatArea, formatLength } from './units.ts';
import type { FloorPlanProject } from '../types/floorplan.ts';

function sanitizeFileBase(name: string): string {
  return (
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'floor-plan'
  );
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function renderBlueprintCanvas(
  project: FloorPlanProject,
  widthPx = 2200,
  heightPx = 1500
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext('2d')!;

  const footerH = 120;
  const drawH = heightPx - footerH;

  let minX = 0;
  let minY = 0;
  let maxX = project.config.breadthMm;
  let maxY = project.config.lengthMm;
  for (const w of project.walls) {
    minX = Math.min(minX, w.start.x, w.end.x);
    minY = Math.min(minY, w.start.y, w.end.y);
    maxX = Math.max(maxX, w.start.x, w.end.x);
    maxY = Math.max(maxY, w.start.y, w.end.y);
  }

  const spanX = Math.max(1000, maxX - minX);
  const spanY = Math.max(1000, maxY - minY);
  const pad = 160;
  const zoom = Math.min((widthPx - pad * 2) / spanX, (drawH - pad * 2) / spanY);
  const panX = (widthPx - spanX * zoom) / 2 - minX * zoom;
  const panY = (drawH - spanY * zoom) / 2 - minY * zoom;

  renderFloorPlan2D(
    ctx,
    widthPx,
    drawH,
    project,
    { panX, panY, zoomPxPerMm: zoom },
    {
      gridEnabled: true,
      dimensionsEnabled: true,
      backgroundHex: '#FFFFFF',
    }
  );

  // Architectural Title Block Footer
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, drawH, widthPx, footerH);

  const cfg = project.config;
  const metrics = computePlotMetrics(cfg);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 28px "Plus Jakarta Sans", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(project.name, 48, drawH + 42);

  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 18px "JetBrains Mono", monospace';
  const metaLine = [
    `Plot: ${formatLength(cfg.breadthMm, cfg.unit)} × ${formatLength(cfg.lengthMm, cfg.unit)}`,
    `Facing: ${cfg.facing.toUpperCase()}`,
    `Boundary Wall: ${formatLength(cfg.boundaryWallWidthMm, cfg.unit)}`,
    `Inner Wall: ${formatLength(cfg.innerWallWidthMm, cfg.unit)}`,
    `Usable Area: ${formatArea(metrics.netInnerAreaSqMm, cfg.unit)}`,
  ].join('   |   ');
  ctx.fillText(metaLine, 48, drawH + 86);

  return canvas;
}

export function exportAsPng(project: FloorPlanProject): void {
  const canvas = renderBlueprintCanvas(project);
  canvas.toBlob((blob) => {
    if (blob) {
      triggerDownload(blob, `${sanitizeFileBase(project.name)}-floorplan.png`);
    }
  }, 'image/png');
}

export function buildFloorPlanSvg(project: FloorPlanProject): string {
  const { config, walls, rooms, furniture } = project;
  const pad = 1000;
  const minX = -pad;
  const minY = -pad;
  const vbW = config.breadthMm + pad * 2;
  const vbH = config.lengthMm + pad * 2;
  const mitered = getMiteredWallPolygons(walls);

  const roomEls = rooms
    .map((r) => {
      const pts = r.polygon.map((p) => `${p.x},${p.y}`).join(' ');
      return `<polygon points="${pts}" fill="#f8fafc" stroke="#e2e8f0" stroke-width="20"/>
      <text x="${r.center.x}" y="${r.center.y}" font-family="sans-serif" font-size="220" text-anchor="middle" fill="#0f172a">${escapeXml(r.name)}</text>`;
    })
    .join('\n');

  const wallEls = walls
    .map((w) => {
      const poly = mitered.get(w.id);
      if (!poly) return '';
      const pts = poly.map((p) => `${p.x},${p.y}`).join(' ');
      const fill = w.role === 'boundary' ? '#1e293b' : '#475569';
      return `<polygon id="${w.id}" points="${pts}" fill="${fill}" />`;
    })
    .join('\n');

  const { assemblies: stairAsms, consumedIds: stairIds } =
    resolveFloorStairAssemblies(furniture);
  const furnEls = [
    ...furniture
      .filter((f) => !stairIds.has(f.id))
      .map((f) => {
        if (isKitchenCabinetItem(f)) {
          const spec = buildKitchenCabinetSpec(f);
          const pts = spec.outlineLocal.map((p) => `${p.x},${p.y}`).join(' ');
          return `<g transform="translate(${f.x}, ${f.y}) rotate(${f.rotationDeg})">
          <polygon points="${pts}" fill="#f1f5f9" stroke="#64748b" stroke-width="25" />
        </g>`;
        }
        return `<g transform="translate(${f.x}, ${f.y}) rotate(${f.rotationDeg})">
          <rect x="${-f.widthMm / 2}" y="${-f.depthMm / 2}" width="${f.widthMm}" height="${f.depthMm}" fill="#f1f5f9" stroke="#64748b" stroke-width="25" />
        </g>`;
      }),
    ...stairAsms.flatMap((asm) => [
      ...asm.landings.map(
        (l) =>
          `<g transform="translate(${l.center.x}, ${l.center.y}) rotate(${l.rotationDeg})">
          <rect x="${-l.widthMm / 2}" y="${-l.depthMm / 2}" width="${l.widthMm}" height="${l.depthMm}" fill="#eff6ff" stroke="#64748b" stroke-width="25" />
        </g>`
      ),
      ...asm.flights.map(
        (f) =>
          `<g transform="translate(${f.center.x}, ${f.center.y}) rotate(${f.rotationDeg})">
          <rect x="${-f.widthMm / 2}" y="${-f.runLengthMm / 2}" width="${f.widthMm}" height="${f.runLengthMm}" fill="#f8fafc" stroke="#64748b" stroke-width="25" />
        </g>`
      ),
    ]),
  ].join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minY} ${vbW} ${vbH}" width="1600" height="1200">
  <rect x="${minX}" y="${minY}" width="${vbW}" height="${vbH}" fill="#ffffff" />
  <g id="rooms">${roomEls}</g>
  <g id="furniture">${furnEls}</g>
  <g id="walls">${wallEls}</g>
</svg>`;
}

export function exportAsSvg(project: FloorPlanProject): void {
  const svg = buildFloorPlanSvg(project);
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  triggerDownload(blob, `${sanitizeFileBase(project.name)}-floorplan.svg`);
}

export function exportAsPdf(project: FloorPlanProject): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const canvas = renderBlueprintCanvas(project, 2100, 1380);
  const dataUrl = canvas.toDataURL('image/png');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(`DraftSpace Architectural Sheet — ${project.name}`, 12, 13);

  doc.addImage(dataUrl, 'PNG', 12, 18, 273, 179);

  // Room schedule summary if rooms exist
  if (project.rooms.length > 0) {
    doc.addPage();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text(`Room & Plot Schedule — ${project.name}`, 14, 18);

    const cfg = project.config;
    const metrics = computePlotMetrics(cfg);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text(
      `Plot: ${formatLength(cfg.breadthMm, cfg.unit)} × ${formatLength(cfg.lengthMm, cfg.unit)}  |  Facing: ${cfg.facing.toUpperCase()}  |  Boundary Wall: ${formatLength(cfg.boundaryWallWidthMm, cfg.unit)}  |  Inner Wall: ${formatLength(cfg.innerWallWidthMm, cfg.unit)}`,
      14,
      26
    );
    doc.text(
      `Gross Area: ${formatArea(metrics.grossAreaSqMm, cfg.unit)}  |  Usable Inner Area: ${formatArea(metrics.netInnerAreaSqMm, cfg.unit)}`,
      14,
      32
    );

    let y = 44;
    doc.setFont('helvetica', 'bold');
    doc.text('Room Name', 14, y);
    doc.text('Type', 90, y);
    doc.text('Clear Dimensions', 140, y);
    doc.text('Carpet Area', 210, y);
    doc.line(14, y + 2, 270, y + 2);
    y += 9;

    doc.setFont('helvetica', 'normal');
    for (const r of project.rooms) {
      doc.text(r.name, 14, y);
      doc.text(r.type, 90, y);
      doc.text(
        `${formatLength(r.widthMm, cfg.unit)} × ${formatLength(r.heightMm, cfg.unit)}`,
        140,
        y
      );
      doc.text(formatArea(r.areaSqMm, cfg.unit), 210, y);
      y += 8;
      if (y > 190) {
        doc.addPage();
        y = 20;
      }
    }
  }

  doc.save(`${sanitizeFileBase(project.name)}-sheet.pdf`);
}

export function buildObj3DMeshString(project: FloorPlanProject): string {
  const lines: string[] = [
    `# DraftSpace 3D Wavefront OBJ Export - ${project.name}`,
    `# Units: meters`,
    `o ${sanitizeFileBase(project.name)}`,
  ];
  let vOffset = 1;

  const pushBox = (
    cxM: number,
    yBottomM: number,
    czM: number,
    wM: number,
    hM: number,
    dM: number
  ) => {
    const hw = wM / 2;
    const hd = dM / 2;
    const y0 = yBottomM;
    const y1 = yBottomM + hM;
    const verts: Array<[number, number, number]> = [
      [cxM - hw, y0, czM - hd],
      [cxM + hw, y0, czM - hd],
      [cxM + hw, y0, czM + hd],
      [cxM - hw, y0, czM + hd],
      [cxM - hw, y1, czM - hd],
      [cxM + hw, y1, czM - hd],
      [cxM + hw, y1, czM + hd],
      [cxM - hw, y1, czM + hd],
    ];
    for (const [vx, vy, vz] of verts) {
      lines.push(`v ${vx.toFixed(4)} ${vy.toFixed(4)} ${vz.toFixed(4)}`);
    }
    const i = vOffset;
    lines.push(
      `f ${i} ${i + 1} ${i + 2} ${i + 3}`,
      `f ${i + 4} ${i + 7} ${i + 6} ${i + 5}`,
      `f ${i} ${i + 4} ${i + 5} ${i + 1}`,
      `f ${i + 1} ${i + 5} ${i + 6} ${i + 2}`,
      `f ${i + 2} ${i + 6} ${i + 7} ${i + 3}`,
      `f ${i + 3} ${i + 7} ${i + 4} ${i}`
    );
    vOffset += 8;
  };

  const floors =
    project.floors && project.floors.length > 0
      ? project.floors
      : [
          {
            id: 'floor-0',
            name: 'Ground Floor',
            levelIndex: 0,
            floorHeightMm: project.config.defaultWallHeightMm,
            walls: project.walls,
            openings: project.openings,
            rooms: project.rooms,
            furniture: project.furniture,
            pillars: project.pillars ?? [],
          },
        ];

  let baseYM = 0;
  for (const fl of floors) {
    lines.push(`g floor_${fl.levelIndex}`);
    // Floor slab
    pushBox(
      (project.config.breadthMm * 0.001) / 2,
      baseYM - 0.04,
      (project.config.lengthMm * 0.001) / 2,
      project.config.breadthMm * 0.001,
      0.04,
      project.config.lengthMm * 0.001
    );

    const polyMap = getMiteredWallPolygons(fl.walls);
    for (const w of fl.walls) {
      if (w.role === 'divider') continue;
      const poly = polyMap.get(w.id);
      if (!poly || poly.length < 3) continue;
      const hM = w.heightMm * 0.001;
      const n = poly.length;
      for (const p of poly) {
        lines.push(
          `v ${(p.x * 0.001).toFixed(4)} ${baseYM.toFixed(4)} ${(p.y * 0.001).toFixed(4)}`
        );
      }
      for (const p of poly) {
        lines.push(
          `v ${(p.x * 0.001).toFixed(4)} ${(baseYM + hM).toFixed(4)} ${(p.y * 0.001).toFixed(4)}`
        );
      }
      const b = vOffset;
      lines.push(`f ${Array.from({ length: n }, (_, k) => b + k).join(' ')}`);
      lines.push(
        `f ${Array.from({ length: n }, (_, k) => b + n + (n - 1 - k)).join(' ')}`
      );
      for (let k = 0; k < n; k++) {
        const next = (k + 1) % n;
        lines.push(`f ${b + k} ${b + next} ${b + n + next} ${b + n + k}`);
      }
      vOffset += n * 2;
    }

    for (const p of fl.pillars ?? []) {
      pushBox(
        p.x * 0.001,
        baseYM,
        p.y * 0.001,
        p.widthMm * 0.001,
        p.heightMm * 0.001,
        p.depthMm * 0.001
      );
    }

    const { assemblies: objStairs, consumedIds: objStairIds } =
      resolveFloorStairAssemblies(fl.furniture);
    for (const item of fl.furniture) {
      if (objStairIds.has(item.id)) continue;
      if (isKitchenCabinetItem(item)) {
        for (const arm of getKitchenCabinetWorldArms(item)) {
          const rot = Math.abs(arm.rotationDeg % 180) === 90;
          pushBox(
            arm.cx * 0.001,
            baseYM,
            arm.cy * 0.001,
            (rot ? arm.sizeY : arm.sizeX) * 0.001,
            item.heightMm * 0.001,
            (rot ? arm.sizeX : arm.sizeY) * 0.001
          );
        }
        continue;
      }
      pushBox(
        item.x * 0.001,
        baseYM,
        item.y * 0.001,
        item.widthMm * 0.001,
        item.heightMm * 0.001,
        item.depthMm * 0.001
      );
    }
    for (const asm of objStairs) {
      for (const l of asm.landings) {
        const elevM = l.elevMm * 0.001;
        pushBox(
          l.center.x * 0.001,
          baseYM + Math.max(0, elevM - 0.16),
          l.center.y * 0.001,
          l.widthMm * 0.001,
          0.16,
          l.depthMm * 0.001
        );
      }
      for (const f of asm.flights) {
        const y0 = f.baseElevMm * 0.001;
        const y1 = f.topElevMm * 0.001;
        pushBox(
          f.center.x * 0.001,
          baseYM + y0,
          f.center.y * 0.001,
          f.widthMm * 0.001,
          Math.max(0.2, y1 - y0),
          f.runLengthMm * 0.001
        );
      }
    }

    baseYM += fl.floorHeightMm * 0.001;
  }

  return lines.join('\n');
}

export function exportAsObj3D(project: FloorPlanProject): void {
  const obj = buildObj3DMeshString(project);
  const blob = new Blob([obj], { type: 'text/plain;charset=utf-8' });
  triggerDownload(blob, `${sanitizeFileBase(project.name)}-3d.obj`);
}

export function exportAsJson(project: FloorPlanProject): void {
  const blob = new Blob([JSON.stringify(project, null, 2)], {
    type: 'application/json',
  });
  triggerDownload(blob, `${sanitizeFileBase(project.name)}.floorplan.json`);
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
