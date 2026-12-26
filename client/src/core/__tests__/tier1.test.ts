import { describe, expect, it } from 'vitest';
import { computeSolarVector, formatSunHour } from '../sunlight.ts';
import { resolveFloorMaterialForRoom } from '../../canvas/materials3d.ts';

describe('Solar Time-of-Day Sunlight Engine', () => {
  it('formats 24h decimal sun hours accurately', () => {
    expect(formatSunHour(6)).toBe('6:00 AM');
    expect(formatSunHour(9.5)).toBe('9:30 AM');
    expect(formatSunHour(12)).toBe('12:00 PM');
    expect(formatSunHour(17.25)).toBe('5:15 PM');
  });

  it('positions sunrise in East and sunset in West respecting Front-Bottom East Facing', () => {
    // When East-facing with Front at Bottom, East is Bottom (+Y = +1), West is Top (-Y = -1)
    const morning = computeSolarVector('east', 'front-bottom', 6);
    expect(morning.toSun2D.y).toBeGreaterThan(0.9);

    const evening = computeSolarVector('east', 'front-bottom', 18.5);
    expect(evening.toSun2D.y).toBeLessThan(-0.9);
  });

  it('positions sunrise in +X East when North-Up mode is active', () => {
    const morningNorthUp = computeSolarVector('east', 'north-up', 6);
    expect(morningNorthUp.toSun2D.x).toBeGreaterThan(0.9);
  });
});

describe('Material resolution defaults', () => {
  it('maps room types to realistic default floor materials and respects overrides', () => {
    expect(resolveFloorMaterialForRoom('bedroom')).toBe('oak-wood');
    expect(resolveFloorMaterialForRoom('living')).toBe('marble-white');
    expect(resolveFloorMaterialForRoom('kitchen')).toBe('ceramic-tile');
    expect(resolveFloorMaterialForRoom('bedroom', 'walnut-wood')).toBe(
      'walnut-wood'
    );
  });
});
