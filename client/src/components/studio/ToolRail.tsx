import React, { useRef, useState } from 'react';
import {
  Armchair,
  Camera,
  Columns3,
  DoorOpen,
  Eye,
  EyeOff,
  Hand,
  Image as ImageIcon,
  IndianRupee,
  Lock,
  MousePointer2,
  PencilLine,
  Play,
  RotateCw,
  Ruler,
  Shapes,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Unlock,
  Upload,
  Wind,
  Zap,
} from 'lucide-react';
import { aiApi } from '../../api/client.ts';
import {
  normalizeVisionTracedWalls,
  traceWallsFromBlueprint,
} from '../../core/blueprintTrace.ts';
import {
  FURNITURE_CATALOG,
  OPENING_CATALOG,
} from '../../core/furnitureCatalog.ts';
import {
  isKitchenCabinetItem,
  isOpenKitchenSlabItem,
} from '../../core/kitchenCabinets.ts';
import { UNIT_SHORT, formatLength } from '../../core/units.ts';
import {
  useStudioStore,
  type ShapePresetKind,
  type StudioTool,
} from '../../store/studioStore.ts';
import type {
  FurnitureCategory,
  MepItemType,
  MepRunType,
} from '../../types/floorplan.ts';
import { UnitNumberInput } from '../common/UnitNumberInput.tsx';
import type { ShapeStampDims } from './Canvas2DViewport.tsx';

export type SmartPanelId = 'budget' | 'nbc' | 'climate' | 'tour' | 'render';

interface ToolRailProps {
  shapeDims: ShapeStampDims;
  onChangeShapeDims: (dims: ShapeStampDims) => void;
  mepSubMode?: 'fixture' | 'run';
  onChangeMepSubMode?: (mode: 'fixture' | 'run') => void;
  activeSmartPanel?: SmartPanelId | null;
  onToggleSmartPanel?: (panel: SmartPanelId) => void;
  smartOnly?: boolean;
  viewMode?: '2d' | 'split' | '3d';
}

const TOOLS_3D_CAPABLE = new Set<StudioTool>([
  'select',
  'opening',
  'furniture',
  'pillar',
  'mep',
  'pan',
]);

const TOOLS: Array<{
  id: StudioTool;
  label: string;
  shortcut: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'select', label: 'Select', shortcut: 'V', icon: MousePointer2 },
  { id: 'wall', label: 'Draw Wall', shortcut: 'W', icon: PencilLine },
  { id: 'shape', label: 'Shapes', shortcut: 'S', icon: Shapes },
  { id: 'opening', label: 'Doors/Win', shortcut: 'O', icon: DoorOpen },
  { id: 'furniture', label: 'Furniture', shortcut: 'F', icon: Armchair },
  { id: 'pillar', label: 'Pillars', shortcut: 'P', icon: Columns3 },
  { id: 'mep', label: 'MEP', shortcut: 'E', icon: Zap },
  { id: 'blueprint', label: 'Blueprint', shortcut: 'B', icon: ImageIcon },
  { id: 'measure', label: 'Measure', shortcut: 'M', icon: Ruler },
  { id: 'pan', label: 'Pan', shortcut: 'H', icon: Hand },
];

const CATEGORIES: Array<{ id: FurnitureCategory; label: string }> = [
  { id: 'living', label: 'Living' },
  { id: 'bedroom', label: 'Bedroom' },
  { id: 'dining-kitchen', label: 'Dining & Kitchen' },
  { id: 'bathroom', label: 'Bathroom' },
  { id: 'puja', label: 'Puja Temple' },
  { id: 'people', label: 'People' },
  { id: 'circulation', label: 'Stairs' },
];

const SMART_RAIL_ITEMS: Array<{
  id: SmartPanelId;
  label: string;
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  activeClass: string;
}> = [
  {
    id: 'budget',
    label: 'Budget',
    title: 'Live Budget-to-Design Optimizer',
    icon: IndianRupee,
    activeClass: 'bg-emerald-700 text-white shadow-xs',
  },
  {
    id: 'nbc',
    label: 'NBC',
    title: 'NBC India 2016 Compliance Auditor',
    icon: ShieldCheck,
    activeClass: 'bg-rose-700 text-white shadow-xs',
  },
  {
    id: 'climate',
    label: 'Climate',
    title: 'Cross-Ventilation & Summer Heat Audit',
    icon: Wind,
    activeClass: 'bg-sky-700 text-white shadow-xs',
  },
  {
    id: 'tour',
    label: 'Tour',
    title: 'Auto-Narrated Client Tour',
    icon: Play,
    activeClass: 'bg-violet-700 text-white shadow-xs',
  },
  {
    id: 'render',
    label: 'Render',
    title: 'AI Photorealistic Render (Before/After)',
    icon: Camera,
    activeClass: 'bg-amber-600 text-white shadow-xs',
  },
];

export const ToolRail: React.FC<ToolRailProps> = ({
  shapeDims,
  onChangeShapeDims,
  mepSubMode = 'fixture',
  onChangeMepSubMode,
  activeSmartPanel = null,
  onToggleSmartPanel,
  smartOnly = false,
  viewMode = 'split',
}) => {
  const {
    project,
    activeTool,
    setTool,
    setViewMode,
    drawWallRole,
    setDrawWallRole,
    wallChainMode,
    setWallChainMode,
    orthoEnabled,
    toggleOrtho,
    customDrawThicknessMm,
    setCustomDrawThicknessMm,
    activeShapeKind,
    setActiveShapeKind,
    shapeRotationCorner,
    cycleShapeCorner,
    activeOpeningType,
    setActiveOpeningType,
    activeCatalogFurnitureId,
    setActiveCatalogFurnitureId,
    activePillarShape,
    setActivePillarShape,
    activePillarSizeMm,
    setActivePillarSizeMm,
    activeMepType,
    setActiveMepType,
    activeMepRunType,
    setActiveMepRunType,
    autoWireOnMepEdit,
    setAutoWireOnMepEdit,
    lastMepRouteReport,
    autoRouteElectricalLayout,
    autoRoutePlumbingLayout,
    clearAutoMepRoutes,
    addTracedWalls,
    calibratingBlueprint,
    setCalibratingBlueprint,
    addFurniture,
    updateConfig,
    setUnderlay,
    updateUnderlay,
  } = useStudioStore();

  const [furnCat, setFurnCat] = useState<FurnitureCategory>('living');
  const [traceThreshold, setTraceThreshold] = useState(140);
  const [traceBusy, setTraceBusy] = useState(false);
  const [traceMessage, setTraceMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!project) return null;
  const unit = project.config.unit;
  const unitShort = UNIT_SHORT[unit];

  const is3DOnly = viewMode === '3d';
  const showDrawer =
    (!is3DOnly &&
      (activeTool === 'wall' ||
        activeTool === 'shape' ||
        activeTool === 'opening' ||
        activeTool === 'furniture' ||
        activeTool === 'pillar' ||
        activeTool === 'mep' ||
        activeTool === 'blueprint')) ||
    (is3DOnly &&
      (activeTool === 'opening' ||
        activeTool === 'furniture' ||
        activeTool === 'pillar' ||
        activeTool === 'mep'));

  const handleUploadBlueprint = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '');
      const img = new Image();
      img.onload = () => {
        const aspect = img.height > 0 ? img.height / img.width : 1;
        const wMm = project.config.breadthMm;
        const hMm = wMm * aspect;
        setUnderlay({
          imageDataUrl: dataUrl,
          xMm: 0,
          yMm: (project.config.lengthMm - hMm) / 2,
          widthMm: wMm,
          heightMm: hMm,
          opacity: 0.45,
          locked: false,
          visible: true,
        });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <div className="relative flex shrink-0 border-r border-slate-200 bg-white">
      {/* Primary Vertical Rail */}
      <aside className="flex w-[56px] sm:w-[66px] flex-col items-center gap-0.5 overflow-y-auto border-r border-slate-200 bg-slate-50 py-2">
        {!smartOnly &&
          TOOLS.map((t) => {
            const Icon = t.icon;
            const active = activeTool === t.id;
            const supportedIn3D = TOOLS_3D_CAPABLE.has(t.id);
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  if (is3DOnly && !supportedIn3D) {
                    setViewMode('split');
                  }
                  setTool(t.id);
                }}
                title={
                  is3DOnly && !supportedIn3D
                    ? `${t.label} (${t.shortcut}) — Opens Split 2D+3D view`
                    : `${t.label} (${t.shortcut})`
                }
                className={`relative flex w-12 sm:w-[58px] flex-col items-center gap-0.5 rounded-lg py-1 text-[8.5px] sm:text-[9.5px] leading-tight font-semibold transition ${
                  active
                    ? 'bg-blue-600 text-white shadow-xs'
                    : is3DOnly && !supportedIn3D
                      ? 'text-slate-400 hover:bg-white hover:text-slate-700'
                      : 'text-slate-600 hover:bg-white hover:text-slate-900'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="whitespace-nowrap">{t.label}</span>
                {is3DOnly && !supportedIn3D && (
                  <span className="absolute right-1 top-0.5 text-[7px] font-bold text-slate-400">
                    2D
                  </span>
                )}
              </button>
            );
          })}

        {onToggleSmartPanel && (
          <div
            className={
              smartOnly
                ? 'flex w-full flex-col items-center gap-1'
                : 'mt-1.5 flex w-full flex-col items-center gap-0.5 border-t border-slate-200 pt-1.5'
            }
          >
            {SMART_RAIL_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeSmartPanel === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onToggleSmartPanel(item.id)}
                  title={item.title}
                  className={`flex w-12 sm:w-[58px] flex-col items-center gap-0.5 rounded-lg py-1 text-[8.5px] sm:text-[9.5px] leading-tight font-semibold transition cursor-pointer ${
                    active
                      ? item.activeClass
                      : 'text-slate-600 hover:bg-white hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="whitespace-nowrap">{item.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </aside>

      {/* Contextual Secondary Tool Drawer — overlay on mobile (< md), docked on desktop */}
      {!smartOnly && showDrawer && (
        <aside className="absolute left-[56px] inset-y-0 z-30 w-60 overflow-y-auto border-r border-slate-200 bg-white p-3.5 text-xs shadow-2xl md:static md:shadow-none">
          <div className="mb-2 flex items-center justify-between border-b border-slate-100 pb-1.5 md:hidden">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Tool Options
            </span>
            <button
              type="button"
              onClick={() => setTool('select')}
              className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700 hover:bg-slate-200"
            >
              Done
            </button>
          </div>
          {activeTool === 'wall' && (
            <div className="space-y-4">
              <div>
                <h3 className="text-xs font-bold text-slate-900">
                  Free-Draw Walls &amp; Dividers
                </h3>
                <p className="mt-1 text-[11px] text-slate-500">
                  Click anywhere to start drawing. Type exact length + Enter for
                  precision walls.
                </p>
              </div>

              <div>
                <span className="mb-1.5 block font-semibold text-slate-700">
                  Wall Mode
                </span>
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setDrawWallRole('interior');
                      setCustomDrawThicknessMm(null);
                    }}
                    className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-2 text-left transition ${
                      drawWallRole === 'interior' && !customDrawThicknessMm
                        ? 'border-blue-600 bg-blue-50 text-blue-800'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <span className="font-semibold">Inner Wall</span>
                    <span className="font-mono-tabular">
                      {formatLength(project.config.innerWallWidthMm, unit)}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setDrawWallRole('boundary');
                      setCustomDrawThicknessMm(null);
                    }}
                    className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-2 text-left transition ${
                      drawWallRole === 'boundary' && !customDrawThicknessMm
                        ? 'border-blue-600 bg-blue-50 text-blue-800'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <span className="font-semibold">Boundary Wall</span>
                    <span className="font-mono-tabular">
                      {formatLength(project.config.boundaryWallWidthMm, unit)}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setDrawWallRole('divider');
                      setCustomDrawThicknessMm(null);
                    }}
                    className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-2 text-left transition ${
                      drawWallRole === 'divider'
                        ? 'border-teal-600 bg-teal-50 text-teal-800'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <span className="font-semibold">Virtual Divider</span>
                    <span className="text-[10px] font-medium text-teal-700">
                      Open zone split
                    </span>
                  </button>
                </div>
              </div>

              {drawWallRole !== 'divider' && (
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    Custom Wall Width ({unitShort})
                  </label>
                  <div className="flex items-center gap-1.5">
                    <UnitNumberInput
                      valueMm={
                        customDrawThicknessMm ??
                        (drawWallRole === 'boundary'
                          ? project.config.boundaryWallWidthMm
                          : project.config.innerWallWidthMm)
                      }
                      unit={unit}
                      minMm={20}
                      maxMm={1500}
                      onChangeMm={(mm) => setCustomDrawThicknessMm(mm)}
                      className="font-mono-tabular w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                    />
                    {customDrawThicknessMm !== null && (
                      <button
                        type="button"
                        onClick={() => setCustomDrawThicknessMm(null)}
                        className="rounded border border-slate-200 px-2 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Wall Height ({unitShort})
                </label>
                <UnitNumberInput
                  valueMm={project.config.defaultWallHeightMm}
                  unit={unit}
                  minMm={1200}
                  maxMm={8000}
                  onChangeMm={(mm) =>
                    updateConfig({ defaultWallHeightMm: mm })
                  }
                  className="font-mono-tabular w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-900"
                />
              </div>

              <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2">
                <div>
                  <span className="block font-medium text-slate-700">
                    Smart 90° Snap
                  </span>
                  <span className="text-[10px] text-slate-400">
                    Auto-straight near 90° · tilt cursor for angled
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={orthoEnabled}
                  onChange={toggleOrtho}
                  className="rounded border-slate-300 text-blue-600"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2">
                <span className="font-medium text-slate-700">
                  Continuous Wall Chain
                </span>
                <input
                  type="checkbox"
                  checked={wallChainMode}
                  onChange={(e) => setWallChainMode(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600"
                />
              </label>
            </div>
          )}

          {activeTool === 'shape' && (
            <div className="space-y-4">
              <div>
                <h3 className="text-xs font-bold text-slate-900">
                  Parametric Shapes
                </h3>
                <p className="mt-1 text-[11px] text-slate-500">
                  Place ready-made rooms that auto-merge cleanly against walls.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'rectangle', label: 'Rectangle' },
                    { id: 'square', label: 'Square' },
                    { id: 'l-shape', label: 'L-Shape' },
                    { id: 'u-shape', label: 'U-Shape' },
                  ] as Array<{ id: ShapePresetKind; label: string }>
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setActiveShapeKind(s.id)}
                    className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-2 font-semibold transition ${
                      activeShapeKind === s.id
                        ? 'border-blue-600 bg-blue-50 text-blue-700'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Square className="h-3.5 w-3.5" />
                    <span>{s.label}</span>
                  </button>
                ))}
              </div>

              <div className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                <span className="block font-semibold text-slate-700">
                  Stamp Preset Size ({unitShort})
                </span>
                <div>
                  <label className="mb-0.5 block text-[11px] text-slate-500">
                    {activeShapeKind === 'square' ? 'Side Length' : 'Width'}
                  </label>
                  <UnitNumberInput
                    valueMm={shapeDims.widthMm}
                    unit={unit}
                    minMm={400}
                    onChangeMm={(mm) =>
                      onChangeShapeDims({
                        ...shapeDims,
                        widthMm: mm,
                        depthMm:
                          activeShapeKind === 'square' ? mm : shapeDims.depthMm,
                      })
                    }
                    className="font-mono-tabular w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                  />
                </div>

                {activeShapeKind !== 'square' && (
                  <div>
                    <label className="mb-0.5 block text-[11px] text-slate-500">
                      Depth
                    </label>
                    <UnitNumberInput
                      valueMm={shapeDims.depthMm}
                      unit={unit}
                      minMm={400}
                      onChangeMm={(mm) =>
                        onChangeShapeDims({ ...shapeDims, depthMm: mm })
                      }
                      className="font-mono-tabular w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                    />
                  </div>
                )}

                {activeShapeKind === 'l-shape' && (
                  <>
                    <div className="grid grid-cols-2 gap-1.5">
                      <div>
                        <label className="mb-0.5 block text-[11px] text-slate-500">
                          Cut W
                        </label>
                        <UnitNumberInput
                          valueMm={shapeDims.cutoutWidthMm}
                          unit={unit}
                          minMm={250}
                          maxMm={Math.max(400, shapeDims.widthMm - 400)}
                          onChangeMm={(mm) =>
                            onChangeShapeDims({
                              ...shapeDims,
                              cutoutWidthMm: mm,
                            })
                          }
                          className="font-mono-tabular w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[11px] text-slate-500">
                          Cut D
                        </label>
                        <UnitNumberInput
                          valueMm={shapeDims.cutoutDepthMm}
                          unit={unit}
                          minMm={250}
                          maxMm={Math.max(400, shapeDims.depthMm - 400)}
                          onChangeMm={(mm) =>
                            onChangeShapeDims({
                              ...shapeDims,
                              cutoutDepthMm: mm,
                            })
                          }
                          className="font-mono-tabular w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={cycleShapeCorner}
                      className="flex w-full items-center justify-center gap-1.5 rounded border border-slate-300 bg-white py-1.5 font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                      <span>Rotate Cutout ({shapeRotationCorner.toUpperCase()})</span>
                    </button>
                  </>
                )}
              </div>

              <div>
                <span className="mb-1 block font-semibold text-slate-700">
                  Wall Type
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setDrawWallRole('interior')}
                    className={`rounded border py-1.5 font-semibold ${
                      drawWallRole === 'interior'
                        ? 'border-blue-600 bg-blue-50 text-blue-700'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    Inner
                  </button>
                  <button
                    type="button"
                    onClick={() => setDrawWallRole('boundary')}
                    className={`rounded border py-1.5 font-semibold ${
                      drawWallRole === 'boundary'
                        ? 'border-blue-600 bg-blue-50 text-blue-700'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    Boundary
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTool === 'opening' && (
            <div className="space-y-3">
              <div>
                <h3 className="text-xs font-bold text-slate-900">
                  Doors &amp; Windows
                </h3>
                <p className="mt-1 text-[11px] text-slate-500">
                  Select a type, then click directly on any wall to insert.
                </p>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                <label className="mb-1 block font-semibold text-slate-700">
                  Default Door Height ({unitShort})
                </label>
                <UnitNumberInput
                  valueMm={project.config.defaultDoorHeightMm ?? 2133.6}
                  unit={unit}
                  minMm={1500}
                  maxMm={4500}
                  onChangeMm={(mm) =>
                    updateConfig({ defaultDoorHeightMm: mm })
                  }
                  className="font-mono-tabular w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900"
                />
              </div>

              <div className="space-y-1.5">
                {OPENING_CATALOG.map((item) => (
                  <button
                    key={item.type}
                    type="button"
                    onClick={() => setActiveOpeningType(item.type)}
                    className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-2 text-left transition ${
                      activeOpeningType === item.type
                        ? 'border-blue-600 bg-blue-50 text-blue-800'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div>
                      <div className="font-semibold">{item.label}</div>
                      <div className="text-[10px] capitalize text-slate-500">
                        {item.kind}
                      </div>
                    </div>
                    <span className="font-mono-tabular text-[11px] font-medium">
                      {formatLength(item.widthMm, unit)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeTool === 'furniture' && (
            <div className="space-y-3">
              <div>
                <h3 className="text-xs font-bold text-slate-900">
                  Scaled Furniture
                </h3>
                <p className="mt-1 text-[11px] text-slate-500">
                  Click item, then click canvas to drop (press R to rotate).
                </p>
              </div>

              <div className="flex flex-wrap gap-1">
                {CATEGORIES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setFurnCat(c.id)}
                    className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                      furnCat === c.id
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>

              <div className="space-y-1.5">
                {furnCat === 'people' && (
                  <p className="rounded-lg border border-sky-200 bg-sky-50/80 px-2.5 py-2 text-[10.5px] leading-snug text-sky-900">
                    Insert human-scale figures to test walking clearances,
                    corridors, and seating room in 2D &amp; 3D (press R to rotate).
                  </p>
                )}
                {FURNITURE_CATALOG.filter((f) => f.category === furnCat).map(
                  (item) => (
                    <div
                      key={item.catalogId}
                      className={`rounded-lg border p-2 transition ${
                        activeCatalogFurnitureId === item.catalogId
                          ? 'border-blue-600 bg-blue-50'
                          : 'border-slate-200 bg-white'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setActiveCatalogFurnitureId(item.catalogId)}
                        className="w-full text-left"
                      >
                        <div className="font-semibold text-slate-900">
                          {item.name}
                        </div>
                        <div className="font-mono-tabular mt-0.5 text-[10px] text-slate-500">
                          {item.category === 'puja' || item.category === 'people'
                            ? `B ${formatLength(item.widthMm, unit)} × L ${formatLength(item.depthMm, unit)} × H ${formatLength(item.heightMm, unit)}`
                            : `${formatLength(item.widthMm, unit)} × ${formatLength(item.depthMm, unit)}`}
                        </div>
                        {isKitchenCabinetItem(item) && (
                          <div className="mt-0.5 text-[9.5px] font-semibold text-emerald-700">
                            {isOpenKitchenSlabItem(item)
                              ? 'Adjustable · Reversible · Bar Stools'
                              : 'Adjustable · Reversible (L↔R / T↔B)'}
                          </div>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveCatalogFurnitureId(item.catalogId);
                          addFurniture({
                            catalogId: item.catalogId,
                            name: item.name,
                            category: item.category,
                            x: project.config.breadthMm / 2,
                            y: project.config.lengthMm / 2,
                            widthMm: item.widthMm,
                            depthMm: item.depthMm,
                            heightMm: item.catalogId.startsWith('stairs')
                              ? project.config.defaultWallHeightMm
                              : item.heightMm,
                            rotationDeg: 0,
                          });
                        }}
                        className="mt-1.5 w-full rounded border border-slate-200 bg-white py-1 text-[10px] font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        + Place at center
                      </button>
                    </div>
                  )
                )}
              </div>
            </div>
          )}

          {activeTool === 'pillar' && (
            <div className="space-y-4">
              <div>
                <h3 className="text-xs font-bold text-slate-900">
                  Structural Pillars
                </h3>
                <p className="mt-1 text-[11px] text-slate-500">
                  Click anywhere on wall corners or grid to place RCC columns.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {(['square', 'round'] as const).map((shape) => (
                  <button
                    key={shape}
                    type="button"
                    onClick={() => setActivePillarShape(shape)}
                    className={`rounded-lg border py-2 font-semibold capitalize ${
                      activePillarShape === shape
                        ? 'border-blue-600 bg-blue-50 text-blue-700'
                        : 'border-slate-200 text-slate-700'
                    }`}
                  >
                    {shape}
                  </button>
                ))}
              </div>

              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Column Size ({unitShort})
                </label>
                <UnitNumberInput
                  valueMm={activePillarSizeMm}
                  unit={unit}
                  minMm={150}
                  maxMm={1500}
                  onChangeMm={(mm) => setActivePillarSizeMm(mm)}
                  className="font-mono-tabular w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-900"
                />
              </div>
            </div>
          )}

          {activeTool === 'mep' && (
            <div className="space-y-4">
              <div>
                <h3 className="text-xs font-bold text-slate-900">
                  Smart Electrical &amp; Plumbing
                </h3>
                <p className="mt-1 text-[11px] text-slate-500">
                  Place switchboards &amp; wet fixtures; auto-route conduits and
                  exterior drainage lines in one click.
                </p>
              </div>

              {/* Smart Auto-MEP Panel */}
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold tracking-wider text-slate-600 uppercase">
                    Auto-Routing
                  </span>
                  <label className="flex cursor-pointer items-center gap-1 text-[10px] font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={autoWireOnMepEdit}
                      onChange={(e) => setAutoWireOnMepEdit(e.target.checked)}
                      className="h-3 w-3 accent-amber-600"
                    />
                    <span>Live Auto-Wire</span>
                  </label>
                </div>

                <button
                  type="button"
                  onClick={() => autoRouteElectricalLayout()}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-amber-600 px-2.5 py-1.5 text-[11px] font-bold text-white shadow-2xs transition hover:bg-amber-700 cursor-pointer"
                >
                  <Zap className="h-3.5 w-3.5" />
                  <span>Auto-Wire Switchboards</span>
                </button>

                <button
                  type="button"
                  onClick={() => autoRoutePlumbingLayout()}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-sky-700 px-2.5 py-1.5 text-[11px] font-bold text-white shadow-2xs transition hover:bg-sky-800 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Auto-Route Exterior Plumbing</span>
                </button>

                {((project.mepRuns ?? []).some((r) => r.autoGenerated) ||
                  (project.mepItems ?? []).some((m) => m.autoGenerated)) && (
                  <button
                    type="button"
                    onClick={() => clearAutoMepRoutes()}
                    className="w-full text-center text-[10px] font-semibold text-slate-500 hover:text-rose-600 cursor-pointer"
                  >
                    Clear auto-generated routes
                  </button>
                )}

                {lastMepRouteReport && (
                  <div className="space-y-1 rounded-lg border border-slate-200 bg-white p-2 text-[10.5px] text-slate-700">
                    <div className="font-semibold text-slate-900">
                      {lastMepRouteReport.message}
                    </div>
                    {lastMepRouteReport.warnings.map((w, idx) => (
                      <div
                        key={idx}
                        className="rounded border border-amber-200 bg-amber-50 px-1.5 py-1 text-[10px] text-amber-900"
                      >
                        {w}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => onChangeMepSubMode?.('fixture')}
                  className={`rounded-md py-1.5 font-semibold transition ${
                    mepSubMode === 'fixture'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600'
                  }`}
                >
                  Place Points
                </button>
                <button
                  type="button"
                  onClick={() => onChangeMepSubMode?.('run')}
                  className={`rounded-md py-1.5 font-semibold transition ${
                    mepSubMode === 'run'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600'
                  }`}
                >
                  Pipe / Conduit
                </button>
              </div>

              {mepSubMode === 'fixture' ? (
                <div className="space-y-3">
                  <div>
                    <span className="mb-1.5 block text-[10px] font-bold tracking-wider text-amber-700 uppercase">
                      Electrical
                    </span>
                    <div className="space-y-1">
                      {(
                        [
                          ['switchboard', 'SB', 'Switchboard'],
                          ['ceiling-light', '☀', 'Ceiling Light'],
                          ['ac-unit', 'AC', 'Split AC Unit'],
                          ['power-socket', '⚡', '16A Power Socket'],
                          ['distribution-board', 'DB', 'Main DB / MCB Box'],
                        ] as Array<[MepItemType, string, string]>
                      ).map(([type, tag, label]) => (
                        <button
                          key={type}
                          type="button"
                          onClick={() => setActiveMepType(type)}
                          className={`flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition ${
                            activeMepType === type
                              ? 'border-amber-500 bg-amber-50 text-amber-900'
                              : 'border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <span className="font-mono-tabular flex h-6 w-6 items-center justify-center rounded border border-amber-300 bg-white text-[10px] font-bold text-amber-700">
                            {tag}
                          </span>
                          <span className="font-semibold">{label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <span className="mb-1.5 block text-[10px] font-bold tracking-wider text-sky-700 uppercase">
                      Plumbing &amp; HVAC
                    </span>
                    <div className="space-y-1">
                      {(
                        [
                          ['water-point', '💧', 'Water Supply Point'],
                          ['drain-shaft', '◎', 'Drain / Plumbing Shaft'],
                          ['geyser', 'G', 'Water Heater / Geyser'],
                        ] as Array<[MepItemType, string, string]>
                      ).map(([type, tag, label]) => (
                        <button
                          key={type}
                          type="button"
                          onClick={() => setActiveMepType(type)}
                          className={`flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition ${
                            activeMepType === type
                              ? 'border-sky-500 bg-sky-50 text-sky-900'
                              : 'border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <span className="font-mono-tabular flex h-6 w-6 items-center justify-center rounded border border-sky-300 bg-white text-[10px] font-bold text-sky-700">
                            {tag}
                          </span>
                          <span className="font-semibold">{label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  {(
                    [
                      ['electrical-conduit', 'Electrical Conduit', 'border-amber-500 bg-amber-50 text-amber-900'],
                      ['water-supply', 'Water Supply Pipe', 'border-sky-500 bg-sky-50 text-sky-900'],
                      ['drainage', 'Drainage / Waste Line', 'border-teal-500 bg-teal-50 text-teal-900'],
                    ] as Array<[MepRunType, string, string]>
                  ).map(([rt, label, activeCls]) => (
                    <button
                      key={rt}
                      type="button"
                      onClick={() => setActiveMepRunType(rt)}
                      className={`w-full rounded-lg border px-3 py-2 text-left font-semibold transition ${
                        activeMepRunType === rt
                          ? activeCls
                          : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                  <p className="pt-1 text-[11px] text-slate-500">
                    Click start &amp; next points on plan to route pipes. Right-click
                    or Esc to stop.
                  </p>
                </div>
              )}
            </div>
          )}

          {activeTool === 'blueprint' && (
            <div className="space-y-4">
              <div>
                <h3 className="text-xs font-bold text-slate-900">
                  Blueprint / Sketch Trace
                </h3>
                <p className="mt-1 text-[11px] text-slate-500">
                  Upload a site plan or sketch, calibrate scale with 2 points, and
                  trace walls on top.
                </p>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleUploadBlueprint}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 py-2 font-semibold text-white hover:bg-blue-700"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>
                  {project.underlay ? 'Replace Image' : 'Upload Blueprint'}
                </span>
              </button>

              {project.underlay && (
                <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div>
                    <div className="mb-1 flex justify-between font-semibold text-slate-700">
                      <span>Opacity</span>
                      <span className="font-mono-tabular">
                        {Math.round(project.underlay.opacity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={project.underlay.opacity}
                      onChange={(e) =>
                        updateUnderlay({ opacity: Number(e.target.value) })
                      }
                      className="w-full accent-blue-600"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        updateUnderlay({ visible: !project.underlay!.visible })
                      }
                      className="flex items-center justify-center gap-1 rounded border border-slate-200 bg-white py-1.5 font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      {project.underlay.visible ? (
                        <>
                          <Eye className="h-3.5 w-3.5" />
                          <span>Visible</span>
                        </>
                      ) : (
                        <>
                          <EyeOff className="h-3.5 w-3.5" />
                          <span>Hidden</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        updateUnderlay({ locked: !project.underlay!.locked })
                      }
                      className="flex items-center justify-center gap-1 rounded border border-slate-200 bg-white py-1.5 font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      {project.underlay.locked ? (
                        <>
                          <Lock className="h-3.5 w-3.5 text-amber-600" />
                          <span>Locked</span>
                        </>
                      ) : (
                        <>
                          <Unlock className="h-3.5 w-3.5" />
                          <span>Drag Move</span>
                        </>
                      )}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setCalibratingBlueprint(!calibratingBlueprint)}
                    className={`w-full rounded-lg border py-2 font-semibold transition ${
                      calibratingBlueprint
                        ? 'border-rose-600 bg-rose-600 text-white'
                        : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    {calibratingBlueprint
                      ? 'Click 2 points on image...'
                      : 'Calibrate Scale (2 Points)'}
                  </button>

                  {/* Blueprint-to-3D Wall Auto-Tracer */}
                  <div className="space-y-2 rounded-lg border border-indigo-200 bg-indigo-50/70 p-2.5">
                    <div className="flex items-center justify-between font-bold text-indigo-900">
                      <span className="flex items-center gap-1">
                        <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
                        <span>Auto-Trace to 3D Walls</span>
                      </span>
                      <span className="font-mono-tabular text-[10px]">
                        {traceThreshold}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={60}
                      max={210}
                      step={5}
                      value={traceThreshold}
                      onChange={(e) => setTraceThreshold(Number(e.target.value))}
                      title="Wall darkness detection threshold"
                      className="w-full accent-indigo-600"
                    />
                    <button
                      type="button"
                      disabled={traceBusy}
                      onClick={async () => {
                        if (!project.underlay) return;
                        setTraceBusy(true);
                        setTraceMessage(null);
                        try {
                          const status = await aiApi
                            .status()
                            .catch(() => null);
                          if (
                            status &&
                            (status.geminiConfigured || status.groqConfigured)
                          ) {
                            try {
                              const vis = await aiApi.traceBlueprint({
                                imageDataUrl: project.underlay.imageDataUrl,
                                provider: 'auto',
                              });
                              const visWalls = normalizeVisionTracedWalls(
                                vis.walls,
                                project.underlay
                              );
                              if (visWalls.length > 0) {
                                const count = addTracedWalls(visWalls);
                                setTraceMessage(
                                  `Converted ${count} walls via ${vis.usedProvider} (${vis.model})!`
                                );
                                if (count > 0) setTool('select');
                                return;
                              }
                            } catch {
                              // Fall through cleanly to local pixel tracer
                            }
                          }

                          const traced = await traceWallsFromBlueprint(
                            project.underlay,
                            { luminanceThreshold: traceThreshold }
                          );
                          const count = addTracedWalls(traced);
                          setTraceMessage(
                            count > 0
                              ? `Converted ${count} walls into 2D/3D!`
                              : 'No walls detected — adjust darkness slider & calibrate.'
                          );
                          if (count > 0) setTool('select');
                        } catch {
                          setTraceMessage('Failed to analyze blueprint image.');
                        } finally {
                          setTraceBusy(false);
                        }
                      }}
                      className="w-full rounded-lg bg-indigo-600 py-2 font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60"
                    >
                      {traceBusy ? 'Tracing sketch...' : 'Convert Sketch to 3D Walls'}
                    </button>
                    {traceMessage && (
                      <p className="text-[11px] font-medium text-indigo-800">
                        {traceMessage}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setUnderlay(null)}
                    className="flex w-full items-center justify-center gap-1 rounded-lg border border-red-200 bg-red-50 py-1.5 font-semibold text-red-700 hover:bg-red-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Remove Blueprint</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </aside>
      )}
    </div>
  );
};
