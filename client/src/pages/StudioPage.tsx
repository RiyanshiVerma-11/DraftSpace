import React, { useCallback, useEffect, useRef, useState } from 'react';
import { GripVertical, SlidersHorizontal } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { projectsApi } from '../api/client.ts';
import { Scene3DView } from '../canvas/Scene3DView.tsx';
import {
  Canvas2DViewport,
  type ShapeStampDims,
} from '../components/studio/Canvas2DViewport.tsx';
import { EstimateInsightsModal } from '../components/studio/EstimateInsightsModal.tsx';
import { AiStudioModal } from '../components/studio/AiStudioModal.tsx';
import { ExportModal } from '../components/studio/ExportModal.tsx';
import { InspectorPanel } from '../components/studio/InspectorPanel.tsx';
import { ShareModal } from '../components/studio/ShareModal.tsx';
import { ShortcutsModal } from '../components/studio/ShortcutsModal.tsx';
import { StudioHeader } from '../components/studio/StudioHeader.tsx';
import { ToolRail } from '../components/studio/ToolRail.tsx';
import { BudgetSliderBar } from '../components/studio/BudgetSliderBar.tsx';
import { NbcComplianceDock } from '../components/studio/NbcComplianceDock.tsx';
import { PhysicsHeatmapDock } from '../components/studio/PhysicsHeatmapDock.tsx';
import { ClientTourDock } from '../components/studio/ClientTourDock.tsx';
import { AiRenderDock } from '../components/studio/AiRenderModal.tsx';
import { VastuChatbotWidget } from '../components/studio/VastuChatbotWidget.tsx';
import { PlotSetupWizard } from '../components/wizard/PlotSetupWizard.tsx';
import { toMm } from '../core/units.ts';
import { useStudioStore } from '../store/studioStore.ts';

export const StudioPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const {
    project,
    viewMode,
    activeSmartPanel,
    setActiveSmartPanel,
    saveStatus,
    loadProject,
    setSaveStatus,
    fitToViewport,
    setTool,
    updateConfig,
    renameProject,
  } = useStudioStore();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [boqTab, setBoqTab] = useState<'boq' | 'insights' | null>(null);
  const [aiTab, setAiTab] = useState<'prompt' | 'critic' | 'photo' | null>(null);
  const [aiTargetRoomId, setAiTargetRoomId] = useState<string | null>(null);
  const [mepSubMode, setMepSubMode] = useState<'fixture' | 'run'>('fixture');
  const [shareOpen, setShareOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);
  const [splitPercent, setSplitPercent] = useState(50);
  const [draggingSplit, setDraggingSplit] = useState(false);

  const [shapeDims, setShapeDims] = useState<ShapeStampDims>(() => ({
    widthMm: toMm(12, 'ft'),
    depthMm: toMm(10, 'ft'),
    cutoutWidthMm: toMm(5, 'ft'),
    cutoutDepthMm: toMm(4, 'ft'),
  }));

  const viewportWrapperRef = useRef<HTMLDivElement | null>(null);

  // Load project from API
  useEffect(() => {
    if (!id) return;
    let active = true;
    setLoading(true);
    setLoadError(null);

    projectsApi
      .get(id)
      .then(({ project: fetched }) => {
        if (!active) return;
        loadProject(fetched);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(
          err instanceof Error ? err.message : 'Unable to load floor plan.'
        );
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [id, loadProject]);

  const performSave = useCallback(async () => {
    const current = useStudioStore.getState().project;
    if (!current) return;
    setSaveStatus('saving');
    try {
      await projectsApi.update(current.id, {
        name: current.name,
        config: current.config,
        walls: current.walls,
        openings: current.openings,
        rooms: current.rooms,
        furniture: current.furniture,
        pillars: current.pillars,
        underlay: current.underlay,
        mepItems: current.mepItems,
        mepRuns: current.mepRuns,
        floors: current.floors,
        activeFloorIndex: current.activeFloorIndex,
      });
      localStorage.removeItem(`draftspace_backup_${current.id}`);
      setSaveStatus('saved');
    } catch {
      localStorage.setItem(
        `draftspace_backup_${current.id}`,
        JSON.stringify(current)
      );
      setSaveStatus('error');
    }
  }, [setSaveStatus]);

  // Debounced auto-save whenever project becomes dirty
  useEffect(() => {
    if (saveStatus !== 'dirty') return;
    const timer = setTimeout(() => {
      void performSave();
    }, 1100);
    return () => clearTimeout(timer);
  }, [saveStatus, project, performSave]);

  // Warn before closing tab if unsaved changes are pending
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (saveStatus === 'dirty' || saveStatus === 'saving') {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [saveStatus]);

  // Drag handler for slideable 2D | 3D split divider
  useEffect(() => {
    if (!draggingSplit) return;
    const onPointerMove = (e: PointerEvent) => {
      const el = viewportWrapperRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width < 100) return;
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setSplitPercent(Math.max(22, Math.min(78, pct)));
    };
    const onPointerUp = () => setDraggingSplit(false);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [draggingSplit]);

  // Global tool hotkeys & Ctrl+S
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void performSave();
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const k = e.key.toLowerCase();
      if (k === 'v') setTool('select');
      else if (k === 'w') setTool('wall');
      else if (k === 's') setTool('shape');
      else if (k === 'o') setTool('opening');
      else if (k === 'f') setTool('furniture');
      else if (k === 'p') setTool('pillar');
      else if (k === 'e') setTool('mep');
      else if (k === 'b') setTool('blueprint');
      else if (k === 'm') setTool('measure');
      else if (k === 'h') setTool('pan');
      else if (e.key === '?') setHelpOpen((v) => !v);
    };

    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setTool, performSave]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="text-sm font-medium text-slate-600">
          Loading Floor Plan Studio...
        </div>
      </div>
    );
  }

  if (loadError || !project) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-50 px-4">
        <p className="text-sm font-semibold text-red-600">
          {loadError || 'Project not found.'}
        </p>
        <button
          type="button"
          onClick={() => navigate('/dashboard')}
          className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
        >
          Back to Plans
        </button>
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-slate-50">
      <StudioHeader
        onFitView={() => {
          const el = viewportWrapperRef.current;
          if (el) fitToViewport(el.clientWidth, el.clientHeight);
        }}
        onOpenPlotWizard={() => setWizardOpen(true)}
        onOpenBoq={() => setBoqTab('boq')}
        onOpenAiStudio={() => {
          setAiTargetRoomId(null);
          setAiTab('prompt');
        }}
        onOpenRoomPhoto={() => {
          setAiTargetRoomId(null);
          setAiTab('photo');
        }}
        onOpenShare={() => setShareOpen(true)}
        onOpenExport={() => setExportOpen(true)}
        onSaveNow={() => void performSave()}
        onOpenHelp={() => setHelpOpen(true)}
      />

      <div className="flex flex-1 overflow-hidden">
        <ToolRail
          shapeDims={shapeDims}
          onChangeShapeDims={setShapeDims}
          mepSubMode={mepSubMode}
          onChangeMepSubMode={setMepSubMode}
          smartOnly={viewMode === '3d'}
          activeSmartPanel={activeSmartPanel}
          onToggleSmartPanel={(panel) =>
            setActiveSmartPanel(activeSmartPanel === panel ? null : panel)
          }
        />

        <main
          ref={viewportWrapperRef}
          className="relative flex flex-1 overflow-hidden"
        >
          {viewMode === '2d' && (
            <Canvas2DViewport shapeDims={shapeDims} mepSubMode={mepSubMode} />
          )}
          {viewMode === '3d' && <Scene3DView project={project} />}
          {viewMode === 'split' && (
            <div className="flex h-full w-full overflow-hidden">
              <div
                style={{ width: `${splitPercent}%` }}
                className={`relative h-full shrink-0 overflow-hidden ${
                  draggingSplit ? 'pointer-events-none select-none' : ''
                }`}
              >
                <Canvas2DViewport
                  shapeDims={shapeDims}
                  mepSubMode={mepSubMode}
                  hideSunControl
                />
              </div>

              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize 2D and 3D split view"
                onPointerDown={(e) => {
                  e.preventDefault();
                  setDraggingSplit(true);
                }}
                onDoubleClick={() => setSplitPercent(50)}
                title="Drag to resize · Double-click to reset 50/50"
                className={`group relative z-20 flex w-2 shrink-0 cursor-col-resize items-center justify-center transition-colors ${
                  draggingSplit
                    ? 'bg-blue-600'
                    : 'bg-slate-200 hover:bg-blue-500'
                }`}
              >
                <div className="flex h-9 w-4 items-center justify-center rounded-full border border-slate-300 bg-white text-slate-500 shadow-sm group-hover:border-blue-500 group-hover:text-blue-600">
                  <GripVertical className="h-3.5 w-3.5" />
                </div>
              </div>

              <div
                className={`relative h-full min-w-0 flex-1 overflow-hidden ${
                  draggingSplit ? 'pointer-events-none select-none' : ''
                }`}
              >
                <Scene3DView project={project} compact />
              </div>
            </div>
          )}
        </main>

        <InspectorPanel
          onOpenPlotWizard={() => setWizardOpen(true)}
          onOpenBoq={(t = 'boq') => setBoqTab(t)}
          onOpenRoomPhotoForRoom={(roomId) => {
            setAiTargetRoomId(roomId);
            setAiTab('photo');
          }}
          className="hidden lg:block w-72 shrink-0 overflow-y-auto border-l border-slate-200 bg-white p-4 text-xs"
        />

        {/* Mobile / Tablet Properties Drawer Toggle (< lg screens) */}
        <button
          type="button"
          onClick={() => setMobileInspectorOpen(true)}
          className="fixed right-3 top-20 z-30 inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white/95 px-3 py-1.5 text-xs font-bold text-slate-900 shadow-lg backdrop-blur-xs hover:bg-slate-50 lg:hidden cursor-pointer"
          aria-label="Open Properties Panel"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 text-blue-600" />
          <span>Properties</span>
        </button>

        {mobileInspectorOpen && (
          <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/45 backdrop-blur-[1px] lg:hidden">
            <div
              className="flex-1"
              onClick={() => setMobileInspectorOpen(false)}
            />
            <InspectorPanel
              onOpenPlotWizard={() => {
                setMobileInspectorOpen(false);
                setWizardOpen(true);
              }}
              onOpenBoq={(t = 'boq') => {
                setMobileInspectorOpen(false);
                setBoqTab(t);
              }}
              onOpenRoomPhotoForRoom={(roomId) => {
                setMobileInspectorOpen(false);
                setAiTargetRoomId(roomId);
                setAiTab('photo');
              }}
              onCloseMobile={() => setMobileInspectorOpen(false)}
              className="h-full w-[310px] max-w-[90vw] overflow-y-auto border-l border-slate-200 bg-white p-4 text-xs shadow-2xl"
            />
          </div>
        )}
      </div>

      {wizardOpen && (
        <PlotSetupWizard
          mode="edit"
          initialName={project.name}
          initialConfig={project.config}
          onClose={() => setWizardOpen(false)}
          onConfirm={({ name, config, regenerateBoundary }) => {
            if (name !== project.name) renameProject(name);
            updateConfig(config, regenerateBoundary);
            setWizardOpen(false);
            setTimeout(() => {
              const el = viewportWrapperRef.current;
              if (el) fitToViewport(el.clientWidth, el.clientHeight);
            }, 40);
          }}
        />
      )}

      {boqTab && (
        <EstimateInsightsModal
          project={project}
          initialTab={boqTab}
          onClose={() => setBoqTab(null)}
        />
      )}

      {aiTab && (
        <AiStudioModal
          initialTab={aiTab}
          targetRoomId={aiTargetRoomId}
          onClose={() => {
            setAiTab(null);
            setAiTargetRoomId(null);
          }}
          onFitAfterGenerate={() => {
            const el = viewportWrapperRef.current;
            if (el) fitToViewport(el.clientWidth, el.clientHeight);
          }}
        />
      )}

      {shareOpen && (
        <ShareModal
          onEnsureSaved={performSave}
          onClose={() => setShareOpen(false)}
        />
      )}

      {exportOpen && (
        <ExportModal project={project} onClose={() => setExportOpen(false)} />
      )}

      {helpOpen && <ShortcutsModal onClose={() => setHelpOpen(false)} />}

      <BudgetSliderBar
        controlledOpen={activeSmartPanel === 'budget'}
        onClosePanel={() => setActiveSmartPanel(null)}
      />
      <NbcComplianceDock
        controlledOpen={activeSmartPanel === 'nbc'}
        onClosePanel={() => setActiveSmartPanel(null)}
      />
      <PhysicsHeatmapDock
        controlledOpen={activeSmartPanel === 'climate'}
        onClosePanel={() => setActiveSmartPanel(null)}
      />
      <ClientTourDock
        controlledOpen={activeSmartPanel === 'tour'}
        onClosePanel={() => setActiveSmartPanel(null)}
      />
      <AiRenderDock
        controlledOpen={activeSmartPanel === 'render'}
        onClosePanel={() => setActiveSmartPanel(null)}
      />
      <VastuChatbotWidget />
    </div>
  );
};
