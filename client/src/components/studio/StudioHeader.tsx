import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Box,
  Calculator,
  Camera,
  Check,
  ChevronDown,
  Columns2,
  Compass,
  Download,
  FileImage,
  HelpCircle,
  Layers,
  Plus,
  Redo2,
  Settings2,
  Share2,
  SlidersHorizontal,
  Trash2,
  Undo2,
  Wand2,
} from 'lucide-react';
import { buildBoqCsv } from '../../core/estimator.ts';
import { exportAsObj3D } from '../../core/exporter.ts';
import { UNIT_SHORT } from '../../core/units.ts';
import { useStudioStore } from '../../store/studioStore.ts';
import type { UnitType } from '../../types/floorplan.ts';

interface StudioHeaderProps {
  onFitView?: () => void;
  onOpenPlotWizard: () => void;
  onOpenBoq?: () => void;
  onOpenAiStudio?: () => void;
  onOpenRoomPhoto?: () => void;
  onOpenShare: () => void;
  onOpenExport: () => void;
  onSaveNow: () => void;
  onOpenHelp: () => void;
}

const UNIT_OPTIONS: Array<{ value: UnitType; label: string; short: string }> = [
  { value: 'ft', label: 'Feet (ft)', short: 'ft' },
  { value: 'in', label: 'Inches (in)', short: 'in' },
  { value: 'cm', label: 'Centimeters (cm)', short: 'cm' },
  { value: 'm', label: 'Meters (m)', short: 'm' },
  { value: 'mm', label: 'Millimeters (mm)', short: 'mm' },
];

export const StudioHeader: React.FC<StudioHeaderProps> = ({
  onOpenPlotWizard,
  onOpenAiStudio,
  onOpenRoomPhoto,
  onOpenShare,
  onOpenExport,
  onSaveNow,
  onOpenHelp,
}) => {
  const {
    project,
    past,
    future,
    viewMode,
    gridEnabled,
    snapEnabled,
    orthoEnabled,
    dimensionsEnabled,
    showVastuGrid,
    showMepLayer,
    showBelowGhost,
    saveStatus,
    renameProject,
    setUnit,
    updateConfig,
    setViewMode,
    addFloor,
    switchFloor,
    deleteFloor,
    toggleGrid,
    toggleSnap,
    toggleOrtho,
    toggleDimensions,
    toggleVastuGrid,
    toggleMepLayer,
    toggleBelowGhost,
    undo,
    redo,
  } = useStudioStore();

  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [openMenu, setOpenMenu] = useState<'units' | 'display' | 'export' | null>(
    null
  );
  const headerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const onDocDown = (e: MouseEvent) => {
      if (
        headerRef.current &&
        !headerRef.current.contains(e.target as Node)
      ) {
        setOpenMenu(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    document.addEventListener('mousedown', onDocDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  if (!project) return null;

  const isUpperFloor = (project.activeFloorIndex ?? 0) > 0;
  const activeOverlayCount = [
    gridEnabled,
    snapEnabled,
    orthoEnabled,
    dimensionsEnabled,
    project.config.showSunlight,
    showVastuGrid,
    showMepLayer,
  ].filter(Boolean).length;

  const downloadBoqReport = () => {
    const csv = buildBoqCsv(project);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${
      project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'plan'
    }-boq.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const displaySwitches: Array<{
    id: string;
    label: string;
    hint: string;
    active: boolean;
    onToggle: () => void;
    accent?: string;
  }> = [
    {
      id: 'grid',
      label: 'Grid Lines',
      hint: 'Reference drafting grid',
      active: gridEnabled,
      onToggle: toggleGrid,
    },
    {
      id: 'snap',
      label: 'Magnetic Snap',
      hint: 'Snap to endpoints & walls',
      active: snapEnabled,
      onToggle: toggleSnap,
    },
    {
      id: 'ortho',
      label: 'Smart 90° Wall Snap',
      hint: 'Auto-snaps near 90° (±14°); tilt further for free angles',
      active: orthoEnabled,
      onToggle: toggleOrtho,
    },
    {
      id: 'dims',
      label: 'Dimension Labels',
      hint: 'Show room & wall measurements',
      active: dimensionsEnabled,
      onToggle: toggleDimensions,
    },
    {
      id: 'sun',
      label: 'Solar Sunlight Arc',
      hint: 'Daylight orb & window sunbeams',
      active: project.config.showSunlight,
      onToggle: () =>
        updateConfig({ showSunlight: !project.config.showSunlight }),
      accent: 'bg-amber-500',
    },
    {
      id: 'vastu',
      label: '3×3 Vastu Mandala',
      hint: 'Directional quadrants & room checks',
      active: showVastuGrid,
      onToggle: toggleVastuGrid,
      accent: 'bg-amber-600',
    },
    {
      id: 'mep',
      label: 'Plumbing & Electrical (MEP)',
      hint: 'Switchboards, lights, ACs & pipes',
      active: showMepLayer,
      onToggle: toggleMepLayer,
      accent: 'bg-emerald-600',
    },
  ];

  if (isUpperFloor) {
    displaySwitches.push({
      id: 'ghost',
      label: 'Ghost Floor Below',
      hint: 'Align upper walls, pillars & stairs',
      active: showBelowGhost,
      onToggle: toggleBelowGhost,
      accent: 'bg-indigo-600',
    });
  }

  return (
    <header
      ref={headerRef}
      className="relative z-30 flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-2.5 py-1.5 md:h-14 md:flex-nowrap md:px-3 md:py-0"
    >
      {/* Left: Project Navigation + Floor + Undo/Redo + Units + Display */}
      <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2">
        <Link
          to="/dashboard"
          className="flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span className="hidden xl:inline">Plans</span>
        </Link>

        {editingName ? (
          <input
            autoFocus
            value={nameDraft}
            onChange={(e) => setNameDraft(e.target.value)}
            onBlur={() => {
              if (nameDraft.trim()) renameProject(nameDraft.trim());
              setEditingName(false);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                if (nameDraft.trim()) renameProject(nameDraft.trim());
                setEditingName(false);
              }
              if (e.key === 'Escape') setEditingName(false);
            }}
            className="w-40 rounded border border-blue-500 px-2 py-1 text-xs font-semibold text-slate-900 focus:outline-none sm:text-sm"
          />
        ) : (
          <button
            type="button"
            onClick={() => {
              setNameDraft(project.name);
              setEditingName(true);
            }}
            title="Click to rename floor plan"
            className="max-w-[140px] truncate text-xs font-bold text-slate-900 hover:text-blue-600 sm:text-sm"
          >
            {project.name}
          </button>
        )}

        <button
          type="button"
          onClick={onOpenPlotWizard}
          title="Plot Size & Wall Thickness Settings"
          className="hidden items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-100 xl:flex"
        >
          <Settings2 className="h-3.5 w-3.5 text-blue-600" />
          <span>Plot</span>
        </button>

        {/* Floor Switcher + Add Floor */}
        <div className="hidden items-center gap-0.5 rounded-lg border border-slate-200 bg-slate-50 px-1.5 py-0.5 lg:flex">
          <Layers className="h-3.5 w-3.5 text-slate-500" />
          <select
            aria-label="Active Floor Level"
            value={project.activeFloorIndex ?? 0}
            onChange={(e) => switchFloor(Number(e.target.value))}
            className="max-w-[105px] bg-transparent py-0.5 text-xs font-semibold text-slate-800 focus:outline-none"
          >
            {(project.floors && project.floors.length > 0
              ? project.floors
              : [{ id: 'f0', name: 'Ground Floor', levelIndex: 0 }]
            ).map((fl, idx) => (
              <option key={fl.id} value={idx}>
                {fl.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => addFloor(true)}
            title="Add Upper Floor (+ Floor)"
            className="flex items-center gap-0.5 rounded px-1 py-0.5 text-[11px] font-semibold text-blue-600 hover:bg-white"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          {isUpperFloor && (
            <button
              type="button"
              onClick={() => deleteFloor(project.activeFloorIndex ?? 0)}
              title="Delete current upper floor"
              className="rounded p-0.5 text-red-600 hover:bg-white"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          )}
        </div>

        <div className="hidden h-5 w-px bg-slate-200 md:block" />

        {/* Undo / Redo */}
        <div className="hidden items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 md:flex">
          <button
            type="button"
            disabled={past.length === 0}
            onClick={undo}
            title="Undo (Ctrl+Z)"
            className="rounded p-1.5 text-slate-700 hover:bg-white disabled:opacity-35"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={future.length === 0}
            onClick={redo}
            title="Redo (Ctrl+Y)"
            className="rounded p-1.5 text-slate-700 hover:bg-white disabled:opacity-35"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Units Dropdown (ft ▾) */}
        <div className="relative hidden md:block">
          <button
            type="button"
            onClick={() =>
              setOpenMenu((m) => (m === 'units' ? null : 'units'))
            }
            aria-expanded={openMenu === 'units'}
            title="Measurement Unit"
            className="font-mono-tabular flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-100"
          >
            <span>{UNIT_SHORT[project.config.unit]}</span>
            <ChevronDown className="h-3 w-3 text-slate-500" />
          </button>

          {openMenu === 'units' && (
            <div className="absolute left-0 top-full z-40 mt-1.5 w-44 overflow-hidden rounded-xl border border-slate-200 bg-white p-1 shadow-xl">
              {UNIT_OPTIONS.map((opt) => {
                const selected = project.config.unit === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      setUnit(opt.value);
                      setOpenMenu(null);
                    }}
                    className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                      selected
                        ? 'bg-blue-50 font-semibold text-blue-700'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span>{opt.label}</span>
                    {selected && <Check className="h-3.5 w-3.5 text-blue-600" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Display & Overlays Popover (replaces 7 icon toggles + Front ↓) */}
        <div className="relative hidden md:block">
          <button
            type="button"
            onClick={() =>
              setOpenMenu((m) => (m === 'display' ? null : 'display'))
            }
            aria-expanded={openMenu === 'display'}
            title="Canvas Overlays, Snap, Sunlight, Vastu & MEP"
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
              openMenu === 'display'
                ? 'border-blue-500 bg-blue-50 text-blue-700'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Display</span>
            <span className="font-mono-tabular rounded bg-white px-1 text-[10px] text-slate-500 shadow-2xs">
              {activeOverlayCount}
            </span>
            <ChevronDown className="h-3 w-3 text-slate-500" />
          </button>

          {openMenu === 'display' && (
            <div className="absolute left-0 top-full z-40 mt-1.5 w-72 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
              <div className="px-2 pb-1.5 pt-0.5 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                Canvas Guides &amp; Layers
              </div>
              <div className="space-y-0.5">
                {displaySwitches.map((sw) => (
                  <button
                    key={sw.id}
                    type="button"
                    onClick={sw.onToggle}
                    className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left transition hover:bg-slate-50"
                  >
                    <div>
                      <div className="text-xs font-semibold text-slate-800">
                        {sw.label}
                      </div>
                      <div className="text-[10px] text-slate-500">{sw.hint}</div>
                    </div>
                    <span
                      className={`relative inline-flex h-4.5 w-8 shrink-0 items-center rounded-full transition-colors ${
                        sw.active
                          ? sw.accent ?? 'bg-blue-600'
                          : 'bg-slate-200'
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform ${
                          sw.active ? 'translate-x-4' : 'translate-x-0.5'
                        }`}
                      />
                    </span>
                  </button>
                ))}
              </div>

              <div className="mt-2 border-t border-slate-100 pt-2">
                <div className="mb-1.5 flex items-center gap-1 px-2 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                  <Compass className="h-3 w-3 text-red-500" />
                  <span>Compass Orientation</span>
                </div>
                <div className="grid grid-cols-2 gap-1 px-1">
                  {(
                    [
                      ['front-bottom', 'Front Road ↓'],
                      ['north-up', 'North Up ↑'],
                    ] as const
                  ).map(([mode, lbl]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => updateConfig({ orientationMode: mode })}
                      className={`rounded-lg py-1.5 text-[11px] font-semibold transition ${
                        project.config.orientationMode === mode
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Center: Primary 2D / Split / 3D View Switcher */}
      <div className="flex shrink-0 items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5">
        <button
          type="button"
          onClick={() => setViewMode('2d')}
          className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
            viewMode === '2d'
              ? 'bg-white text-slate-900 shadow-2xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          2D Plan
        </button>
        <button
          type="button"
          onClick={() => setViewMode('split')}
          className={`hidden items-center gap-1 rounded-md px-3 py-1 text-xs font-semibold transition sm:flex ${
            viewMode === 'split'
              ? 'bg-slate-900 text-white shadow-2xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Columns2 className="h-3.5 w-3.5" />
          <span>Split</span>
        </button>
        <button
          type="button"
          onClick={() => setViewMode('3d')}
          className={`flex items-center gap-1 rounded-md px-3 py-1 text-xs font-semibold transition ${
            viewMode === '3d'
              ? 'bg-blue-600 text-white shadow-2xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Box className="h-3.5 w-3.5" />
          <span>3D View</span>
        </button>
      </div>

      {/* Right: Saved Status + AI Studio Accent + Unified Export Dropdown */}
      <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
        <button
          type="button"
          onClick={onSaveNow}
          className={`hidden items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold sm:flex ${
            saveStatus === 'error'
              ? 'border-red-300 bg-red-50 text-red-700'
              : saveStatus === 'dirty'
                ? 'border-amber-300 bg-amber-50 text-amber-800'
                : 'border-slate-200 bg-white text-slate-600'
          }`}
        >
          <Check className="h-3.5 w-3.5" />
          <span>
            {saveStatus === 'saving'
              ? 'Saving...'
              : saveStatus === 'dirty'
                ? 'Save'
                : saveStatus === 'error'
                  ? 'Retry'
                  : 'Saved'}
          </span>
        </button>

        {onOpenRoomPhoto && (
          <button
            type="button"
            onClick={onOpenRoomPhoto}
            title="Upload Room Photo for AI Furniture & Vastu Arrangement"
            className="hidden shrink-0 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 sm:flex"
          >
            <Camera className="h-3.5 w-3.5 text-emerald-700" />
            <span>Room Photo</span>
          </button>
        )}

        {onOpenAiStudio && (
          <button
            type="button"
            onClick={onOpenAiStudio}
            title="AI Prompt-to-Floor-Plan & Ergonomics Critic"
            className="flex shrink-0 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700"
          >
            <Wand2 className="h-3.5 w-3.5" />
            <span>AI Studio</span>
          </button>
        )}

        {/* Unified Export & Share Dropdown */}
        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() =>
              setOpenMenu((m) => (m === 'export' ? null : 'export'))
            }
            aria-expanded={openMenu === 'export'}
            className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export</span>
            <ChevronDown className="h-3 w-3 text-slate-300" />
          </button>

          {openMenu === 'export' && (
            <div className="absolute right-0 top-full z-40 mt-1.5 w-60 overflow-hidden rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  onOpenShare();
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-800 transition hover:bg-slate-50"
              >
                <Share2 className="h-4 w-4 text-blue-600" />
                <div>
                  <div className="font-semibold">Share Project Link</div>
                  <div className="text-[10px] text-slate-500">
                    Read-only client viewer URL
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  downloadBoqReport();
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-800 transition hover:bg-slate-50"
              >
                <Calculator className="h-4 w-4 text-emerald-600" />
                <div>
                  <div className="font-semibold">Download BOQ Report</div>
                  <div className="text-[10px] text-slate-500">
                    Quantities &amp; costs CSV
                  </div>
                </div>
              </button>

              <div className="my-1 border-t border-slate-100" />

              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  onOpenExport();
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-800 transition hover:bg-slate-50"
              >
                <FileImage className="h-4 w-4 text-slate-700" />
                <div>
                  <div className="font-semibold">Export 2D Plan (PNG / PDF)</div>
                  <div className="text-[10px] text-slate-500">
                    Blueprints, SVG &amp; JSON backup
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  exportAsObj3D(project);
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-800 transition hover:bg-slate-50"
              >
                <Box className="h-4 w-4 text-indigo-600" />
                <div>
                  <div className="font-semibold">Export 3D Model (.obj)</div>
                  <div className="text-[10px] text-slate-500">
                    Wavefront 3D mesh geometry
                  </div>
                </div>
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenHelp}
          title="Keyboard shortcuts (?)"
          className="hidden rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 sm:block"
        >
          <HelpCircle className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
};
