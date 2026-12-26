import React, { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Box, Columns2, Download, Layers, Maximize2 } from 'lucide-react';
import { projectsApi } from '../api/client.ts';
import { Scene3DView } from '../canvas/Scene3DView.tsx';
import { renderFloorPlan2D } from '../canvas/renderer2d.ts';
import { BrandMark } from '../components/layout/Navbar.tsx';
import { ExportModal } from '../components/studio/ExportModal.tsx';
import { SunTimeControl } from '../components/studio/SunTimeControl.tsx';
import { formatLength } from '../core/units.ts';
import { useStudioStore } from '../store/studioStore.ts';
import type { Point2D } from '../types/floorplan.ts';

export const PublicViewPage: React.FC = () => {
  const { shareId } = useParams<{ shareId: string }>();
  const {
    project,
    viewMode,
    camera,
    loadProject,
    setViewMode,
    setUnit,
    switchFloor,
    setCamera,
    fitToViewport,
  } = useStudioStore();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const panRef = useRef<{ start: Point2D; origPan: Point2D } | null>(null);

  useEffect(() => {
    if (!shareId) return;
    let active = true;
    setLoading(true);
    projectsApi
      .getPublic(shareId)
      .then(({ project: shared }) => {
        if (!active) return;
        loadProject(shared);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Shared link unavailable.');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [shareId, loadProject]);

  // Fit 2D canvas on load
  useEffect(() => {
    if (!project || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (rect.width > 20 && rect.height > 20) {
      fitToViewport(rect.width, rect.height);
    }
  }, [project?.id, fitToViewport]);

  // Render read-only 2D view
  useEffect(() => {
    if (viewMode === '3d') return;
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container || !project) return;

    const draw = () => {
      const rect = container.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderFloorPlan2D(ctx, rect.width, rect.height, project, camera, {
        gridEnabled: true,
        dimensionsEnabled: true,
      });
    };

    draw();
    const obs = new ResizeObserver(draw);
    obs.observe(container);
    return () => obs.disconnect();
  }, [project, camera, viewMode]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">
        Loading shared floor plan...
      </div>
    );
  }

  if (error || !project) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-50 p-6 text-center">
        <BrandMark className="h-10 w-10" />
        <h1 className="text-lg font-bold text-slate-900">Link Unavailable</h1>
        <p className="text-sm text-slate-600">{error}</p>
        <Link
          to="/"
          className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white"
        >
          Go to DraftSpace
        </Link>
      </div>
    );
  }

  const cfg = project.config;

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-slate-50">
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4">
        <div className="flex min-w-0 items-center gap-3">
          <Link to="/" className="flex items-center gap-2">
            <BrandMark className="h-7 w-7" />
          </Link>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-sm font-bold text-slate-900">
                {project.name}
              </h1>
              <span className="rounded bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                Read-Only Preview
              </span>
            </div>
            <p className="font-mono-tabular text-[11px] text-slate-500">
              {formatLength(cfg.breadthMm, cfg.unit)} ×{' '}
              {formatLength(cfg.lengthMm, cfg.unit)} ·{' '}
              <span className="capitalize">{cfg.facing} Facing</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {project.floors && project.floors.length > 1 && (
            <div className="hidden items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 sm:flex">
              <Layers className="h-3.5 w-3.5 text-slate-500" />
              <select
                value={project.activeFloorIndex ?? 0}
                onChange={(e) => switchFloor(Number(e.target.value))}
                className="bg-transparent text-xs font-semibold text-slate-800 focus:outline-none"
              >
                {project.floors.map((fl, i) => (
                  <option key={fl.id} value={i}>
                    {fl.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="hidden rounded-lg border border-slate-200 bg-slate-50 p-0.5 sm:flex">
            {(['ft', 'cm', 'm'] as const).map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => setUnit(u)}
                className={`rounded px-2 py-1 text-xs font-semibold ${
                  cfg.unit === u
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600'
                }`}
              >
                {u}
              </button>
            ))}
          </div>

          <div className="flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('2d')}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                viewMode === '2d' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
              }`}
            >
              2D Plan
            </button>
            <button
              type="button"
              onClick={() => setViewMode('split')}
              className={`hidden items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold sm:flex ${
                viewMode === 'split'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'text-slate-600'
              }`}
            >
              <Columns2 className="h-3.5 w-3.5" />
              <span>Split</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('3d')}
              className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold ${
                viewMode === '3d'
                  ? 'bg-blue-600 text-white shadow-2xs'
                  : 'text-slate-600'
              }`}
            >
              <Box className="h-3.5 w-3.5" />
              <span>3D Walk</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setExportOpen(true)}
            className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Export</span>
          </button>
        </div>
      </header>

      <main className="relative flex flex-1 overflow-hidden">
        {viewMode !== '3d' && (
          <div
            ref={containerRef}
            className={`relative h-full overflow-hidden ${
              viewMode === 'split' ? 'w-1/2 border-r border-slate-300' : 'w-full'
            }`}
          >
            <canvas
              ref={canvasRef}
              onPointerDown={(e) => {
                panRef.current = {
                  start: { x: e.clientX, y: e.clientY },
                  origPan: { x: camera.panX, y: camera.panY },
                };
              }}
              onPointerMove={(e) => {
                if (!panRef.current) return;
                setCamera({
                  ...camera,
                  panX: panRef.current.origPan.x + (e.clientX - panRef.current.start.x),
                  panY: panRef.current.origPan.y + (e.clientY - panRef.current.start.y),
                });
              }}
              onPointerUp={() => {
                panRef.current = null;
              }}
              onWheel={(e) => {
                e.preventDefault();
                const rect = canvasRef.current!.getBoundingClientRect();
                const lx = e.clientX - rect.left;
                const ly = e.clientY - rect.top;
                const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
                const nextZoom = Math.max(0.006, Math.min(0.4, camera.zoomPxPerMm * factor));
                const r = nextZoom / camera.zoomPxPerMm;
                setCamera({
                  zoomPxPerMm: nextZoom,
                  panX: lx - (lx - camera.panX) * r,
                  panY: ly - (ly - camera.panY) * r,
                });
              }}
              className="block h-full w-full touch-none cursor-grab active:cursor-grabbing"
            />
            <button
              type="button"
              onClick={() => {
                if (containerRef.current) {
                  fitToViewport(
                    containerRef.current.clientWidth,
                    containerRef.current.clientHeight
                  );
                }
              }}
              title="Fit view"
              className="absolute top-4 left-4 rounded-lg border border-slate-200 bg-white/95 p-2 text-slate-700 shadow-xs hover:bg-white"
            >
              <Maximize2 className="h-4 w-4" />
            </button>
            <SunTimeControl className="right-4 bottom-4" />
          </div>
        )}

        {viewMode !== '2d' && (
          <div className={viewMode === 'split' ? 'relative h-full w-1/2' : 'relative h-full w-full'}>
            <Scene3DView project={project} compact={viewMode === 'split'} />
          </div>
        )}
      </main>

      {exportOpen && (
        <ExportModal project={project} onClose={() => setExportOpen(false)} />
      )}
    </div>
  );
};
