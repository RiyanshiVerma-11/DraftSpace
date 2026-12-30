import { resolveFloorMaterialForRoom, FLOOR_MATERIALS } from '../canvas/materials3d.ts';
import { dist } from './geometry.ts';
import { computePlotMetrics } from './plotGenerator.ts';
import { areaFromSqMm, formatArea, formatLength, fromMm } from './units.ts';
import type { BoqRates, FloorPlanProject, ProjectConfig } from '../types/floorplan.ts';

export interface WallBoqRow {
  role: 'boundary' | 'interior';
  count: number;
  totalLengthMm: number;
  grossSurfaceSqMm: number;
  openingsDeductSqMm: number;
  netPaintSurfaceSqMm: number;
  masonryVolumeM3: number;
}

export interface FlooringBoqRow {
  materialId: string;
  materialLabel: string;
  roomCount: number;
  areaSqMm: number;
}

export interface OpeningBoqRow {
  type: string;
  count: number;
  sampleWidthMm: number;
  sampleHeightMm: number;
}

export interface MepBoqSummary {
  distributionBoards: number;
  switchboards: number;
  ceilingLights: number;
  acUnits: number;
  powerSockets: number;
  waterPoints: number;
  drainShafts: number;
  geysers: number;
  electricalConduitMm: number;
  waterSupplyPipeMm: number;
  drainagePipeMm: number;
}

export interface ProjectBoqReport {
  wallRows: WallBoqRow[];
  floorRows: FlooringBoqRow[];
  openingRows: OpeningBoqRow[];
  pillarCount: number;
  pillarConcreteM3: number;
  totalMasonryVolumeM3: number;
  totalPaintAreaSqMm: number;
  grossPlotAreaSqMm: number;
  netCarpetAreaSqMm: number;
  mep: MepBoqSummary;
}

export const DEFAULT_BOQ_RATES_INR: BoqRates = {
  currency: 'INR',
  brickworkPerM3: 6800,
  plasterPaintPerSqFt: 45,
  floorTilePerSqFt: 115,
  floorWoodPerSqFt: 185,
  floorMarblePerSqFt: 245,
  doorUnit: 14500,
  windowUnit: 9500,
  pillarUnit: 8500,
  switchboardUnit: 3200,
  lightPointUnit: 1100,
  acPointUnit: 3500,
  plumbingPointUnit: 2900,
  pipePerFt: 165,
};

export const DEFAULT_BOQ_RATES_USD: BoqRates = {
  currency: 'USD',
  brickworkPerM3: 115,
  plasterPaintPerSqFt: 2.8,
  floorTilePerSqFt: 7.5,
  floorWoodPerSqFt: 11.5,
  floorMarblePerSqFt: 16,
  doorUnit: 420,
  windowUnit: 310,
  pillarUnit: 290,
  switchboardUnit: 145,
  lightPointUnit: 55,
  acPointUnit: 180,
  plumbingPointUnit: 135,
  pipePerFt: 6.5,
};

export function resolveBoqRates(config: ProjectConfig): BoqRates {
  if (config.boqRates) {
    const base =
      config.boqRates.currency === 'USD'
        ? DEFAULT_BOQ_RATES_USD
        : DEFAULT_BOQ_RATES_INR;
    return { ...base, ...config.boqRates };
  }
  return DEFAULT_BOQ_RATES_INR;
}

export interface BoqCostLine {
  id: string;
  label: string;
  quantityLabel: string;
  rate: number;
  unitLabel: string;
  amount: number;
}

export interface BoqCostBreakdown {
  currency: 'INR' | 'USD';
  rates: BoqRates;
  lines: BoqCostLine[];
  totalCost: number;
  costPerSqFt: number;
  carpetSqFt: number;
}

export function computeProjectBoq(project: FloorPlanProject): ProjectBoqReport {
  const { config, walls, openings, rooms } = project;
  const pillars = project.pillars ?? [];

  const wallGroups: Record<'boundary' | 'interior', WallBoqRow> = {
    boundary: {
      role: 'boundary',
      count: 0,
      totalLengthMm: 0,
      grossSurfaceSqMm: 0,
      openingsDeductSqMm: 0,
      netPaintSurfaceSqMm: 0,
      masonryVolumeM3: 0,
    },
    interior: {
      role: 'interior',
      count: 0,
      totalLengthMm: 0,
      grossSurfaceSqMm: 0,
      openingsDeductSqMm: 0,
      netPaintSurfaceSqMm: 0,
      masonryVolumeM3: 0,
    },
  };

  for (const w of walls) {
    if (w.role === 'divider') continue;
    const lenMm = dist(w.start, w.end);
    if (lenMm < 20) continue;
    const row = wallGroups[w.role];
    row.count += 1;
    row.totalLengthMm += lenMm;

    const oneSideAreaSqMm = lenMm * w.heightMm;
    const bothSidesSqMm = oneSideAreaSqMm * 2;
    row.grossSurfaceSqMm += bothSidesSqMm;

    const wallOpenings = openings.filter((o) => o.wallId === w.id);
    const opAreaOneSide = wallOpenings.reduce(
      (sum, o) => sum + o.widthMm * o.heightMm,
      0
    );
    row.openingsDeductSqMm += opAreaOneSide * 2;

    const netOneSideMm2 = Math.max(0, oneSideAreaSqMm - opAreaOneSide);
    const volM3 =
      (netOneSideMm2 * w.thicknessMm) / 1_000_000_000;
    row.masonryVolumeM3 += volM3;
  }

  wallGroups.boundary.netPaintSurfaceSqMm = Math.max(
    0,
    wallGroups.boundary.grossSurfaceSqMm - wallGroups.boundary.openingsDeductSqMm
  );
  wallGroups.interior.netPaintSurfaceSqMm = Math.max(
    0,
    wallGroups.interior.grossSurfaceSqMm - wallGroups.interior.openingsDeductSqMm
  );

  const floorMap = new Map<string, FlooringBoqRow>();
  for (const r of rooms) {
    const matId = resolveFloorMaterialForRoom(r.type, r.materialId);
    const label =
      FLOOR_MATERIALS.find((m) => m.id === matId)?.label ?? 'Standard Finish';
    const existing = floorMap.get(matId);
    if (existing) {
      existing.roomCount += 1;
      existing.areaSqMm += r.areaSqMm;
    } else {
      floorMap.set(matId, {
        materialId: matId,
        materialLabel: label,
        roomCount: 1,
        areaSqMm: r.areaSqMm,
      });
    }
  }

  const opMap = new Map<string, OpeningBoqRow>();
  for (const o of openings) {
    const prev = opMap.get(o.type);
    if (prev) {
      prev.count += 1;
    } else {
      opMap.set(o.type, {
        type: o.type,
        count: 1,
        sampleWidthMm: o.widthMm,
        sampleHeightMm: o.heightMm,
      });
    }
  }

  let pillarConcreteM3 = 0;
  for (const p of pillars) {
    const areaMm2 =
      p.shape === 'round'
        ? Math.PI * (p.widthMm / 2) * (p.depthMm / 2)
        : p.widthMm * p.depthMm;
    pillarConcreteM3 += (areaMm2 * p.heightMm) / 1_000_000_000;
  }

  const metrics = computePlotMetrics(config);
  const detectedCarpetSum = rooms.reduce((s, r) => s + r.areaSqMm, 0);

  const mepItems = project.mepItems ?? [];
  const mepRuns = project.mepRuns ?? [];
  const mep: MepBoqSummary = {
    distributionBoards: mepItems.filter((m) => m.type === 'distribution-board').length,
    switchboards: mepItems.filter((m) => m.type === 'switchboard').length,
    ceilingLights: mepItems.filter((m) => m.type === 'ceiling-light').length,
    acUnits: mepItems.filter((m) => m.type === 'ac-unit').length,
    powerSockets: mepItems.filter((m) => m.type === 'power-socket').length,
    waterPoints: mepItems.filter((m) => m.type === 'water-point').length,
    drainShafts: mepItems.filter((m) => m.type === 'drain-shaft').length,
    geysers: mepItems.filter((m) => m.type === 'geyser').length,
    electricalConduitMm: mepRuns
      .filter((r) => r.type === 'electrical-conduit')
      .reduce((s, r) => s + dist(r.start, r.end), 0),
    waterSupplyPipeMm: mepRuns
      .filter((r) => r.type === 'water-supply')
      .reduce((s, r) => s + dist(r.start, r.end), 0),
    drainagePipeMm: mepRuns
      .filter((r) => r.type === 'drainage')
      .reduce((s, r) => s + dist(r.start, r.end), 0),
  };

  return {
    wallRows: [wallGroups.boundary, wallGroups.interior],
    floorRows: Array.from(floorMap.values()),
    openingRows: Array.from(opMap.values()),
    pillarCount: pillars.length,
    pillarConcreteM3,
    totalMasonryVolumeM3:
      wallGroups.boundary.masonryVolumeM3 + wallGroups.interior.masonryVolumeM3,
    totalPaintAreaSqMm:
      wallGroups.boundary.netPaintSurfaceSqMm +
      wallGroups.interior.netPaintSurfaceSqMm,
    grossPlotAreaSqMm: metrics.grossAreaSqMm,
    netCarpetAreaSqMm:
      detectedCarpetSum > 0 ? detectedCarpetSum : metrics.netInnerAreaSqMm,
    mep,
  };
}

export function computeBoqCostBreakdown(
  project: FloorPlanProject
): BoqCostBreakdown {
  const report = computeProjectBoq(project);
  const rates = resolveBoqRates(project.config);

  const paintSqFt = areaFromSqMm(report.totalPaintAreaSqMm, 'ft');
  const carpetSqFt = areaFromSqMm(report.netCarpetAreaSqMm, 'ft');

  // Split flooring areas by material rate bucket
  let tileSqFt = 0;
  let woodSqFt = 0;
  let marbleSqFt = 0;
  for (const fr of report.floorRows) {
    const areaFt = areaFromSqMm(fr.areaSqMm, 'ft');
    if (fr.materialId === 'oak-wood' || fr.materialId === 'walnut-wood') {
      woodSqFt += areaFt;
    } else if (fr.materialId === 'marble-white') {
      marbleSqFt += areaFt;
    } else {
      tileSqFt += areaFt;
    }
  }
  if (report.floorRows.length === 0) {
    tileSqFt = carpetSqFt;
  }

  const doorCount = report.openingRows
    .filter((o) => !o.type.startsWith('window'))
    .reduce((s, o) => s + o.count, 0);
  const windowCount = report.openingRows
    .filter((o) => o.type.startsWith('window'))
    .reduce((s, o) => s + o.count, 0);

  const lightAndSocketCount =
    report.mep.ceilingLights + report.mep.powerSockets;
  const plumbingCount =
    report.mep.waterPoints + report.mep.drainShafts + report.mep.geysers;
  const totalPipeFt = fromMm(
    report.mep.electricalConduitMm +
      report.mep.waterSupplyPipeMm +
      report.mep.drainagePipeMm,
    'ft'
  );

  const lines: BoqCostLine[] = [
    {
      id: 'brickwork',
      label: 'Wall Brickwork & Masonry',
      quantityLabel: `${report.totalMasonryVolumeM3.toFixed(2)} m³`,
      rate: rates.brickworkPerM3,
      unitLabel: '/ m³',
      amount: report.totalMasonryVolumeM3 * rates.brickworkPerM3,
    },
    {
      id: 'plaster-paint',
      label: 'Wall Plastering & Paint (2 sides)',
      quantityLabel: `${paintSqFt.toFixed(0)} sq ft`,
      rate: rates.plasterPaintPerSqFt,
      unitLabel: '/ sq ft',
      amount: paintSqFt * rates.plasterPaintPerSqFt,
    },
  ];

  if (tileSqFt > 0) {
    lines.push({
      id: 'floor-tile',
      label: 'Ceramic / Terrazzo Flooring',
      quantityLabel: `${tileSqFt.toFixed(0)} sq ft`,
      rate: rates.floorTilePerSqFt,
      unitLabel: '/ sq ft',
      amount: tileSqFt * rates.floorTilePerSqFt,
    });
  }
  if (woodSqFt > 0) {
    lines.push({
      id: 'floor-wood',
      label: 'Hardwood Plank Flooring',
      quantityLabel: `${woodSqFt.toFixed(0)} sq ft`,
      rate: rates.floorWoodPerSqFt,
      unitLabel: '/ sq ft',
      amount: woodSqFt * rates.floorWoodPerSqFt,
    });
  }
  if (marbleSqFt > 0) {
    lines.push({
      id: 'floor-marble',
      label: 'Marble Stone Flooring',
      quantityLabel: `${marbleSqFt.toFixed(0)} sq ft`,
      rate: rates.floorMarblePerSqFt,
      unitLabel: '/ sq ft',
      amount: marbleSqFt * rates.floorMarblePerSqFt,
    });
  }

  lines.push(
    {
      id: 'doors',
      label: 'Doors & Frames Supply/Install',
      quantityLabel: `${doorCount} nos`,
      rate: rates.doorUnit,
      unitLabel: '/ unit',
      amount: doorCount * rates.doorUnit,
    },
    {
      id: 'windows',
      label: 'Windows & Ventilators',
      quantityLabel: `${windowCount} nos`,
      rate: rates.windowUnit,
      unitLabel: '/ unit',
      amount: windowCount * rates.windowUnit,
    },
    {
      id: 'pillars',
      label: 'RCC Structural Columns',
      quantityLabel: `${report.pillarCount} nos`,
      rate: rates.pillarUnit,
      unitLabel: '/ col',
      amount: report.pillarCount * rates.pillarUnit,
    },
    {
      id: 'mep-switchboards',
      label: 'MEP Switchboards & Panels',
      quantityLabel: `${report.mep.switchboards + report.mep.distributionBoards} nos`,
      rate: rates.switchboardUnit,
      unitLabel: '/ unit',
      amount: (report.mep.switchboards + report.mep.distributionBoards) * rates.switchboardUnit,
    },
    {
      id: 'mep-lights-sockets',
      label: 'Lights & Power Sockets',
      quantityLabel: `${lightAndSocketCount} pts`,
      rate: rates.lightPointUnit,
      unitLabel: '/ pt',
      amount: lightAndSocketCount * rates.lightPointUnit,
    },
    {
      id: 'mep-ac',
      label: 'Split AC Points & Wiring',
      quantityLabel: `${report.mep.acUnits} nos`,
      rate: rates.acPointUnit,
      unitLabel: '/ unit',
      amount: report.mep.acUnits * rates.acPointUnit,
    },
    {
      id: 'mep-plumbing',
      label: 'Plumbing Points, Shafts & Geysers',
      quantityLabel: `${plumbingCount} pts`,
      rate: rates.plumbingPointUnit,
      unitLabel: '/ pt',
      amount: plumbingCount * rates.plumbingPointUnit,
    },
    {
      id: 'mep-pipes',
      label: 'Conduit & Piping Runs',
      quantityLabel: `${totalPipeFt.toFixed(1)} ft`,
      rate: rates.pipePerFt,
      unitLabel: '/ ft',
      amount: totalPipeFt * rates.pipePerFt,
    }
  );

  const totalCost = lines.reduce((s, l) => s + l.amount, 0);
  const costPerSqFt = carpetSqFt > 0 ? totalCost / carpetSqFt : 0;

  return {
    currency: rates.currency,
    rates,
    lines,
    totalCost,
    costPerSqFt,
    carpetSqFt,
  };
}

export function buildBoqCsv(project: FloorPlanProject): string {
  const report = computeProjectBoq(project);
  const costs = computeBoqCostBreakdown(project);
  const unit = project.config.unit;
  const lines: string[] = [
    `DraftSpace Bill of Quantities,${JSON.stringify(project.name)}`,
    `Plot Unit,${unit}`,
    `Currency,${costs.currency}`,
    `Gross Plot Area,${formatArea(report.grossPlotAreaSqMm, unit)}`,
    `Net Carpet Area,${formatArea(report.netCarpetAreaSqMm, unit)}`,
    '',
    'WALLS SUMMARY,Segments,Total Length,Net Paint Area (2 sides),Masonry Volume (m3)',
  ];

  for (const wr of report.wallRows) {
    lines.push(
      `${wr.role.toUpperCase()} WALLS,${wr.count},${formatLength(wr.totalLengthMm, unit)},${formatArea(wr.netPaintSurfaceSqMm, unit)},${wr.masonryVolumeM3.toFixed(2)}`
    );
  }

  lines.push('');
  lines.push('FLOORING BY MATERIAL,Rooms,Total Area');
  for (const fr of report.floorRows) {
    lines.push(
      `${fr.materialLabel},${fr.roomCount},${areaFromSqMm(fr.areaSqMm, unit).toFixed(1)} sq ${unit}`
    );
  }

  lines.push('');
  lines.push('DOORS & WINDOWS SCHEDULE,Quantity,Width,Height');
  for (const or of report.openingRows) {
    lines.push(
      `${or.type},${or.count},${fromMm(or.sampleWidthMm, unit).toFixed(2)} ${unit},${fromMm(or.sampleHeightMm, unit).toFixed(2)} ${unit}`
    );
  }

  lines.push('');
  lines.push(
    `STRUCTURAL PILLARS,${report.pillarCount},Concrete Volume (m3),${report.pillarConcreteM3.toFixed(2)}`
  );

  lines.push('');
  lines.push('ESTIMATED COST BREAKDOWN,Quantity,Unit Rate,Estimated Amount');
  for (const cl of costs.lines) {
    lines.push(
      `${JSON.stringify(cl.label)},${JSON.stringify(cl.quantityLabel)},${cl.rate.toFixed(2)},${cl.amount.toFixed(2)}`
    );
  }
  lines.push(`TOTAL ESTIMATED COST,,,${costs.totalCost.toFixed(2)}`);

  return lines.join('\n');
}
