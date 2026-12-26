import React, { useEffect, useRef } from 'react';
import type { ProjectConfig, WallSegment } from '../../types/floorplan.ts';
import { getCompassMapping, getMiteredWallPolygons } from '../../core/geometry.ts';
import { computePlotMetrics, generateBoundaryWalls } from '../../core/plotGenerator.ts';
import { formatArea, formatLength } from '../../core/units.ts';

interface LiveScaledPreviewProps {
  config: ProjectConfig;
  extraWalls?: WallSegment[];
  className?: string;
  showMetricsStrip?: boolean;
  showInnerSample?: boolean;
}

export const LiveScaledPreview: React.FC<LiveScaledPreviewProps> = ({
  config,
  extraWalls = [],
  className = '',
  showMetricsStrip = true,
  showInnerSample = true,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const metrics = computePlotMetrics(config);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const draw = () => {
      const rect = container.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;

      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const w = rect.width;
      const h = rect.height;

      // Warm architectural alabaster paper sheet background
      ctx.fillStyle = '#FAF9F6';
      ctx.fillRect(0, 0, w, h);

      const W = metrics.effectiveBreadthMm;
      const H = metrics.effectiveLengthMm;
      const pad = 74;
      const availW = Math.max(80, w - pad * 2);
      const availH = Math.max(80, h - pad * 2);
      const scale = Math.min(availW / W, availH / H);

      const offsetX = (w - W * scale) / 2;
      const offsetY = (h - H * scale) / 2;
      const toScreen = (xMm: number, yMm: number) => ({
        x: offsetX + xMm * scale,
        y: offsetY + yMm * scale,
      });

      // Faint minor + major blueprint/millimeter drafting grid lines
      const gridStepMm =
        config.unit === 'ft' || config.unit === 'in' ? 304.8 * 2 : 1000;
      const gridStepPx = gridStepMm * scale;
      if (gridStepPx >= 8) {
        const subStepPx = gridStepPx / 2;
        if (subStepPx >= 6) {
          ctx.strokeStyle = 'rgba(15, 23, 42, 0.03)';
          ctx.lineWidth = 1;
          const subX = offsetX % subStepPx;
          const subY = offsetY % subStepPx;
          ctx.beginPath();
          for (let gx = subX; gx < w; gx += subStepPx) {
            ctx.moveTo(gx, 0);
            ctx.lineTo(gx, h);
          }
          for (let gy = subY; gy < h; gy += subStepPx) {
            ctx.moveTo(0, gy);
            ctx.lineTo(w, gy);
          }
          ctx.stroke();
        }

        ctx.strokeStyle = 'rgba(15, 23, 42, 0.065)';
        ctx.lineWidth = 1;
        const startGx = offsetX % gridStepPx;
        const startGy = offsetY % gridStepPx;
        ctx.beginPath();
        for (let gx = startGx; gx < w; gx += gridStepPx) {
          ctx.moveTo(gx, 0);
          ctx.lineTo(gx, h);
        }
        for (let gy = startGy; gy < h; gy += gridStepPx) {
          ctx.moveTo(0, gy);
          ctx.lineTo(w, gy);
        }
        ctx.stroke();
      }

      const compass = getCompassMapping(config.facing, config.orientationMode);

      // Draw sunlight glow path around the plot if enabled
      if (config.showSunlight) {
        const sunOrder: Array<{
          dir: 'east' | 'south' | 'west';
          label: string;
          color: string;
        }> = [
          { dir: 'east', label: 'AM Sun (E)', color: 'rgba(245, 158, 11, 0.16)' },
          { dir: 'south', label: 'Noon Sun (S)', color: 'rgba(251, 191, 36, 0.14)' },
          { dir: 'west', label: 'PM Sun (W)', color: 'rgba(249, 115, 22, 0.14)' },
        ];
        const centerPlot = toScreen(W / 2, H / 2);
        const radius = Math.max(W, H) * scale * 0.5 + 36;

        for (const sun of sunOrder) {
          const vec = compass.directionVectors[sun.dir];
          const sx = centerPlot.x + vec.x * radius;
          const sy = centerPlot.y + vec.y * radius;
          const grad = ctx.createRadialGradient(sx, sy, 4, sx, sy, 52);
          grad.addColorStop(0, sun.color);
          grad.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(sx, sy, 52, 0, Math.PI * 2);
          ctx.fill();

          // Warm sun badge without emoji
          ctx.save();
          ctx.font = '600 10px "JetBrains Mono", monospace';
          const tw = ctx.measureText(sun.label).width;
          const pillW = tw + 26;
          ctx.fillStyle = '#FEF3C7';
          ctx.strokeStyle = 'rgba(217, 119, 6, 0.32)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect(sx - pillW / 2, sy - 10, pillW, 20, 99);
          ctx.fill();
          ctx.stroke();

          // Mini inline sun vector glyph
          const gx = sx - pillW / 2 + 11;
          ctx.strokeStyle = '#D97706';
          ctx.fillStyle = '#D97706';
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.arc(gx, sy, 3, 0, Math.PI * 2);
          ctx.fill();
          for (let a = 0; a < 8; a++) {
            const ang = (a * Math.PI) / 4;
            ctx.beginPath();
            ctx.moveTo(gx + Math.cos(ang) * 4.5, sy + Math.sin(ang) * 4.5);
            ctx.lineTo(gx + Math.cos(ang) * 6.2, sy + Math.sin(ang) * 6.2);
            ctx.stroke();
          }

          ctx.fillStyle = '#B45309';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(sun.label, gx + 9, sy + 0.5);
          ctx.restore();
        }
      }

      // Fill interior floor area
      const outer = metrics.outerVertices;
      ctx.save();
      ctx.fillStyle = '#FFFFFF';
      ctx.shadowColor = 'rgba(15, 23, 42, 0.06)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 6;
      ctx.beginPath();
      outer.forEach((pt, idx) => {
        const sp = toScreen(pt.x, pt.y);
        if (idx === 0) ctx.moveTo(sp.x, sp.y);
        else ctx.lineTo(sp.x, sp.y);
      });
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Draw Front Road / Facing strip along frontEdge
      const frontEdge = compass.frontEdge;
      const drawRoadStrip = () => {
        ctx.save();
        ctx.fillStyle = '#EFF6FF';
        ctx.strokeStyle = '#93C5FD';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        const roadThickness = 18;
        const pTL = toScreen(0, 0);
        const pBR = toScreen(W, H);
        if (frontEdge === 'bottom') {
          ctx.fillRect(pTL.x, pBR.y + 8, pBR.x - pTL.x, roadThickness);
          ctx.strokeRect(pTL.x, pBR.y + 8, pBR.x - pTL.x, roadThickness);
          ctx.fillStyle = '#1D4ED8';
          ctx.font = '700 10px "Plus Jakarta Sans", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(
            `FRONT ENTRY · ${config.facing.toUpperCase()} FACING`,
            (pTL.x + pBR.x) / 2,
            pBR.y + 8 + roadThickness / 2
          );
        } else if (frontEdge === 'top') {
          ctx.fillRect(
            pTL.x,
            pTL.y - 8 - roadThickness,
            pBR.x - pTL.x,
            roadThickness
          );
          ctx.strokeRect(
            pTL.x,
            pTL.y - 8 - roadThickness,
            pBR.x - pTL.x,
            roadThickness
          );
          ctx.fillStyle = '#1D4ED8';
          ctx.font = '700 10px "Plus Jakarta Sans", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(
            `FRONT ENTRY · ${config.facing.toUpperCase()} FACING`,
            (pTL.x + pBR.x) / 2,
            pTL.y - 8 - roadThickness / 2
          );
        } else if (frontEdge === 'right') {
          ctx.fillRect(pBR.x + 8, pTL.y, roadThickness, pBR.y - pTL.y);
          ctx.strokeRect(pBR.x + 8, pTL.y, roadThickness, pBR.y - pTL.y);
          ctx.translate(pBR.x + 8 + roadThickness / 2, (pTL.y + pBR.y) / 2);
          ctx.rotate(-Math.PI / 2);
          ctx.fillStyle = '#1D4ED8';
          ctx.font = '700 10px "Plus Jakarta Sans", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(`FRONT · ${config.facing.toUpperCase()}`, 0, 0);
        } else {
          ctx.fillRect(
            pTL.x - 8 - roadThickness,
            pTL.y,
            roadThickness,
            pBR.y - pTL.y
          );
          ctx.strokeRect(
            pTL.x - 8 - roadThickness,
            pTL.y,
            roadThickness,
            pBR.y - pTL.y
          );
          ctx.translate(pTL.x - 8 - roadThickness / 2, (pTL.y + pBR.y) / 2);
          ctx.rotate(-Math.PI / 2);
          ctx.fillStyle = '#1D4ED8';
          ctx.font = '700 10px "Plus Jakarta Sans", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(`FRONT · ${config.facing.toUpperCase()}`, 0, 0);
        }
        ctx.restore();
      };
      drawRoadStrip();

      // Generate boundary walls + optional sample inner partition wall
      const boundaryWalls = generateBoundaryWalls(config);
      const sampleWalls: WallSegment[] =
        extraWalls.length > 0
          ? extraWalls
          : showInnerSample
            ? [
                {
                  id: 'sample-inner-1',
                  start: {
                    x: Math.min(W * 0.48, W - config.boundaryWallWidthMm * 2),
                    y: config.boundaryWallWidthMm,
                  },
                  end: {
                    x: Math.min(W * 0.48, W - config.boundaryWallWidthMm * 2),
                    y: Math.max(
                      config.boundaryWallWidthMm + 200,
                      H * 0.52
                    ),
                  },
                  thicknessMm: config.innerWallWidthMm,
                  heightMm: config.defaultWallHeightMm,
                  role: 'interior',
                  alignment: 'center',
                },
                {
                  id: 'sample-inner-2',
                  start: {
                    x: config.boundaryWallWidthMm,
                    y: Math.max(
                      config.boundaryWallWidthMm + 200,
                      H * 0.52
                    ),
                  },
                  end: {
                    x: Math.min(W * 0.48, W - config.boundaryWallWidthMm * 2),
                    y: Math.max(
                      config.boundaryWallWidthMm + 200,
                      H * 0.52
                    ),
                  },
                  thicknessMm: config.innerWallWidthMm,
                  heightMm: config.defaultWallHeightMm,
                  role: 'interior',
                  alignment: 'center',
                },
              ]
            : [];

      const allWalls = [...boundaryWalls, ...sampleWalls];
      const mitered = getMiteredWallPolygons(allWalls);

      // Draw walls with exact scaled thickness
      for (const wall of allWalls) {
        const poly = mitered.get(wall.id);
        if (!poly) continue;
        const isBoundary = wall.role === 'boundary';
        const isSample = wall.id.startsWith('sample-inner');

        ctx.save();
        ctx.fillStyle = isBoundary
          ? '#1E293B'
          : isSample
            ? 'rgba(71, 85, 105, 0.38)'
            : '#475569';
        ctx.strokeStyle = isBoundary ? '#0F172A' : '#334155';
        ctx.lineWidth = isBoundary ? 1 : 0.75;
        if (isSample) ctx.setLineDash([3, 3]);

        ctx.beginPath();
        poly.forEach((pt, idx) => {
          const sp = toScreen(pt.x, pt.y);
          if (idx === 0) ctx.moveTo(sp.x, sp.y);
          else ctx.lineTo(sp.x, sp.y);
        });
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Label sample interior wall thickness if shown
      if (extraWalls.length === 0 && showInnerSample && sampleWalls[0]) {
        const sw = sampleWalls[0];
        const midPt = toScreen(sw.start.x, (sw.start.y + sw.end.y) / 2);
        ctx.save();
        ctx.fillStyle = '#334155';
        ctx.font = '600 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(
          `Inner wall: ${formatLength(config.innerWallWidthMm, config.unit, {
            feetInches: config.useFeetInches,
          })}`,
          midPt.x + 8,
          midPt.y
        );
        ctx.restore();
      }

      // Helper for architectural dimension lines
      const drawDimLine = (
        x1: number,
        y1: number,
        x2: number,
        y2: number,
        label: string,
        color = '#2563EB'
      ) => {
        ctx.save();
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        ctx.lineWidth = 1.25;

        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        // Witness ticks
        const angle = Math.atan2(y2 - y1, x2 - x1);
        const tick = 5;
        const px = -Math.sin(angle) * tick;
        const py = Math.cos(angle) * tick;

        ctx.beginPath();
        ctx.moveTo(x1 - px, y1 - py);
        ctx.lineTo(x1 + px, y1 + py);
        ctx.moveTo(x2 - px, y2 - py);
        ctx.lineTo(x2 + px, y2 + py);
        ctx.stroke();

        // Refined dimension callout pill
        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2;
        ctx.font = '600 10.5px "JetBrains Mono", monospace';
        const textW = ctx.measureText(label).width + 12;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.16)';
        ctx.lineWidth = 0.85;
        ctx.beginPath();
        ctx.roundRect(mx - textW / 2, my - 9.5, textW, 19, 4);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = color;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, mx, my);
        ctx.restore();
      };

      const topLeft = toScreen(0, 0);
      const bottomRight = toScreen(W, H);
      const bwPx = config.boundaryWallWidthMm * scale;

      // Top Breadth dimension (outer)
      const topDimOffset = frontEdge === 'top' ? 38 : 20;
      drawDimLine(
        topLeft.x,
        topLeft.y - topDimOffset,
        bottomRight.x,
        topLeft.y - topDimOffset,
        `B: ${formatLength(W, config.unit, { feetInches: config.useFeetInches })}`
      );

      // Left Length dimension (outer)
      const leftDimOffset = frontEdge === 'left' ? 38 : 20;
      drawDimLine(
        topLeft.x - leftDimOffset,
        topLeft.y,
        topLeft.x - leftDimOffset,
        bottomRight.y,
        `L: ${formatLength(H, config.unit, { feetInches: config.useFeetInches })}`
      );

      // Inner clear dimensions (if space permits)
      const innerClearW = W - config.boundaryWallWidthMm * 2;
      const innerClearH = H - config.boundaryWallWidthMm * 2;
      if (bottomRight.x - topLeft.x > 130 && bottomRight.y - topLeft.y > 100) {
        drawDimLine(
          topLeft.x + bwPx,
          bottomRight.y - bwPx - 18,
          bottomRight.x - bwPx,
          bottomRight.y - bwPx - 18,
          `Inner: ${formatLength(innerClearW, config.unit, {
            feetInches: config.useFeetInches,
          })}`,
          '#475569'
        );
        drawDimLine(
          bottomRight.x - bwPx - 18,
          topLeft.y + bwPx,
          bottomRight.x - bwPx - 18,
          bottomRight.y - bwPx,
          `${formatLength(innerClearH, config.unit, {
            feetInches: config.useFeetInches,
          })}`,
          '#475569'
        );
      }

      // Compass Rose in Top-Right corner
      const cx = w - 34;
      const cy = 34;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.rotate((compass.northAngleDeg * Math.PI) / 180);
      // North arrow (red)
      ctx.fillStyle = '#DC2626';
      ctx.beginPath();
      ctx.moveTo(0, -15);
      ctx.lineTo(5, 0);
      ctx.lineTo(-5, 0);
      ctx.closePath();
      ctx.fill();
      // South tail (slate)
      ctx.fillStyle = '#94A3B8';
      ctx.beginPath();
      ctx.moveTo(0, 15);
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
    };

    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(container);
    return () => observer.disconnect();
  }, [config, extraWalls, metrics, showInnerSample]);

  return (
    <div className={`flex flex-col overflow-hidden rounded-xl border border-slate-900/[0.08] bg-[#FAF9F6] ${className}`}>
      <div ref={containerRef} className="relative min-h-[280px] flex-1 w-full">
        <canvas ref={canvasRef} className="block h-full w-full" />
      </div>

      {showMetricsStrip && (
        <div className="grid grid-cols-2 gap-2 border-t border-slate-900/[0.08] bg-white/90 px-4 py-2.5 text-xs sm:grid-cols-4">
          <div>
            <span className="block text-[11px] text-slate-500">Gross Plot Area</span>
            <span className="font-mono-tabular font-semibold text-slate-900">
              {formatArea(metrics.grossAreaSqMm, config.unit)}
            </span>
          </div>
          <div>
            <span className="block text-[11px] text-slate-500">Usable Inner Area</span>
            <span className="font-mono-tabular font-semibold text-blue-600">
              {formatArea(metrics.netInnerAreaSqMm, config.unit)}
            </span>
          </div>
          <div>
            <span className="block text-[11px] text-slate-500">Boundary Wall</span>
            <span className="font-mono-tabular font-semibold text-slate-900">
              {formatLength(config.boundaryWallWidthMm, config.unit, {
                feetInches: config.useFeetInches,
              })}
            </span>
          </div>
          <div>
            <span className="block text-[11px] text-slate-500">Inner Wall Width</span>
            <span className="font-mono-tabular font-semibold text-slate-900">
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
