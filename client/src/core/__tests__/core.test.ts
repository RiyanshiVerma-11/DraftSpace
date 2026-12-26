import { describe, expect, it } from 'vitest';
import {
  formatArea,
  formatLength,
  fromMm,
  getDefaultConfigForUnit,
  toMm,
} from '../units.ts';
import {
  getCompassMapping,
  getMiteredWallPolygons,
  polygonAreaSqMm,
  wallToPolygon,
} from '../geometry.ts';
import {
  computePlotMetrics,
  generateBoundaryWalls,
} from '../plotGenerator.ts';

describe('Unit conversion engine', () => {
  it('converts accurately across ft, in, cm, m, mm', () => {
    const mmFromFt = toMm(10, 'ft');
    expect(mmFromFt).toBeCloseTo(3048, 4);
    expect(fromMm(mmFromFt, 'in')).toBeCloseTo(120, 4);
    expect(fromMm(mmFromFt, 'cm')).toBeCloseTo(304.8, 4);
    expect(fromMm(mmFromFt, 'm')).toBeCloseTo(3.048, 4);
  });

  it('formats feet-inches and metric strings properly', () => {
    expect(
      formatLength(toMm(12.5, 'ft'), 'ft', { feetInches: true })
    ).toBe(`12' 6"`);
    expect(formatLength(toMm(450, 'cm'), 'cm')).toBe('450 cm');
    expect(formatArea(toMm(30, 'ft') * toMm(40, 'ft'), 'ft')).toBe(
      '1,200.0 sq ft'
    );
  });
});

describe('Plot generator & inward boundary wall rules', () => {
  it('keeps outer plot footprint exact and pushes boundary walls strictly inward', () => {
    const cfg = getDefaultConfigForUnit('ft');
    // 30 x 40 ft plot, boundary wall 1 ft (for crystal clear arithmetic)
    cfg.breadthMm = toMm(30, 'ft');
    cfg.lengthMm = toMm(40, 'ft');
    cfg.boundaryWallWidthMm = toMm(1, 'ft');

    const walls = generateBoundaryWalls(cfg);
    expect(walls).toHaveLength(4);

    // Every wall polygon must fit inside [0..30ft, 0..40ft]
    for (const wall of walls) {
      const poly = wallToPolygon(wall);
      for (const pt of poly) {
        expect(pt.x).toBeGreaterThanOrEqual(-0.01);
        expect(pt.x).toBeLessThanOrEqual(cfg.breadthMm + 0.01);
        expect(pt.y).toBeGreaterThanOrEqual(-0.01);
        expect(pt.y).toBeLessThanOrEqual(cfg.lengthMm + 0.01);
      }
    }

    const metrics = computePlotMetrics(cfg);
    // Gross = 1200 sq ft, Inner = 28 * 38 = 1064 sq ft
    expect(fromMm(metrics.grossAreaSqMm, 'ft') / toMm(1, 'ft')).toBeCloseTo(
      1200,
      2
    );
    const innerSqFt =
      metrics.netInnerAreaSqMm / (toMm(1, 'ft') * toMm(1, 'ft'));
    expect(innerSqFt).toBeCloseTo(1064, 2);
  });

  it('generates valid L-shape inward perimeter and mitered corners', () => {
    const cfg = getDefaultConfigForUnit('m');
    cfg.plotShape = 'l-shape';
    cfg.breadthMm = 10000;
    cfg.lengthMm = 12000;
    cfg.lShapeCutout = { widthMm: 4000, depthMm: 5000, corner: 'tr' };
    cfg.boundaryWallWidthMm = 250;

    const metrics = computePlotMetrics(cfg);
    // Gross = 10*12 - 4*5 = 100 sq m = 100,000,000 sq mm
    expect(metrics.grossAreaSqMm).toBeCloseTo(100_000_000, 0);
    // Outer wall area should remain bounded inside gross
    expect(metrics.netInnerAreaSqMm).toBeLessThan(metrics.grossAreaSqMm);
    expect(polygonAreaSqMm(metrics.innerVertices)).toBeCloseTo(
      metrics.netInnerAreaSqMm,
      1
    );

    const walls = generateBoundaryWalls(cfg);
    expect(walls).toHaveLength(6);
    const mitered = getMiteredWallPolygons(walls);
    expect(mitered.size).toBe(6);
  });
});

describe('Compass & facing direction mapping', () => {
  it('places facing edge at bottom by default and preserves CW compass order', () => {
    const eastFront = getCompassMapping('east', 'front-bottom');
    expect(eastFront.frontEdge).toBe('bottom');
    expect(eastFront.edges).toEqual({
      bottom: 'east',
      left: 'south',
      top: 'west',
      right: 'north',
    });
    expect(eastFront.northAngleDeg).toBe(90);

    const northUp = getCompassMapping('east', 'north-up');
    expect(northUp.frontEdge).toBe('right');
    expect(northUp.northAngleDeg).toBe(0);
  });
});
