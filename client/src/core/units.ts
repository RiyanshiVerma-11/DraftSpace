import type { ProjectConfig, UnitType } from '../types/floorplan.ts';

export const UNIT_TO_MM: Record<UnitType, number> = {
  mm: 1,
  cm: 10,
  m: 1000,
  in: 25.4,
  ft: 304.8,
};

export const UNIT_LABELS: Record<UnitType, string> = {
  mm: 'Millimeters (mm)',
  cm: 'Centimeters (cm)',
  m: 'Meters (m)',
  in: 'Inches (in)',
  ft: 'Feet (ft)',
};

export const UNIT_SHORT: Record<UnitType, string> = {
  mm: 'mm',
  cm: 'cm',
  m: 'm',
  in: 'in',
  ft: 'ft',
};

export const AREA_UNIT_SHORT: Record<UnitType, string> = {
  mm: 'sq mm',
  cm: 'sq cm',
  m: 'sq m',
  in: 'sq in',
  ft: 'sq ft',
};

export function toMm(value: number, unit: UnitType): number {
  if (!Number.isFinite(value)) return 0;
  return value * UNIT_TO_MM[unit];
}

export function fromMm(mm: number, unit: UnitType): number {
  if (!Number.isFinite(mm)) return 0;
  return mm / UNIT_TO_MM[unit];
}

export function roundForUnit(value: number, unit: UnitType): number {
  const decimals = unit === 'mm' ? 0 : unit === 'cm' || unit === 'in' ? 1 : 2;
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function formatLength(
  mm: number,
  unit: UnitType,
  options?: { showUnit?: boolean; feetInches?: boolean; precision?: number }
): string {
  const showUnit = options?.showUnit ?? true;

  if (unit === 'ft' && options?.feetInches) {
    const sign = mm < 0 ? '-' : '';
    const totalInches = Math.round(Math.abs(mm) / 25.4);
    const feet = Math.floor(totalInches / 12);
    const inches = totalInches % 12;
    return `${sign}${feet}' ${inches}"`;
  }

  const converted = fromMm(mm, unit);
  const precision =
    options?.precision ??
    (unit === 'mm' ? 0 : unit === 'cm' || unit === 'in' ? 1 : 2);
  const formatted = Number(converted.toFixed(precision)).toString();
  return showUnit ? `${formatted} ${UNIT_SHORT[unit]}` : formatted;
}

export function areaFromSqMm(sqMm: number, unit: UnitType): number {
  const factor = UNIT_TO_MM[unit];
  return sqMm / (factor * factor);
}

export function formatArea(sqMm: number, unit: UnitType): string {
  const val = areaFromSqMm(Math.max(0, sqMm), unit);
  const decimals = unit === 'mm' || unit === 'cm' ? 0 : 1;
  const formatted = val.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${formatted} ${AREA_UNIT_SHORT[unit]}`;
}

export function getDefaultConfigForUnit(unit: UnitType): ProjectConfig {
  switch (unit) {
    case 'ft':
      return {
        unit: 'ft',
        useFeetInches: false,
        breadthMm: toMm(30, 'ft'),
        lengthMm: toMm(40, 'ft'),
        facing: 'east',
        orientationMode: 'front-bottom',
        showSunlight: true,
        plotShape: 'rectangle',
        lShapeCutout: {
          widthMm: toMm(12, 'ft'),
          depthMm: toMm(14, 'ft'),
          corner: 'tr',
        },
        boundaryWallWidthMm: toMm(0.75, 'ft'), // 9 inches
        innerWallWidthMm: toMm(0.38, 'ft'), // ~4.5 inches
        defaultWallHeightMm: toMm(10, 'ft'),
        defaultDoorHeightMm: toMm(7, 'ft'),
      };
    case 'in':
      return {
        unit: 'in',
        useFeetInches: false,
        breadthMm: toMm(360, 'in'),
        lengthMm: toMm(480, 'in'),
        facing: 'east',
        orientationMode: 'front-bottom',
        showSunlight: true,
        plotShape: 'rectangle',
        lShapeCutout: {
          widthMm: toMm(144, 'in'),
          depthMm: toMm(168, 'in'),
          corner: 'tr',
        },
        boundaryWallWidthMm: toMm(9, 'in'),
        innerWallWidthMm: toMm(4.5, 'in'),
        defaultWallHeightMm: toMm(120, 'in'),
        defaultDoorHeightMm: toMm(84, 'in'),
      };
    case 'cm':
      return {
        unit: 'cm',
        useFeetInches: false,
        breadthMm: toMm(900, 'cm'),
        lengthMm: toMm(1200, 'cm'),
        facing: 'east',
        orientationMode: 'front-bottom',
        showSunlight: true,
        plotShape: 'rectangle',
        lShapeCutout: {
          widthMm: toMm(350, 'cm'),
          depthMm: toMm(420, 'cm'),
          corner: 'tr',
        },
        boundaryWallWidthMm: toMm(23, 'cm'),
        innerWallWidthMm: toMm(11.5, 'cm'),
        defaultWallHeightMm: toMm(300, 'cm'),
        defaultDoorHeightMm: toMm(210, 'cm'),
      };
    case 'm':
      return {
        unit: 'm',
        useFeetInches: false,
        breadthMm: toMm(9, 'm'),
        lengthMm: toMm(12, 'm'),
        facing: 'east',
        orientationMode: 'front-bottom',
        showSunlight: true,
        plotShape: 'rectangle',
        lShapeCutout: {
          widthMm: toMm(3.5, 'm'),
          depthMm: toMm(4.2, 'm'),
          corner: 'tr',
        },
        boundaryWallWidthMm: toMm(0.23, 'm'),
        innerWallWidthMm: toMm(0.115, 'm'),
        defaultWallHeightMm: toMm(3, 'm'),
        defaultDoorHeightMm: toMm(2.1, 'm'),
      };
    case 'mm':
    default:
      return {
        unit: 'mm',
        useFeetInches: false,
        breadthMm: 9000,
        lengthMm: 12000,
        facing: 'east',
        orientationMode: 'front-bottom',
        showSunlight: true,
        plotShape: 'rectangle',
        lShapeCutout: {
          widthMm: 3500,
          depthMm: 4200,
          corner: 'tr',
        },
        boundaryWallWidthMm: 230,
        innerWallWidthMm: 115,
        defaultWallHeightMm: 3000,
        defaultDoorHeightMm: 2100,
      };
  }
}

export interface AdaptiveGridStep {
  minorMm: number;
  majorMm: number;
}

export function getAdaptiveGridStepMm(
  unit: UnitType,
  pixelsPerMm: number
): AdaptiveGridStep {
  const candidatesMm: number[] =
    unit === 'ft' || unit === 'in'
      ? [
          toMm(1, 'in'),
          toMm(3, 'in'),
          toMm(6, 'in'),
          toMm(1, 'ft'),
          toMm(2, 'ft'),
          toMm(5, 'ft'),
          toMm(10, 'ft'),
          toMm(25, 'ft'),
        ]
      : [10, 50, 100, 250, 500, 1000, 2000, 5000, 10000];

  const minPxSpacing = 16;
  let minorMm = candidatesMm[candidatesMm.length - 1];
  for (const step of candidatesMm) {
    if (step * pixelsPerMm >= minPxSpacing) {
      minorMm = step;
      break;
    }
  }

  const multiplier = unit === 'ft' || unit === 'in' ? 5 : 5;
  return {
    minorMm,
    majorMm: minorMm * multiplier,
  };
}

export function getPlotPresetsForUnit(
  unit: UnitType
): Array<{ label: string; breadth: number; length: number }> {
  switch (unit) {
    case 'ft':
      return [
        { label: '20 × 30 ft', breadth: 20, length: 30 },
        { label: '30 × 40 ft', breadth: 30, length: 40 },
        { label: '40 × 60 ft', breadth: 40, length: 60 },
        { label: '50 × 80 ft', breadth: 50, length: 80 },
      ];
    case 'in':
      return [
        { label: '240 × 360 in', breadth: 240, length: 360 },
        { label: '360 × 480 in', breadth: 360, length: 480 },
        { label: '480 × 720 in', breadth: 480, length: 720 },
      ];
    case 'cm':
      return [
        { label: '600 × 900 cm', breadth: 600, length: 900 },
        { label: '900 × 1200 cm', breadth: 900, length: 1200 },
        { label: '1200 × 1800 cm', breadth: 1200, length: 1800 },
      ];
    case 'm':
      return [
        { label: '6 × 9 m', breadth: 6, length: 9 },
        { label: '9 × 12 m', breadth: 9, length: 12 },
        { label: '12 × 18 m', breadth: 12, length: 18 },
      ];
    case 'mm':
      return [
        { label: '6000 × 9000 mm', breadth: 6000, length: 9000 },
        { label: '9000 × 12000 mm', breadth: 9000, length: 12000 },
        { label: '12000 × 18000 mm', breadth: 12000, length: 18000 },
      ];
  }
}
