import type {
  FacingDirection,
  OrientationMode,
  Point2D,
} from '../types/floorplan.ts';
import { add, getCompassMapping, normalize, scale } from './geometry.ts';

export interface SolarVector {
  /** Normalized 2D vector pointing FROM the plot center TOWARD the sun in canvas/XZ coordinates */
  toSun2D: Point2D;
  /** Elevation angle above horizon in radians */
  altitudeRad: number;
  /** Warmth RGB hex for directional lighting */
  lightColorHex: string;
  /** Label like "Morning East Sun" / "Midday South Sun" / "Afternoon West Sun" */
  phaseLabel: string;
}

export function formatSunHour(sunHour: number): string {
  const clamped = Math.max(6, Math.min(18.5, sunHour));
  const hrs24 = Math.floor(clamped);
  const mins = Math.round((clamped - hrs24) * 60);
  const adjHrs = mins === 60 ? hrs24 + 1 : hrs24;
  const adjMins = mins === 60 ? 0 : mins;
  const period = adjHrs >= 12 ? 'PM' : 'AM';
  const hrs12 = adjHrs > 12 ? adjHrs - 12 : adjHrs === 0 ? 12 : adjHrs;
  return `${hrs12}:${adjMins.toString().padStart(2, '0')} ${period}`;
}

export function computeSolarVector(
  facing: FacingDirection,
  orientationMode: OrientationMode,
  sunHour = 9.5
): SolarVector {
  const clamped = Math.max(6, Math.min(18.5, sunHour));
  const t = (clamped - 6) / 12.5; // 0 (6AM) -> 1 (6:30PM)
  const theta = t * Math.PI;

  const eastWeight = Math.cos(theta);
  const southWeight = Math.sin(theta) * 0.72;
  const altitudeRad = Math.max(0.18, Math.sin(theta) * 1.15);

  const compass = getCompassMapping(facing, orientationMode);
  const toSun2D = normalize(
    add(
      scale(compass.directionVectors.east, eastWeight),
      scale(compass.directionVectors.south, southWeight)
    )
  );

  let lightColorHex = '#FFFBEB';
  let phaseLabel = 'Midday Sun (South)';
  if (clamped < 9.5) {
    lightColorHex = '#FDE68A';
    phaseLabel = 'Morning Sun (East)';
  } else if (clamped < 14.5) {
    lightColorHex = '#FFFFFF';
    phaseLabel = 'Midday Sun (South)';
  } else if (clamped < 16.5) {
    lightColorHex = '#FEF3C7';
    phaseLabel = 'Afternoon Sun (SW)';
  } else {
    lightColorHex = '#FDBA74';
    phaseLabel = 'Evening Sun (West)';
  }

  return {
    toSun2D,
    altitudeRad,
    lightColorHex,
    phaseLabel,
  };
}
