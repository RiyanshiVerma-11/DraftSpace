import type { BlueprintUnderlay, Point2D } from '../types/floorplan.ts';

export interface TracedWallCandidate {
  start: Point2D;
  end: Point2D;
  role: 'interior';
}

export interface BlueprintTraceOptions {
  luminanceThreshold?: number; // 0..255 dark ink threshold, default 135
  minWallLengthMm?: number; // ignore tiny text ticks < minWallLengthMm, default 700
}

/**
 * Pure orthogonal wall extractor operating on a binary pixel mask (true = dark ink).
 * Separated from HTMLCanvasElement so it can be unit-tested deterministically.
 */
export function extractOrthogonalWallsFromMask(
  mask: Uint8Array,
  w: number,
  h: number,
  underlay: Pick<BlueprintUnderlay, 'xMm' | 'yMm' | 'widthMm' | 'heightMm'>,
  opts: BlueprintTraceOptions = {}
): TracedWallCandidate[] {
  const minLenMm = opts.minWallLengthMm ?? 700;
  const scaleX = underlay.widthMm / Math.max(1, w);
  const scaleY = underlay.heightMm / Math.max(1, h);

  const rawRuns: Array<{
    axis: 'h' | 'v';
    pos: number;
    startPx: number;
    endPx: number;
  }> = [];

  const minHorizPx = Math.max(4, Math.round(minLenMm / scaleX));
  const minVertPx = Math.max(4, Math.round(minLenMm / scaleY));

  // Scan horizontal runs
  for (let y = 1; y < h - 1; y++) {
    let runStart = -1;
    let gap = 0;
    for (let x = 0; x < w; x++) {
      const dark = mask[y * w + x] === 1;
      if (dark) {
        if (runStart === -1) runStart = x;
        gap = 0;
      } else if (runStart !== -1) {
        gap++;
        if (gap > 2) {
          const runEnd = x - gap;
          if (runEnd - runStart >= minHorizPx) {
            rawRuns.push({ axis: 'h', pos: y, startPx: runStart, endPx: runEnd });
          }
          runStart = -1;
          gap = 0;
        }
      }
    }
    if (runStart !== -1) {
      const runEnd = w - 1;
      if (runEnd - runStart >= minHorizPx) {
        rawRuns.push({ axis: 'h', pos: y, startPx: runStart, endPx: runEnd });
      }
    }
  }

  // Scan vertical runs
  for (let x = 1; x < w - 1; x++) {
    let runStart = -1;
    let gap = 0;
    for (let y = 0; y < h; y++) {
      const dark = mask[y * w + x] === 1;
      if (dark) {
        if (runStart === -1) runStart = y;
        gap = 0;
      } else if (runStart !== -1) {
        gap++;
        if (gap > 2) {
          const runEnd = y - gap;
          if (runEnd - runStart >= minVertPx) {
            rawRuns.push({ axis: 'v', pos: x, startPx: runStart, endPx: runEnd });
          }
          runStart = -1;
          gap = 0;
        }
      }
    }
    if (runStart !== -1) {
      const runEnd = h - 1;
      if (runEnd - runStart >= minVertPx) {
        rawRuns.push({ axis: 'v', pos: x, startPx: runStart, endPx: runEnd });
      }
    }
  }

  // Collapse parallel adjacent scanlines belonging to the same wall thickness band
  const merged: Array<{
    axis: 'h' | 'v';
    posSum: number;
    count: number;
    startPx: number;
    endPx: number;
  }> = [];

  for (const run of rawRuns) {
    const existing = merged.find((m) => {
      if (m.axis !== run.axis) return false;
      const avgPos = m.posSum / m.count;
      const overlap =
        Math.min(m.endPx, run.endPx) - Math.max(m.startPx, run.startPx);
      return Math.abs(avgPos - run.pos) <= 5 && overlap >= -3;
    });
    if (existing) {
      existing.posSum += run.pos;
      existing.count += 1;
      existing.startPx = Math.min(existing.startPx, run.startPx);
      existing.endPx = Math.max(existing.endPx, run.endPx);
    } else {
      merged.push({
        axis: run.axis,
        posSum: run.pos,
        count: 1,
        startPx: run.startPx,
        endPx: run.endPx,
      });
    }
  }

  // Require wall bands to be either long or multi-pixel thick to drop single-px border hairlines
  const candidates: TracedWallCandidate[] = [];
  for (const m of merged) {
    const centerPx = m.posSum / m.count;
    if (m.axis === 'h') {
      const wy = Math.round(underlay.yMm + centerPx * scaleY);
      const wx1 = Math.round(underlay.xMm + m.startPx * scaleX);
      const wx2 = Math.round(underlay.xMm + m.endPx * scaleX);
      if (Math.abs(wx2 - wx1) >= minLenMm) {
        candidates.push({
          start: { x: wx1, y: wy },
          end: { x: wx2, y: wy },
          role: 'interior',
        });
      }
    } else {
      const wx = Math.round(underlay.xMm + centerPx * scaleX);
      const wy1 = Math.round(underlay.yMm + m.startPx * scaleY);
      const wy2 = Math.round(underlay.yMm + m.endPx * scaleY);
      if (Math.abs(wy2 - wy1) >= minLenMm) {
        candidates.push({
          start: { x: wx, y: wy1 },
          end: { x: wx, y: wy2 },
          role: 'interior',
        });
      }
    }
  }

  return candidates;
}

/**
 * Loads an uploaded BlueprintUnderlay data URL onto an offscreen canvas,
 * thresholds dark wall strokes, and returns calibrated orthogonal wall vectors.
 */
export async function traceWallsFromBlueprint(
  underlay: BlueprintUnderlay,
  opts: BlueprintTraceOptions = {}
): Promise<TracedWallCandidate[]> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Failed to load blueprint image.'));
    el.src = underlay.imageDataUrl;
  });

  const maxDim = 280;
  const ratio = Math.min(1, maxDim / Math.max(img.width, img.height));
  const w = Math.max(16, Math.round(img.width * ratio));
  const h = Math.max(16, Math.round(img.height * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return [];

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h).data;
  const threshold = opts.luminanceThreshold ?? 135;
  const mask = new Uint8Array(w * h);

  for (let i = 0; i < w * h; i++) {
    const r = imgData[i * 4];
    const g = imgData[i * 4 + 1];
    const b = imgData[i * 4 + 2];
    const a = imgData[i * 4 + 3];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    if (a > 120 && lum <= threshold) {
      mask[i] = 1;
    }
  }

  return extractOrthogonalWallsFromMask(mask, w, h, underlay, opts);
}

/**
 * Converts normalized Vision LLM wall segments [0..1] into millimeter coordinates
 * aligned to the calibrated BlueprintUnderlay and axis-snaps within 4 degrees.
 */
export function normalizeVisionTracedWalls(
  rawWalls: Array<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    role?: 'boundary' | 'interior';
  }>,
  underlay: Pick<BlueprintUnderlay, 'xMm' | 'yMm' | 'widthMm' | 'heightMm'>,
  minWallLengthMm = 450
): TracedWallCandidate[] {
  const out: TracedWallCandidate[] = [];
  for (const w of rawWalls) {
    const x1 = Math.max(0, Math.min(1, Number(w.x1)));
    const y1 = Math.max(0, Math.min(1, Number(w.y1)));
    const x2 = Math.max(0, Math.min(1, Number(w.x2)));
    const y2 = Math.max(0, Math.min(1, Number(w.y2)));
    if ([x1, y1, x2, y2].some((v) => !Number.isFinite(v))) continue;

    let sx = Math.round(underlay.xMm + x1 * underlay.widthMm);
    let sy = Math.round(underlay.yMm + y1 * underlay.heightMm);
    let ex = Math.round(underlay.xMm + x2 * underlay.widthMm);
    let ey = Math.round(underlay.yMm + y2 * underlay.heightMm);

    const dx = Math.abs(ex - sx);
    const dy = Math.abs(ey - sy);
    if (dx > 0 && dy / dx < 0.07) {
      const midY = Math.round((sy + ey) / 2);
      sy = midY;
      ey = midY;
    } else if (dy > 0 && dx / dy < 0.07) {
      const midX = Math.round((sx + ex) / 2);
      sx = midX;
      ex = midX;
    }

    if (Math.hypot(ex - sx, ey - sy) < minWallLengthMm) continue;
    out.push({
      start: { x: sx, y: sy },
      end: { x: ex, y: ey },
      role: 'interior',
    });
  }
  return out;
}
