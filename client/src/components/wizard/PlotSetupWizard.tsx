import React, { useState } from 'react';
import {
  ArrowLeftRight,
  Compass,
  Layers,
  Ruler,
  Shapes,
  Sun,
  X,
} from 'lucide-react';
import type {
  FacingDirection,
  LShapeCorner,
  PlotShapeType,
  ProjectConfig,
  UnitType,
} from '../../types/floorplan.ts';
import {
  UNIT_SHORT,
  fromMm,
  getDefaultConfigForUnit,
  getPlotPresetsForUnit,
  toMm,
} from '../../core/units.ts';
import { LiveScaledPreview } from '../preview/LiveScaledPreview.tsx';
import { UnitNumberInput } from '../common/UnitNumberInput.tsx';

interface PlotSetupWizardProps {
  initialName?: string;
  initialConfig?: ProjectConfig;
  mode?: 'create' | 'edit';
  submitting?: boolean;
  onClose: () => void;
  onConfirm: (payload: {
    name: string;
    config: ProjectConfig;
    regenerateBoundary: boolean;
  }) => Promise<void> | void;
}

const UNITS: Array<{ id: UnitType; label: string }> = [
  { id: 'ft', label: 'Feet (ft)' },
  { id: 'in', label: 'Inches (in)' },
  { id: 'cm', label: 'Centimeters (cm)' },
  { id: 'm', label: 'Meters (m)' },
  { id: 'mm', label: 'Millimeters (mm)' },
];

const FACINGS: Array<{ id: FacingDirection; label: string; sunNote: string }> = [
  { id: 'east', label: 'East', sunNote: 'Morning sunlight at front' },
  { id: 'north', label: 'North', sunNote: 'Soft diffused front light' },
  { id: 'west', label: 'West', sunNote: 'Afternoon & evening sun at front' },
  { id: 'south', label: 'South', sunNote: 'Midday warmth at front' },
];

export const PlotSetupWizard: React.FC<PlotSetupWizardProps> = ({
  initialName = 'New Home Floor Plan',
  initialConfig,
  mode = 'create',
  submitting = false,
  onClose,
  onConfirm,
}) => {
  const [name, setName] = useState(initialName);
  const [config, setConfig] = useState<ProjectConfig>(() =>
    initialConfig ? structuredClone(initialConfig) : getDefaultConfigForUnit('ft')
  );
  const [hasCustomDims, setHasCustomDims] = useState(Boolean(initialConfig));
  const [regenerateBoundary, setRegenerateBoundary] = useState(mode === 'create');
  const [error, setError] = useState<string | null>(null);

  const unitShort = UNIT_SHORT[config.unit];
  const presets = getPlotPresetsForUnit(config.unit);

  const handleSelectUnit = (nextUnit: UnitType) => {
    if (!hasCustomDims && mode === 'create') {
      const defaults = getDefaultConfigForUnit(nextUnit);
      setConfig((prev) => ({
        ...defaults,
        facing: prev.facing,
        orientationMode: prev.orientationMode,
        showSunlight: prev.showSunlight,
        plotShape: prev.plotShape,
      }));
    } else {
      setConfig((prev) => ({ ...prev, unit: nextUnit }));
    }
  };

  const handleShapeChange = (plotShape: PlotShapeType) => {
    setConfig((prev) => ({
      ...prev,
      plotShape,
      lengthMm: plotShape === 'square' ? prev.breadthMm : prev.lengthMm,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (config.breadthMm <= config.boundaryWallWidthMm * 3) {
      setError('Breadth must be larger than 3× the boundary wall width.');
      return;
    }
    if (
      config.plotShape !== 'square' &&
      config.lengthMm <= config.boundaryWallWidthMm * 3
    ) {
      setError('Length must be larger than 3× the boundary wall width.');
      return;
    }
    if (config.boundaryWallWidthMm <= 0 || config.innerWallWidthMm <= 0) {
      setError('Boundary and inner wall widths must be positive.');
      return;
    }

    await onConfirm({
      name: name.trim() || 'Untitled Floor Plan',
      config: {
        ...config,
        lengthMm:
          config.plotShape === 'square' ? config.breadthMm : config.lengthMm,
      },
      regenerateBoundary,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-xs sm:p-6">
      <div className="flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {mode === 'create'
                ? 'Configure Plot & Wall Dimensions'
                : 'Edit Plot, Facing & Wall Widths'}
            </h2>
            <p className="text-xs text-slate-500">
              Boundary walls sit strictly inside your Length × Breadth footprint.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
            aria-label="Close setup wizard"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Two-Column Body */}
        <form
          onSubmit={handleSubmit}
          className="grid flex-1 overflow-y-auto lg:grid-cols-12"
        >
          {/* Left Form */}
          <div className="space-y-6 border-b border-slate-200 p-6 lg:col-span-5 lg:border-b-0 lg:border-r lg:overflow-y-auto">
            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                {error}
              </div>
            )}

            {/* Project Name */}
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Project Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., East-Facing 30×40 Home"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            {/* 1. Unit Selection */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <Ruler className="h-3.5 w-3.5 text-blue-600" />
                  1. Measurement Unit
                </span>
                {config.unit === 'ft' && (
                  <label className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-600">
                    <input
                      type="checkbox"
                      checked={Boolean(config.useFeetInches)}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          useFeetInches: e.target.checked,
                        }))
                      }
                      className="rounded border-slate-300 text-blue-600"
                    />
                    Show ft′ in″
                  </label>
                )}
              </div>
              <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
                {UNITS.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => handleSelectUnit(u.id)}
                    className={`rounded-lg border py-2 text-xs font-semibold transition ${
                      config.unit === u.id
                        ? 'border-blue-600 bg-blue-50 text-blue-700'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {u.id}
                  </button>
                ))}
              </div>
            </div>

            {/* 2. Plot Shape, Length & Breadth */}
            <div>
              <span className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <Shapes className="h-3.5 w-3.5 text-blue-600" />
                2. Plot Footprint &amp; Dimensions
              </span>

              <div className="mb-3 grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'rectangle', label: 'Rectangle' },
                    { id: 'square', label: 'Square' },
                    { id: 'l-shape', label: 'L-Shape' },
                  ] as const
                ).map((shape) => (
                  <button
                    key={shape.id}
                    type="button"
                    onClick={() => handleShapeChange(shape.id)}
                    className={`rounded-lg border py-1.5 text-xs font-semibold transition ${
                      config.plotShape === shape.id
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {shape.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
                <div>
                  <label className="mb-1 block text-xs text-slate-600">
                    Breadth / Width ({unitShort})
                  </label>
                  <UnitNumberInput
                    aria-label="Breadth"
                    valueMm={config.breadthMm}
                    unit={config.unit}
                    minMm={500}
                    onChangeMm={(mm) => {
                      setHasCustomDims(true);
                      setConfig((prev) => ({
                        ...prev,
                        breadthMm: mm,
                        lengthMm:
                          prev.plotShape === 'square' ? mm : prev.lengthMm,
                      }));
                    }}
                    className="font-mono-tabular w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>

                <button
                  type="button"
                  title="Swap Length and Breadth"
                  onClick={() => {
                    setHasCustomDims(true);
                    setConfig((prev) => ({
                      ...prev,
                      breadthMm: prev.lengthMm,
                      lengthMm: prev.breadthMm,
                    }));
                  }}
                  className="mb-0.5 rounded-lg border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-100"
                >
                  <ArrowLeftRight className="h-4 w-4" />
                </button>

                <div>
                  <label className="mb-1 block text-xs text-slate-600">
                    Length / Depth ({unitShort})
                  </label>
                  <UnitNumberInput
                    aria-label="Length"
                    valueMm={
                      config.plotShape === 'square'
                        ? config.breadthMm
                        : config.lengthMm
                    }
                    unit={config.unit}
                    minMm={500}
                    onChangeMm={(mm) => {
                      setHasCustomDims(true);
                      setConfig((prev) => ({
                        ...prev,
                        lengthMm: mm,
                        breadthMm:
                          prev.plotShape === 'square' ? mm : prev.breadthMm,
                      }));
                    }}
                    className="font-mono-tabular w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              {/* Quick Plot Presets */}
              {config.plotShape !== 'square' && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {presets.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => {
                        setHasCustomDims(true);
                        setConfig((prev) => ({
                          ...prev,
                          breadthMm: toMm(p.breadth, prev.unit),
                          lengthMm: toMm(p.length, prev.unit),
                        }));
                      }}
                      className="font-mono-tabular rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              )}

              {/* L-Shape Cutout Options */}
              {config.plotShape === 'l-shape' && (
                <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <span className="mb-2 block text-xs font-semibold text-slate-700">
                    L-Shape Cutout Region
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-[11px] text-slate-600">
                        Cutout Width ({unitShort})
                      </label>
                      <UnitNumberInput
                        valueMm={config.lShapeCutout.widthMm}
                        unit={config.unit}
                        minMm={300}
                        maxMm={Math.max(500, config.breadthMm - 600)}
                        onChangeMm={(mm) =>
                          setConfig((prev) => ({
                            ...prev,
                            lShapeCutout: { ...prev.lShapeCutout, widthMm: mm },
                          }))
                        }
                        className="font-mono-tabular w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-slate-600">
                        Cutout Depth ({unitShort})
                      </label>
                      <UnitNumberInput
                        valueMm={config.lShapeCutout.depthMm}
                        unit={config.unit}
                        minMm={300}
                        maxMm={Math.max(500, config.lengthMm - 600)}
                        onChangeMm={(mm) =>
                          setConfig((prev) => ({
                            ...prev,
                            lShapeCutout: { ...prev.lShapeCutout, depthMm: mm },
                          }))
                        }
                        className="font-mono-tabular w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                      />
                    </div>
                  </div>
                  <div className="mt-2 grid grid-cols-4 gap-1">
                    {(
                      [
                        { id: 'tl', label: 'Top-Left' },
                        { id: 'tr', label: 'Top-Right' },
                        { id: 'bl', label: 'Bot-Left' },
                        { id: 'br', label: 'Bot-Right' },
                      ] as Array<{ id: LShapeCorner; label: string }>
                    ).map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() =>
                          setConfig((prev) => ({
                            ...prev,
                            lShapeCutout: { ...prev.lShapeCutout, corner: c.id },
                          }))
                        }
                        className={`rounded border py-1 text-[11px] font-medium ${
                          config.lShapeCutout.corner === c.id
                            ? 'border-blue-600 bg-blue-50 text-blue-700'
                            : 'border-slate-200 bg-white text-slate-600'
                        }`}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* 3. Home Facing & Sunlight Orientation */}
            <div>
              <span className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <Compass className="h-3.5 w-3.5 text-blue-600" />
                3. Home Facing &amp; Sunlight View
              </span>
              <div className="grid grid-cols-4 gap-1.5">
                {FACINGS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() =>
                      setConfig((prev) => ({ ...prev, facing: f.id }))
                    }
                    className={`rounded-lg border py-2 text-xs font-semibold transition ${
                      config.facing === f.id
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500">
                {FACINGS.find((f) => f.id === config.facing)?.sunNote}
              </p>

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                <button
                  type="button"
                  onClick={() =>
                    setConfig((prev) => ({
                      ...prev,
                      orientationMode:
                        prev.orientationMode === 'front-bottom'
                          ? 'north-up'
                          : 'front-bottom',
                    }))
                  }
                  className="font-medium text-slate-700 hover:text-blue-600"
                >
                  View:{' '}
                  <span className="font-semibold text-slate-900">
                    {config.orientationMode === 'front-bottom'
                      ? 'Front at Bottom (Default)'
                      : 'North Fixed at Top'}
                  </span>
                </button>
                <label className="flex cursor-pointer items-center gap-1.5 text-slate-700">
                  <input
                    type="checkbox"
                    checked={config.showSunlight}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        showSunlight: e.target.checked,
                      }))
                    }
                    className="rounded border-slate-300 text-amber-600"
                  />
                  <Sun className="h-3.5 w-3.5 text-amber-600" />
                  <span>Sunlight</span>
                </label>
              </div>
            </div>

            {/* 4. Boundary Wall Width, Inner Wall Width, Wall & Door Heights */}
            <div>
              <span className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <Layers className="h-3.5 w-3.5 text-blue-600" />
                4. Wall Widths &amp; Heights
              </span>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-slate-600">
                    Boundary Wall ({unitShort})
                  </label>
                  <UnitNumberInput
                    aria-label="Boundary Wall Width"
                    valueMm={config.boundaryWallWidthMm}
                    unit={config.unit}
                    minMm={25}
                    maxMm={1500}
                    onChangeMm={(mm) =>
                      setConfig((prev) => ({ ...prev, boundaryWallWidthMm: mm }))
                    }
                    className="font-mono-tabular w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                  <span className="mt-1 block text-[11px] text-slate-400">
                    Extends inward ({Math.round(fromMm(config.boundaryWallWidthMm, 'mm'))} mm)
                  </span>
                </div>

                <div>
                  <label className="mb-1 block text-xs text-slate-600">
                    Inner Wall Width ({unitShort})
                  </label>
                  <UnitNumberInput
                    aria-label="Inner Wall Width"
                    valueMm={config.innerWallWidthMm}
                    unit={config.unit}
                    minMm={20}
                    maxMm={1000}
                    onChangeMm={(mm) =>
                      setConfig((prev) => ({ ...prev, innerWallWidthMm: mm }))
                    }
                    className="font-mono-tabular w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                  <span className="mt-1 block text-[11px] text-slate-400">
                    Interior walls ({Math.round(fromMm(config.innerWallWidthMm, 'mm'))} mm)
                  </span>
                </div>

                <div>
                  <label className="mb-1 block text-xs text-slate-600">
                    Wall Height ({unitShort})
                  </label>
                  <UnitNumberInput
                    aria-label="Default Wall Height"
                    valueMm={config.defaultWallHeightMm}
                    unit={config.unit}
                    minMm={1200}
                    maxMm={8000}
                    onChangeMm={(mm) =>
                      setConfig((prev) => ({ ...prev, defaultWallHeightMm: mm }))
                    }
                    className="font-mono-tabular w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                  <span className="mt-1 block text-[11px] text-slate-400">
                    Ceiling height ({Math.round(fromMm(config.defaultWallHeightMm, 'mm'))} mm)
                  </span>
                </div>

                <div>
                  <label className="mb-1 block text-xs text-slate-600">
                    Door Height ({unitShort})
                  </label>
                  <UnitNumberInput
                    aria-label="Default Door Height"
                    valueMm={config.defaultDoorHeightMm ?? toMm(7, 'ft')}
                    unit={config.unit}
                    minMm={1500}
                    maxMm={4500}
                    onChangeMm={(mm) =>
                      setConfig((prev) => ({ ...prev, defaultDoorHeightMm: mm }))
                    }
                    className="font-mono-tabular w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                  <span className="mt-1 block text-[11px] text-slate-400">
                    Default doors ({Math.round(fromMm(config.defaultDoorHeightMm ?? toMm(7, 'ft'), 'mm'))} mm)
                  </span>
                </div>
              </div>

              {mode === 'edit' && (
                <label className="mt-3 flex cursor-pointer items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  <input
                    type="checkbox"
                    checked={regenerateBoundary}
                    onChange={(e) => setRegenerateBoundary(e.target.checked)}
                    className="rounded border-amber-400"
                  />
                  <span>
                    Rebuild outer boundary walls to match new Length, Breadth &amp; Shape
                  </span>
                </label>
              )}
            </div>
          </div>

          {/* Right Live Scaled Preview */}
          <div className="flex flex-col justify-between bg-slate-50 p-6 lg:col-span-7">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Live Scaled Footprint
                </h3>
                <p className="text-xs text-slate-500">
                  Proportionally scaled with inward boundary walls &amp; compass sunlight
                </p>
              </div>
              <span className="font-mono-tabular rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 capitalize">
                {config.facing} Facing · {config.plotShape}
              </span>
            </div>

            <LiveScaledPreview
              config={config}
              className="min-h-[380px] flex-1 bg-white"
            />

            <div className="mt-5 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60"
              >
                {submitting
                  ? 'Preparing studio...'
                  : mode === 'create'
                    ? 'Start drawing in Studio'
                    : 'Apply plot changes'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
