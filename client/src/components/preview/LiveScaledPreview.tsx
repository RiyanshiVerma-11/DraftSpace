import React, { useEffect, useId, useRef, useState } from 'react';
import type { Point2D, ProjectConfig, WallSegment } from '../../types/floorplan.ts';
import { getCompassMapping, getMiteredWallPolygons } from '../../core/geometry.ts';
import { computePlotMetrics } from '../../core/plotGenerator.ts';
import { formatArea, formatLength } from '../../core/units.ts';

interface LiveScaledPreviewProps {
  config: ProjectConfig;
  extraWalls?: WallSegment[];
  className?: string;
  showMetricsStrip?: boolean;
  showInnerSample?: boolean;
}

function ptsToPath(pts: Point2D[], toScreen: (x: number, y: number) => Point2D): string {
  if (pts.length === 0) return '';
  return (
    pts
      .map((p, idx) => {
        const sp = toScreen(p.x, p.y);
        return `${idx === 0 ? 'M' : 'L'} ${sp.x.toFixed(1)} ${sp.y.toFixed(1)}`;
      })
      .join(' ') + ' Z'
  );
}

export const LiveScaledPreview: React.FC<LiveScaledPreviewProps> = ({
  config,
  extraWalls = [],
  className = '',
  showMetricsStrip = true,
  showInnerSample = true,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 880, h: 370 });
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const hatchId = `wallHatch-${uid}`;

  const metrics = computePlotMetrics(config);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 20 && rect.height > 20) {
        setSize({ w: Math.round(rect.width), h: Math.round(rect.height) });
      }
    };
    update();
    const obs = new ResizeObserver(update);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const w = size.w;
  const h = size.h;
  const W = metrics.effectiveBreadthMm;
  const H = metrics.effectiveLengthMm;

  // Concentric margin clearance >= 78px-96px so Solar Orbit & Dimension Zone stay cleanly separated
  const padX = Math.max(82, Math.min(118, w * 0.16));
  const padY = Math.max(76, Math.min(92, h * 0.2));
  const availW = Math.max(80, w - padX * 2);
  const availH = Math.max(80, h - padY * 2);
  const scale = Math.min(availW / W, availH / H);

  const plotW = W * scale;
  const plotH = H * scale;
  const offsetX = (w - plotW) / 2;
  const offsetY = (h - plotH) / 2;

  const toScreen = (xMm: number, yMm: number): Point2D => ({
    x: offsetX + xMm * scale,
    y: offsetY + yMm * scale,
  });

  const pL = offsetX;
  const pR = offsetX + plotW;
  const pT = offsetY;
  const pB = offsetY + plotH;

  // Subtle major/minor CAD drafting gridlines
  const majorStepMm =
    config.unit === 'ft' || config.unit === 'in' ? 304.8 * 2 : 1000;
  const majorStepPx = majorStepMm * scale;
  const minorStepPx = majorStepPx / 2;

  const verticalMinorLines: number[] = [];
  const horizontalMinorLines: number[] = [];
  const verticalMajorLines: number[] = [];
  const horizontalMajorLines: number[] = [];

  if (majorStepPx >= 8) {
    if (minorStepPx >= 6) {
      for (let gx = offsetX % minorStepPx; gx < w; gx += minorStepPx) {
        verticalMinorLines.push(gx);
      }
      for (let gy = offsetY % minorStepPx; gy < h; gy += minorStepPx) {
        horizontalMinorLines.push(gy);
      }
    }
    for (let gx = offsetX % majorStepPx; gx < w; gx += majorStepPx) {
      verticalMajorLines.push(gx);
    }
    for (let gy = offsetY % majorStepPx; gy < h; gy += majorStepPx) {
      horizontalMajorLines.push(gy);
    }
  }

  const compass = getCompassMapping(config.facing, config.orientationMode);
  const frontEdge = compass.frontEdge;

  // Compound even-odd path combining outer perimeter and inset inner usable area
  const outerPath = ptsToPath(metrics.outerVertices, toScreen);
  const innerPath = ptsToPath(metrics.innerVertices, toScreen);
  const wallRingPath = `${outerPath} ${innerPath}`;

  // Proportional interior partition walls (or custom extraWalls)
  const bw = Math.max(40, config.boundaryWallWidthMm);
  const iw = Math.max(30, config.innerWallWidthMm);
  const sampleWalls: WallSegment[] = [];

  if (extraWalls.length > 0) {
    sampleWalls.push(...extraWalls);
  } else if (showInnerSample) {
    if (config.plotShape === 'l-shape') {
      const splitX = Math.max(bw + 400, W * 0.44);
      const splitY = Math.max(bw + 400, H * 0.52);
      sampleWalls.push({
        id: 'sample-l-h',
        start: { x: bw, y: splitY },
        end: {
          x:
            config.lShapeCutout.corner === 'br'
              ? Math.max(bw + 400, W - config.lShapeCutout.widthMm - bw)
              : W - bw,
          y: splitY,
        },
        thicknessMm: iw,
        heightMm: config.defaultWallHeightMm,
        role: 'interior',
        alignment: 'center',
      });
      if (config.lShapeCutout.corner === 'tr') {
        sampleWalls.push({
          id: 'sample-l-v',
          start: { x: splitX, y: splitY },
          end: { x: splitX, y: H - bw },
          thicknessMm: iw,
          heightMm: config.defaultWallHeightMm,
          role: 'interior',
          alignment: 'center',
        });
      }
    } else {
      const splitY = Math.round(H * 0.45);
      const splitX = Math.round(W * 0.54);
      sampleWalls.push(
        {
          id: 'sample-inner-h',
          start: { x: bw, y: splitY },
          end: { x: W - bw, y: splitY },
          thicknessMm: iw,
          heightMm: config.defaultWallHeightMm,
          role: 'interior',
          alignment: 'center',
        },
        {
          id: 'sample-inner-v',
          start: { x: splitX, y: bw },
          end: { x: splitX, y: splitY },
          thicknessMm: iw,
          heightMm: config.defaultWallHeightMm,
          role: 'interior',
          alignment: 'center',
        }
      );
    }
  }

  const miteredInterior = getMiteredWallPolygons(sampleWalls);

  // Outer Solar Ellipse Orbit (strictly 58-68px outside plot footprint)
  const rx = plotW / 2 + 68;
  const ry = plotH / 2 + 60;
  const cxPlot = (pL + pR) / 2;
  const cyPlot = (pT + pB) / 2;

  const sunOrder: Array<{ dir: 'east' | 'south' | 'west'; label: string }> = [
    { dir: 'east', label: '6 AM' },
    { dir: 'south', label: 'Noon Sun' },
    { dir: 'west', label: '6 PM' },
  ];

  const sunPoints = sunOrder.map((s) => {
    const vec = compass.directionVectors[s.dir];
    return {
      ...s,
      vec,
      x: Math.max(42, Math.min(w - 42, cxPlot + vec.x * rx)),
      y: Math.max(20, Math.min(h - 20, cyPlot + vec.y * ry)),
    };
  });

  // Elliptical dashed arc path connecting 6 AM -> Noon Sun -> 6 PM
  let solarArcPath = '';
  if (config.showSunlight) {
    const eAngle = Math.atan2(sunPoints[0].vec.y, sunPoints[0].vec.x);
    const sAngle = Math.atan2(sunPoints[1].vec.y, sunPoints[1].vec.x);
    const wAngle = Math.atan2(sunPoints[2].vec.y, sunPoints[2].vec.x);
    const wrap = (a: number) => ((a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    let diffES = wrap(sAngle - eAngle);
    let diffSW = wrap(wAngle - sAngle);
    if (Math.sign(diffES) !== Math.sign(diffSW)) {
      if (diffES < 0) diffES += Math.PI * 2;
      else diffSW += Math.PI * 2;
    }
    const span = diffES + diffSW;
    const pts: string[] = [];
    for (let i = 0; i <= 28; i++) {
      const ang = eAngle + (span * i) / 28;
      const ax = cxPlot + Math.cos(ang) * rx;
      const ay = cyPlot + Math.sin(ang) * ry;
      pts.push(`${i === 0 ? 'M' : 'L'} ${ax.toFixed(1)} ${ay.toFixed(1)}`);
    }
    solarArcPath = pts.join(' ');
  }

  // L-Shape Courtyard region
  const courtyardRect = (() => {
    if (config.plotShape !== 'l-shape') return null;
    const cw = Math.min(config.lShapeCutout.widthMm, W * 0.55);
    const cd = Math.min(config.lShapeCutout.depthMm, H * 0.55);
    const corner = config.lShapeCutout.corner;
    const xMm = corner === 'tr' || corner === 'br' ? W - cw : 0;
    const yMm = corner === 'br' || corner === 'bl' ? H - cd : 0;
    const s0 = toScreen(xMm, yMm);
    const s1 = toScreen(xMm + cw, yMm + cd);
    return { x: s0.x, y: s0.y, w: s1.x - s0.x, h: s1.y - s0.y };
  })();

  // Dimension line positions (Zone 1: 20-28px outside walls)
  const topDimY = frontEdge === 'top' ? pT - 28 : pT - 20;
  const leftDimX = frontEdge === 'left' ? pL - 28 : pL - 20;
  const widthLabel = `W: ${formatLength(W, config.unit, {
    feetInches: config.useFeetInches,
  })}`;
  const lengthLabel = `L: ${formatLength(H, config.unit, {
    feetInches: config.useFeetInches,
  })}`;

  // Front road badge placement
  const frontText = `FRONT · ${config.facing.toUpperCase()}`;
  const frontPillW = frontText.length * 6.1 + 14;
  let fx = (pL + pR) / 2;
  let fy = pB + 16;
  let fRotated = false;
  if (frontEdge === 'top') fy = pT - 12;
  else if (frontEdge === 'right') {
    fx = pR + 18;
    fy = (pT + pB) / 2;
    fRotated = true;
  } else if (frontEdge === 'left') {
    fx = pL - 12;
    fy = (pT + pB) / 2;
    fRotated = true;
  }

  // Scale Bar Bottom-Left
  const barWorldMm =
    config.unit === 'ft' || config.unit === 'in' ? 304.8 * 5 : 2000;
  const barLabelEnd =
    config.unit === 'ft' || config.unit === 'in' ? '5 ft' : '2 m';
  const barPx = Math.min(84, Math.max(36, barWorldMm * scale));

  // Minimalist Architectural Furniture Helpers
  const renderRectFurniture = (
    key: string,
    cxMm: number,
    cyMm: number,
    wMm: number,
    dMm: number,
    kind: 'bed' | 'sofa' | 'dining' | 'counter'
  ) => {
    const s0 = toScreen(cxMm - wMm / 2, cyMm - dMm / 2);
    const sw = wMm * scale;
    const sd = dMm * scale;
    if (sw < 8 || sd < 6) return null;
    return (
      <g key={key}>
        <rect
          x={s0.x}
          y={s0.y}
          width={sw}
          height={sd}
          fill="#FFFFFF"
          stroke="rgba(22, 22, 22, 0.28)"
          strokeWidth="0.9"
        />
        {kind === 'bed' && (
          <>
            <rect
              x={s0.x + sw * 0.08}
              y={s0.y + sd * 0.08}
              width={sw * 0.36}
              height={sd * 0.18}
              fill="#ECE7DC"
              stroke="rgba(22, 22, 22, 0.24)"
              strokeWidth="0.7"
            />
            <rect
              x={s0.x + sw * 0.56}
              y={s0.y + sd * 0.08}
              width={sw * 0.36}
              height={sd * 0.18}
              fill="#ECE7DC"
              stroke="rgba(22, 22, 22, 0.24)"
              strokeWidth="0.7"
            />
            <line
              x1={s0.x}
              y1={s0.y + sd * 0.36}
              x2={s0.x + sw}
              y2={s0.y + sd * 0.36}
              stroke="rgba(22, 22, 22, 0.22)"
              strokeWidth="0.8"
            />
          </>
        )}
        {kind === 'sofa' && (
          <>
            <rect
              x={s0.x}
              y={s0.y + sd * 0.72}
              width={sw}
              height={sd * 0.28}
              fill="none"
              stroke="rgba(22, 22, 22, 0.26)"
              strokeWidth="0.8"
            />
            <rect
              x={s0.x}
              y={s0.y}
              width={sw * 0.14}
              height={sd}
              fill="none"
              stroke="rgba(22, 22, 22, 0.26)"
              strokeWidth="0.8"
            />
            <rect
              x={s0.x + sw * 0.86}
              y={s0.y}
              width={sw * 0.14}
              height={sd}
              fill="none"
              stroke="rgba(22, 22, 22, 0.26)"
              strokeWidth="0.8"
            />
          </>
        )}
        {kind === 'dining' && (
          <>
            <rect x={s0.x + sw * 0.2} y={s0.y - 3} width={sw * 0.24} height={3} fill="none" stroke="rgba(22,22,22,0.26)" strokeWidth="0.8" />
            <rect x={s0.x + sw * 0.56} y={s0.y - 3} width={sw * 0.24} height={3} fill="none" stroke="rgba(22,22,22,0.26)" strokeWidth="0.8" />
            <rect x={s0.x + sw * 0.2} y={s0.y + sd} width={sw * 0.24} height={3} fill="none" stroke="rgba(22,22,22,0.26)" strokeWidth="0.8" />
            <rect x={s0.x + sw * 0.56} y={s0.y + sd} width={sw * 0.24} height={3} fill="none" stroke="rgba(22,22,22,0.26)" strokeWidth="0.8" />
          </>
        )}
        {kind === 'counter' && (
          <>
            <circle
              cx={s0.x + sw * 0.3}
              cy={s0.y + sd * 0.5}
              r={Math.max(2, Math.min(sw, sd) * 0.16)}
              fill="none"
              stroke="rgba(22,22,22,0.3)"
              strokeWidth="0.85"
            />
            <circle
              cx={s0.x + sw * 0.7}
              cy={s0.y + sd * 0.5}
              r={Math.max(2, Math.min(sw, sd) * 0.16)}
              fill="none"
              stroke="rgba(22,22,22,0.3)"
              strokeWidth="0.85"
            />
          </>
        )}
      </g>
    );
  };

  // Door swing SVG arc
  const renderDoorSwing = (
    key: string,
    hingeXMm: number,
    hingeYMm: number,
    radiusMm: number,
    sweepUp = true
  ) => {
    const hs = toScreen(hingeXMm, hingeYMm);
    const r = Math.max(10, radiusMm * scale);
    const endY = sweepUp ? hs.y - r : hs.y + r;
    const sweepFlag = sweepUp ? 0 : 1;
    return (
      <g key={key}>
        <line
          x1={hs.x}
          y1={hs.y}
          x2={hs.x}
          y2={endY}
          stroke="#C8553D"
          strokeWidth="1.2"
        />
        <path
          d={`M ${(hs.x + r).toFixed(1)} ${hs.y.toFixed(1)} A ${r.toFixed(1)} ${r.toFixed(1)} 0 0 ${sweepFlag} ${hs.x.toFixed(1)} ${endY.toFixed(1)}`}
          fill="none"
          stroke="rgba(200, 85, 61, 0.75)"
          strokeWidth="1"
          strokeDasharray="2.5 2"
        />
      </g>
    );
  };

  // Window Mullion SVG
  const renderWindowMullion = (
    key: string,
    x1Mm: number,
    y1Mm: number,
    x2Mm: number,
    y2Mm: number
  ) => {
    const s0 = toScreen(x1Mm, y1Mm);
    const s1 = toScreen(x2Mm, y2Mm);
    const thickPx = Math.max(3, bw * scale);
    const isHoriz = Math.abs(s1.x - s0.x) >= Math.abs(s1.y - s0.y);
    if (isHoriz) {
      const topY = Math.min(s0.y, s1.y);
      const len = Math.abs(s1.x - s0.x);
      return (
        <g key={key}>
          <rect
            x={Math.min(s0.x, s1.x)}
            y={topY}
            width={len}
            height={thickPx}
            fill="#FFFFFF"
            stroke="#161616"
            strokeWidth="1"
          />
          <line
            x1={Math.min(s0.x, s1.x)}
            y1={topY + thickPx / 2}
            x2={Math.max(s0.x, s1.x)}
            y2={topY + thickPx / 2}
            stroke="#161616"
            strokeWidth="0.9"
          />
        </g>
      );
    }
    const leftX = Math.min(s0.x, s1.x);
    const len = Math.abs(s1.y - s0.y);
    return (
      <g key={key}>
        <rect
          x={leftX}
          y={Math.min(s0.y, s1.y)}
          width={thickPx}
          height={len}
          fill="#FFFFFF"
          stroke="#161616"
          strokeWidth="1"
        />
        <line
          x1={leftX + thickPx / 2}
          y1={Math.min(s0.y, s1.y)}
          x2={leftX + thickPx / 2}
          y2={Math.max(s0.y, s1.y)}
          stroke="#161616"
          strokeWidth="0.9"
        />
      </g>
    );
  };

  // Compass Rose Geometry (top-right, minimum 6px clear padding between N/E/S/W & circle border)
  const compassCx = w - 42;
  const compassCy = 42;
  const compassRadius = 28; // Outer circle radius = 28px; cardinals at r = 17px => >= 6.5px border clearance
  const cardinals: Array<{ ch: string; dx: number; dy: number }> = [
    { ch: 'N', dx: 0, dy: -17 },
    { ch: 'E', dx: 17, dy: 0 },
    { ch: 'S', dx: 0, dy: 17 },
    { ch: 'W', dx: -17, dy: 0 },
  ];

  const doorR = Math.min(914, Math.min(W, H) * 0.14);

  return (
    <div
      className={`flex flex-col overflow-hidden rounded-none border border-[#161616]/12 bg-white ${className}`}
    >
      <div ref={containerRef} className="relative min-h-[290px] w-full flex-1">
        <svg
          viewBox={`0 0 ${w} ${h}`}
          className="block h-full w-full select-none"
          role="img"
          aria-label="Live scaled architectural plot preview"
        >
          <defs>
            {/* 7x7 45-degree architectural wall hatch strictly inside perimeter ring */}
            <pattern
              id={hatchId}
              width="7"
              height="7"
              patternTransform="rotate(45)"
              patternUnits="userSpaceOnUse"
            >
              <line
                x1="0"
                y1="0"
                x2="0"
                y2="7"
                stroke="rgba(22, 22, 22, 0.28)"
                strokeWidth="0.8"
              />
            </pattern>

            <radialGradient id={`${hatchId}-sun`}>
              <stop offset="0%" stopColor="rgba(217, 155, 38, 0.16)" />
              <stop offset="100%" stopColor="rgba(217, 155, 38, 0)" />
            </radialGradient>
          </defs>

          {/* Crisp Vellum Sheet Background */}
          <rect x="0" y="0" width={w} height={h} fill="#FFFFFF" />

          {/* Minor + Major CAD Gridlines */}
          {verticalMinorLines.map((gx, i) => (
            <line
              key={`vmin-${i}`}
              x1={gx}
              y1="0"
              x2={gx}
              y2={h}
              stroke="rgba(22, 22, 22, 0.025)"
              strokeWidth="1"
            />
          ))}
          {horizontalMinorLines.map((gy, i) => (
            <line
              key={`hmin-${i}`}
              x1="0"
              y1={gy}
              x2={w}
              y2={gy}
              stroke="rgba(22, 22, 22, 0.025)"
              strokeWidth="1"
            />
          ))}
          {verticalMajorLines.map((gx, i) => (
            <line
              key={`vmaj-${i}`}
              x1={gx}
              y1="0"
              x2={gx}
              y2={h}
              stroke="rgba(22, 22, 22, 0.048)"
              strokeWidth="1"
            />
          ))}
          {horizontalMajorLines.map((gy, i) => (
            <line
              key={`hmaj-${i}`}
              x1="0"
              y1={gy}
              x2={w}
              y2={gy}
              stroke="rgba(22, 22, 22, 0.048)"
              strokeWidth="1"
            />
          ))}

          {/* ZONE 2: Outer Solar Arc + Warm Golden Sunlight Wash */}
          {config.showSunlight && (
            <g>
              {sunPoints.map((sp) => (
                <circle
                  key={`wash-${sp.label}`}
                  cx={sp.x}
                  cy={sp.y}
                  r="72"
                  fill={`url(#${hatchId}-sun)`}
                />
              ))}

              {solarArcPath && (
                <path
                  d={solarArcPath}
                  fill="none"
                  stroke="rgba(217, 155, 38, 0.45)"
                  strokeWidth="1.1"
                  strokeDasharray="4 4"
                />
              )}

              {sunPoints.map((sp) => {
                const pillW = sp.label.length * 6.2 + 24;
                const gx = sp.x - pillW / 2 + 10;
                return (
                  <g key={`pill-${sp.label}`}>
                    <rect
                      x={sp.x - pillW / 2}
                      y={sp.y - 10}
                      width={pillW}
                      height={20}
                      rx="10"
                      fill="#FFFDF7"
                      stroke="rgba(217, 155, 38, 0.48)"
                      strokeWidth="1"
                    />
                    <circle cx={gx} cy={sp.y} r="2.7" fill="#D99B26" />
                    {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => {
                      const rad = (deg * Math.PI) / 180;
                      return (
                        <line
                          key={deg}
                          x1={gx + Math.cos(rad) * 4.2}
                          y1={sp.y + Math.sin(rad) * 4.2}
                          x2={gx + Math.cos(rad) * 5.8}
                          y2={sp.y + Math.sin(rad) * 5.8}
                          stroke="#D99B26"
                          strokeWidth="1.1"
                        />
                      );
                    })}
                    <text
                      x={gx + 8}
                      y={sp.y + 0.5}
                      fill="#925B08"
                      fontSize="9.5"
                      fontFamily="JetBrains Mono, monospace"
                      fontWeight="600"
                      dominantBaseline="middle"
                    >
                      {sp.label}
                    </text>
                  </g>
                );
              })}
            </g>
          )}

          {/* Crisp #FDFCF9 Usable Interior Area Fill (strictly inside perimeter ring) */}
          <path d={innerPath} fill="#FDFCF9" />

          {/* L-Shape Courtyard Accent */}
          {courtyardRect && (
            <g>
              <rect
                x={courtyardRect.x}
                y={courtyardRect.y}
                width={courtyardRect.w}
                height={courtyardRect.h}
                fill="rgba(236, 231, 220, 0.5)"
                stroke="rgba(22, 22, 22, 0.16)"
                strokeDasharray="4 3"
              />
              {courtyardRect.w > 46 && courtyardRect.h > 28 && (
                <text
                  x={courtyardRect.x + courtyardRect.w / 2}
                  y={courtyardRect.y + courtyardRect.h / 2}
                  fill="#85827A"
                  fontSize="8.5"
                  fontFamily="JetBrains Mono, monospace"
                  fontWeight="600"
                  textAnchor="middle"
                  dominantBaseline="middle"
                >
                  COURTYARD
                </text>
              )}
            </g>
          )}

          {/* Minimalist Architectural Furniture & Room Labels */}
          {extraWalls.length === 0 && showInnerSample && (
            <g>
              {config.plotShape !== 'l-shape' ? (
                <>
                  {renderRectFurniture(
                    'bed-1',
                    W * 0.54 * 0.5,
                    bw + (H * 0.45 - bw) * 0.48,
                    Math.min(1800, (W * 0.54 - bw) * 0.5),
                    Math.min(2000, (H * 0.45 - bw) * 0.56),
                    'bed'
                  )}
                  {renderRectFurniture(
                    'kit-1',
                    W * 0.54 + (W - bw - W * 0.54) * 0.52,
                    bw + 450,
                    Math.min(2200, (W - W * 0.54 - bw * 2) * 0.72),
                    620,
                    'counter'
                  )}
                  {renderRectFurniture(
                    'sofa-1',
                    bw + (W - bw * 2) * 0.28,
                    H * 0.45 + (H - H * 0.45 - bw) * 0.58,
                    Math.min(2200, W * 0.26),
                    920,
                    'sofa'
                  )}
                  {renderRectFurniture(
                    'din-1',
                    bw + (W - bw * 2) * 0.74,
                    H * 0.45 + (H - H * 0.45 - bw) * 0.48,
                    Math.min(1500, W * 0.2),
                    920,
                    'dining'
                  )}
                  {plotW > 180 && plotH > 150 && (
                    <>
                      <text
                        x={toScreen(W * 0.54 * 0.5, H * 0.45 - 380).x}
                        y={toScreen(W * 0.54 * 0.5, H * 0.45 - 380).y}
                        fill="#85827A"
                        fontSize="8.5"
                        fontFamily="JetBrains Mono, monospace"
                        fontWeight="600"
                        textAnchor="middle"
                      >
                        BEDROOM
                      </text>
                      <text
                        x={toScreen((W * 0.54 + W - bw) * 0.5, H * 0.45 - 380).x}
                        y={toScreen((W * 0.54 + W - bw) * 0.5, H * 0.45 - 380).y}
                        fill="#85827A"
                        fontSize="8.5"
                        fontFamily="JetBrains Mono, monospace"
                        fontWeight="600"
                        textAnchor="middle"
                      >
                        KITCHEN
                      </text>
                      <text
                        x={toScreen(W * 0.5, H - bw - 360).x}
                        y={toScreen(W * 0.5, H - bw - 360).y}
                        fill="#85827A"
                        fontSize="8.5"
                        fontFamily="JetBrains Mono, monospace"
                        fontWeight="600"
                        textAnchor="middle"
                      >
                        LIVING &amp; DINING
                      </text>
                    </>
                  )}
                </>
              ) : (
                <>
                  {renderRectFurniture(
                    'l-sofa',
                    W * 0.28,
                    H * 0.74,
                    Math.min(1900, W * 0.22),
                    900,
                    'sofa'
                  )}
                  {config.lShapeCutout.corner === 'tr' &&
                    renderRectFurniture(
                      'l-bed',
                      (W - config.lShapeCutout.widthMm) * 0.5,
                      H * 0.52 * 0.5,
                      Math.min(1700, (W - config.lShapeCutout.widthMm) * 0.52),
                      Math.min(1800, H * 0.52 * 0.54),
                      'bed'
                    )}
                </>
              )}
            </g>
          )}

          {/* Crisp Double-Lined Interior Partition Walls */}
          {sampleWalls.map((wall) => {
            const poly = miteredInterior.get(wall.id);
            if (!poly) return null;
            return (
              <path
                key={wall.id}
                d={ptsToPath(poly, toScreen)}
                fill="#FFFFFF"
                stroke="#4A4945"
                strokeWidth="1.1"
              />
            );
          })}

          {/* FIXED BOUNDARY WALL RING: Compound Even-Odd <path> keeps 45° hatch strictly inside wall ring */}
          <path d={wallRingPath} fillRule="evenodd" fill="#ECE7DC" />
          <path d={wallRingPath} fillRule="evenodd" fill={`url(#${hatchId})`} />
          <path
            d={outerPath}
            fill="none"
            stroke="#161616"
            strokeWidth="1.3"
          />
          <path
            d={innerPath}
            fill="none"
            stroke="#161616"
            strokeWidth="1.15"
          />

          {/* 90-Degree Door Swing Arcs & Exterior Window Mullions */}
          {extraWalls.length === 0 &&
            showInnerSample &&
            plotW > 140 &&
            plotH > 120 && (
              <g>
                {config.plotShape !== 'l-shape' ? (
                  <>
                    {renderDoorSwing('d-bed', W * 0.54 * 0.25, H * 0.45, doorR, true)}
                    {renderDoorSwing(
                      'd-kit',
                      W * 0.54 + (W - W * 0.54) * 0.25,
                      H * 0.45,
                      doorR,
                      true
                    )}
                    {frontEdge === 'bottom' &&
                      renderDoorSwing('d-main-b', W * 0.44, H - bw, doorR * 1.15, true)}
                    {frontEdge === 'top' &&
                      renderDoorSwing('d-main-t', W * 0.44, bw, doorR * 1.15, false)}
                    {renderWindowMullion('w-top', W * 0.18, 0, W * 0.36, 0)}
                    {renderWindowMullion(
                      'w-right',
                      W - bw,
                      H * 0.45 * 0.35,
                      W - bw,
                      H * 0.45 * 0.68
                    )}
                    {renderWindowMullion(
                      'w-left',
                      0,
                      H * 0.45 + (H - H * 0.45) * 0.32,
                      0,
                      H * 0.45 + (H - H * 0.45) * 0.64
                    )}
                  </>
                ) : (
                  <>
                    {renderDoorSwing('d-l', W * 0.26, H * 0.52, doorR, true)}
                    {renderWindowMullion('w-l', 0, H * 0.62, 0, H * 0.8)}
                  </>
                )}
              </g>
            )}

          {/* Outer Plot Property Boundary Hairline */}
          <path
            d={outerPath}
            fill="none"
            stroke="rgba(200, 85, 61, 0.55)"
            strokeWidth="0.9"
            strokeDasharray="4 3"
          />

          {/* ZONE 1: Inner Dimension Zone (W: top, rotated L: left) */}
          <g>
            {/* W dimension */}
            <line x1={pL} y1={topDimY} x2={pR} y2={topDimY} stroke="#161616" strokeWidth="0.9" />
            <line x1={pL} y1={topDimY - 4} x2={pL} y2={topDimY + 4} stroke="#161616" strokeWidth="0.9" />
            <line x1={pR} y1={topDimY - 4} x2={pR} y2={topDimY + 4} stroke="#161616" strokeWidth="0.9" />
            <g transform={`translate(${(pL + pR) / 2}, ${topDimY})`}>
              <rect
                x={-(widthLabel.length * 6.2 + 12) / 2}
                y="-9"
                width={widthLabel.length * 6.2 + 12}
                height="18"
                rx="3"
                fill="#FFFFFF"
                stroke="rgba(22, 22, 22, 0.22)"
                strokeWidth="0.8"
              />
              <text
                x="0"
                y="0.5"
                fill="#161616"
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
                fontWeight="600"
                textAnchor="middle"
                dominantBaseline="middle"
              >
                {widthLabel}
              </text>
            </g>

            {/* L rotated vertical dimension */}
            <line x1={leftDimX} y1={pT} x2={leftDimX} y2={pB} stroke="#161616" strokeWidth="0.9" />
            <line x1={leftDimX - 4} y1={pT} x2={leftDimX + 4} y2={pT} stroke="#161616" strokeWidth="0.9" />
            <line x1={leftDimX - 4} y1={pB} x2={leftDimX + 4} y2={pB} stroke="#161616" strokeWidth="0.9" />
            <g transform={`translate(${leftDimX}, ${(pT + pB) / 2}) rotate(-90)`}>
              <rect
                x={-(lengthLabel.length * 6.2 + 12) / 2}
                y="-9"
                width={lengthLabel.length * 6.2 + 12}
                height="18"
                rx="3"
                fill="#FFFFFF"
                stroke="rgba(22, 22, 22, 0.22)"
                strokeWidth="0.8"
              />
              <text
                x="0"
                y="0.5"
                fill="#161616"
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
                fontWeight="600"
                textAnchor="middle"
                dominantBaseline="middle"
              >
                {lengthLabel}
              </text>
            </g>
          </g>

          {/* Front Edge Indicator Pill */}
          <g
            transform={`translate(${fx}, ${fy})${fRotated ? ' rotate(-90)' : ''}`}
          >
            <rect
              x={-frontPillW / 2}
              y="-8"
              width={frontPillW}
              height="16"
              rx="2"
              fill="#ECE7DC"
              stroke="rgba(200, 85, 61, 0.45)"
              strokeWidth="0.85"
            />
            <text
              x="0"
              y="0.5"
              fill="#C8553D"
              fontSize="8.5"
              fontFamily="JetBrains Mono, monospace"
              fontWeight="600"
              textAnchor="middle"
              dominantBaseline="middle"
            >
              {frontText}
            </text>
          </g>

          {/* Calibrated Graphic Scale Bar (Bottom-Left) */}
          <g transform={`translate(18, ${h - 18})`}>
            <rect x="0" y="0" width={barPx / 2} height="3.5" fill="#161616" />
            <rect
              x={barPx / 2}
              y="0"
              width={barPx / 2}
              height="3.5"
              fill="#FFFFFF"
            />
            <rect
              x="0"
              y="0"
              width={barPx}
              height="3.5"
              fill="none"
              stroke="#161616"
              strokeWidth="0.8"
            />
            <text
              x="0"
              y="-3"
              fill="#85827A"
              fontSize="8.5"
              fontFamily="JetBrains Mono, monospace"
            >
              0
            </text>
            <text
              x={barPx}
              y="-3"
              fill="#85827A"
              fontSize="8.5"
              fontFamily="JetBrains Mono, monospace"
              textAnchor="end"
            >
              {barLabelEnd}
            </text>
          </g>

          {/* Circular Compass Rose with >= 6px Cardinal Padding (N/E/S/W) */}
          <g transform={`translate(${compassCx}, ${compassCy})`}>
            <circle
              cx="0"
              cy="0"
              r={compassRadius}
              fill="#FFFFFF"
              stroke="rgba(22, 22, 22, 0.16)"
              strokeWidth="1"
            />
            <g transform={`rotate(${compass.northAngleDeg})`}>
              {/* Center Needle strictly within r = 10px */}
              <polygon points="0,-10 3.8,0 -3.8,0" fill="#C8553D" />
              <polygon points="0,10 3.8,0 -3.8,0" fill="#C5BFB2" />

              {/* Cardinal Letters at r = 17px inside r = 28px circle (>= 6.5px clear margin) */}
              {cardinals.map((c) => (
                <text
                  key={c.ch}
                  x={c.dx}
                  y={c.dy}
                  transform={`rotate(${-compass.northAngleDeg}, ${c.dx}, ${c.dy})`}
                  fill={c.ch === 'N' ? '#C8553D' : '#4A4945'}
                  fontSize="8"
                  fontFamily="JetBrains Mono, monospace"
                  fontWeight="700"
                  textAnchor="middle"
                  dominantBaseline="middle"
                >
                  {c.ch}
                </text>
              ))}
            </g>
          </g>
        </svg>
      </div>

      {showMetricsStrip && (
        <div className="grid grid-cols-2 gap-3 border-t border-[#161616]/12 bg-[#FAF8F3] px-5 py-2.5 text-xs sm:grid-cols-4">
          <div>
            <span className="block text-[10px] font-medium tracking-wider text-[#85827A] uppercase">
              Gross Plot Area
            </span>
            <span className="font-mono-tabular mt-0.5 block font-semibold text-[#161616]">
              {formatArea(metrics.grossAreaSqMm, config.unit)}
            </span>
          </div>
          <div>
            <span className="block text-[10px] font-medium tracking-wider text-[#85827A] uppercase">
              Usable Inner Area
            </span>
            <span className="font-mono-tabular mt-0.5 block font-semibold text-[#C8553D]">
              {formatArea(metrics.netInnerAreaSqMm, config.unit)}
            </span>
          </div>
          <div>
            <span className="block text-[10px] font-medium tracking-wider text-[#85827A] uppercase">
              Boundary Wall
            </span>
            <span className="font-mono-tabular mt-0.5 block font-semibold text-[#161616]">
              {formatLength(config.boundaryWallWidthMm, config.unit, {
                feetInches: config.useFeetInches,
              })}
            </span>
          </div>
          <div>
            <span className="block text-[10px] font-medium tracking-wider text-[#85827A] uppercase">
              Inner Wall Width
            </span>
            <span className="font-mono-tabular mt-0.5 block font-semibold text-[#161616]">
              {formatLength(config.innerWallWidthMm, config.unit, {
                feetInches: config.useFeetInches,
              })}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
