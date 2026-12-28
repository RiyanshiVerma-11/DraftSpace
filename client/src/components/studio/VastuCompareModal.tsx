import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Loader2,
  X,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { projectsApi } from '../../api/client';
import { renderFloorPlan2D, worldToScreen } from '../../canvas/renderer2d';
import {
  computeCenteredCameraForViewport,
  getProjectPlotBounds,
} from '../../core/cameraMath';
import {
  applyDeterministicVastuFixesOnCopy,
  type VastuFixChange,
} from '../../core/vastuAutoFix';
import { useStudioStore } from '../../store/studioStore';
import type { FloorPlanProject } from '../../types/floorplan';

function drawHighlightRings(
  ctx: CanvasRenderingContext2D,
  project: FloorPlanProject,
  cam: { zoomPxPerMm: number; panX: number; panY: number },
  changedIds: Set<string>,
  changedRoomIds: Set<string>,
  strokeColor: string,
  fillColor: string,
  badgeText: string
) {
  const z = cam.zoomPxPerMm;
  for (const room of project.rooms) {
    if (!changedRoomIds.has(room.id) || room.polygon.length < 3) continue;
    ctx.save();
    ctx.fillStyle = fillColor;
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 5]);
    ctx.beginPath();
    room.polygon.forEach((pt, idx) => {
      const sp = worldToScreen(pt, cam);
      if (idx === 0) ctx.moveTo(sp.x, sp.y);
      else ctx.lineTo(sp.x, sp.y);
    });
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);

    const c = worldToScreen(room.center, cam);
    ctx.font = 'bold 11px system-ui, sans-serif';
    const tag = `${badgeText === 'FIXED' ? 'MOVED' : 'BEFORE'}: ${room.name}`;
    const tw = ctx.measureText(tag).width;
    ctx.fillStyle = strokeColor;
    ctx.beginPath();
    ctx.roundRect(c.x - tw / 2 - 8, c.y + 20, tw + 16, 20, 10);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tag, c.x, c.y + 30);
    ctx.restore();
  }

  for (const item of project.furniture) {
    if (!changedIds.has(item.id)) continue;
    const scr = worldToScreen({ x: item.x, y: item.y }, cam);
    const w = item.widthMm * z + 14;
    const d = item.depthMm * z + 14;

    ctx.save();
    ctx.translate(scr.x, scr.y);
    ctx.rotate((item.rotationDeg * Math.PI) / 180);
    ctx.fillStyle = fillColor;
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 3;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.roundRect(-w / 2, -d / 2, w, d, 10);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Crisp pill tag above highlighted item
    ctx.save();
    ctx.font = 'bold 11px system-ui, sans-serif';
    const label = `${badgeText}: ${item.name}`;
    const tw = ctx.measureText(label).width;
    const bx = scr.x - tw / 2 - 7;
    const by = scr.y - Math.max(w, d) / 2 - 24;
    ctx.fillStyle = strokeColor;
    ctx.beginPath();
    ctx.roundRect(bx, by, tw + 14, 20, 10);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, bx + 7, by + 10);
    ctx.restore();
  }
}

const PlanCanvasPane: React.FC<{
  project: FloorPlanProject;
  changedIds: Set<string>;
  changedRoomIds: Set<string>;
  variant: 'original' | 'fixed';
}> = ({ project, changedIds, changedRoomIds, variant }) => {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState({ w: 500, h: 420 });

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setSize({ w: Math.round(r.width), h: Math.round(r.height) });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(size.w * dpr));
    canvas.height = Math.max(1, Math.round(size.h * dpr));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const bounds = getProjectPlotBounds(
      project.config.breadthMm,
      project.config.lengthMm,
      project.walls
    );
    const padX = Math.max(100, size.w - 72);
    const padY = Math.max(100, size.h - 72);
    const zoom = Math.min(
      padX / Math.max(1, bounds.maxX - bounds.minX),
      padY / Math.max(1, bounds.maxY - bounds.minY)
    );
    const cam = computeCenteredCameraForViewport(
      zoom,
      bounds,
      size.w,
      size.h
    );

    renderFloorPlan2D(ctx, size.w, size.h, project, cam, {
      gridEnabled: true,
      backgroundHex: variant === 'fixed' ? '#F0FDF4' : '#F8FAFC',
    });

    if (changedIds.size > 0 || changedRoomIds.size > 0) {
      drawHighlightRings(
        ctx,
        project,
        cam,
        changedIds,
        changedRoomIds,
        variant === 'fixed' ? '#047857' : '#B45309',
        variant === 'fixed'
          ? 'rgba(16, 185, 129, 0.22)'
          : 'rgba(245, 158, 11, 0.22)',
        variant === 'fixed' ? 'FIXED' : 'BEFORE'
      );
    }
  }, [project, size, changedIds, changedRoomIds, variant]);

  return (
    <div ref={wrapRef} className="relative h-full w-full overflow-hidden">
      <canvas ref={canvasRef} className="h-full w-full block" />
    </div>
  );
};

export const VastuCompareModal: React.FC<{
  originalProject: FloorPlanProject;
  targetRoomId?: string;
  targetRoomName?: string;
  onApplied?: (appliedCount: number, afterScore: number) => void;
  onClose: () => void;
}> = ({ originalProject, targetRoomId, targetRoomName, onApplied, onClose }) => {
  const navigate = useNavigate();
  const applyVastuFixes = useStudioStore((s) => s.applyVastuFixes);
  const [scope, setScope] = useState<'room' | 'house'>(() => {
    if (!targetRoomId) return 'house';
    const roomCheck = applyDeterministicVastuFixesOnCopy(
      originalProject,
      targetRoomId
    );
    return roomCheck.changes.length > 0 ? 'room' : 'house';
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const result = useMemo(
    () =>
      applyDeterministicVastuFixesOnCopy(
        originalProject,
        scope === 'room' ? targetRoomId : undefined
      ),
    [originalProject, scope, targetRoomId]
  );

  const changedIds = useMemo(
    () =>
      new Set(
        result.changes
          .filter((c: VastuFixChange) => c.kind !== 'room-swap')
          .map((c: VastuFixChange) => c.itemId)
      ),
    [result.changes]
  );

  const changedRoomIds = useMemo(() => {
    const ids = new Set<string>();
    for (const c of result.changes) {
      if (c.roomIds) {
        for (const rid of c.roomIds) ids.add(rid);
      }
    }
    return ids;
  }, [result.changes]);

  function handleApplyToCurrentPlan() {
    const res = applyVastuFixes(scope === 'room' ? targetRoomId : undefined);
    if (res && res.changes.length > 0) {
      onApplied?.(res.changes.length, res.afterScore);
      onClose();
    }
  }

  async function handleSaveAndOpen() {
    setSaving(true);
    setError(null);
    try {
      const fixed = result.fixedProject;
      const created = await projectsApi.create({
        name: fixed.name,
        config: fixed.config,
        walls: fixed.walls,
        openings: fixed.openings,
        rooms: fixed.rooms,
        furniture: fixed.furniture,
        pillars: fixed.pillars,
        underlay: fixed.underlay,
        mepItems: fixed.mepItems,
        mepRuns: fixed.mepRuns,
        floors: fixed.floors,
        activeFloorIndex: fixed.activeFloorIndex,
      });
      onClose();
      navigate(`/studio/${created.project.id}`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not save the Vastu Copy project.'
      );
    } finally {
      setSaving(false);
    }
  }

  return createPortal(
    <div
      data-vastu-popover="true"
      onWheel={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className="fixed inset-0 z-[100] flex flex-col bg-slate-900/75 p-3 sm:p-5 backdrop-blur-xs select-text"
    >
      <div className="flex h-full w-full flex-col overflow-hidden rounded-2xl border-2 border-slate-300 bg-white shadow-2xl text-slate-900">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3">
          <div>
            <h2 className="text-sm font-bold text-slate-950">
              Side-by-Side Vastu Compare — Original vs Vastu Copy
            </h2>
            <p className="text-xs font-medium text-slate-700">
              Your original plan is completely safe. Changed items are highlighted on both sides.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {targetRoomId && (
              <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setScope('room')}
                  className={`rounded-md px-2.5 py-1 cursor-pointer ${
                    scope === 'room'
                      ? 'bg-orange-700 text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {targetRoomName ?? 'This Room'}
                </button>
                <button
                  type="button"
                  onClick={() => setScope('house')}
                  className={`rounded-md px-2.5 py-1 cursor-pointer ${
                    scope === 'house'
                      ? 'bg-orange-700 text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  Whole House
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-700 hover:bg-slate-200 cursor-pointer"
              aria-label="Close Compare View"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Split Dual Canvas View */}
        <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-300">
          {/* LEFT: Original */}
          <div className="flex min-h-0 flex-col">
            <div className="flex items-center justify-between border-b border-slate-200 bg-amber-50 px-4 py-2">
              <span className="text-xs font-bold text-amber-950">
                LEFT · Your Original Plan
              </span>
              <span className="rounded-full border border-amber-400 bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-950">
                Score: {result.beforeScore}/100
              </span>
            </div>
            <div className="min-h-0 flex-1">
              <PlanCanvasPane
                project={originalProject}
                changedIds={changedIds}
                changedRoomIds={changedRoomIds}
                variant="original"
              />
            </div>
          </div>

          {/* RIGHT: Vastu Copy */}
          <div className="flex min-h-0 flex-col">
            <div className="flex items-center justify-between border-b border-emerald-200 bg-emerald-50 px-4 py-2">
              <span className="text-xs font-bold text-emerald-950">
                RIGHT · Vastu Fixed Preview
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400 bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-950">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Score: {result.afterScore}/100
              </span>
            </div>
            <div className="min-h-0 flex-1">
              <PlanCanvasPane
                project={result.fixedProject}
                changedIds={changedIds}
                changedRoomIds={changedRoomIds}
                variant="fixed"
              />
            </div>
          </div>
        </div>

        {/* Bottom Changelog & Actions */}
        <div className="border-t border-slate-200 bg-white px-4 py-3">
          {result.changes.length > 0 ? (
            <div className="mb-2.5 flex flex-wrap gap-2">
              {result.changes.map((c) => (
                <div
                  key={c.itemId}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-950"
                >
                  <strong>{c.roomName} · {c.itemName}:</strong>
                  <span>{c.fromDesc}</span>
                  <ArrowRight className="h-3.5 w-3.5 text-emerald-700" />
                  <strong>{c.toDesc}</strong>
                </div>
              ))}
            </div>
          ) : (
            <div className="mb-2.5 text-xs font-medium text-slate-700">
              No automatic furniture rotation changes needed in this scope. Try switching to <strong>Whole House</strong> above.
            </div>
          )}

          {error && (
            <div className="mb-2 rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-900">
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100 cursor-pointer"
            >
              Keep Original
            </button>
            <button
              type="button"
              onClick={handleSaveAndOpen}
              disabled={saving || result.changes.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-700 bg-white px-4 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50 cursor-pointer"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ExternalLink className="h-4 w-4" />
              )}
              Save as New Copy
            </button>
            <button
              type="button"
              onClick={handleApplyToCurrentPlan}
              disabled={saving || result.changes.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
            >
              <CheckCircle2 className="h-4 w-4" />
              Apply to Current Plan
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
