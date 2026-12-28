import React, { useMemo, useState } from 'react';
import {
  Calculator,
  CheckCircle2,
  Compass,
  CopyPlus,
  Download,
  Sun,
  Wind,
  X,
} from 'lucide-react';
import {
  buildBoqCsv,
  computeBoqCostBreakdown,
  computeProjectBoq,
  DEFAULT_BOQ_RATES_INR,
  DEFAULT_BOQ_RATES_USD,
} from '../../core/estimator.ts';
import { analyzeProjectInsights } from '../../core/insights.ts';
import { applyDeterministicVastuFixesOnCopy } from '../../core/vastuAutoFix.ts';
import { areaFromSqMm, formatArea, formatLength } from '../../core/units.ts';
import { useStudioStore } from '../../store/studioStore.ts';
import type { BoqRates, FloorPlanProject } from '../../types/floorplan.ts';
import { VastuCompareModal } from './VastuCompareModal.tsx';

interface EstimateInsightsModalProps {
  project: FloorPlanProject;
  initialTab?: 'boq' | 'insights';
  onClose: () => void;
}

export const EstimateInsightsModal: React.FC<EstimateInsightsModalProps> = ({
  project: projectProp,
  initialTab = 'boq',
  onClose,
}) => {
  const [tab, setTab] = useState<'boq' | 'insights'>(initialTab);
  const [editRatesOpen, setEditRatesOpen] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [appliedBanner, setAppliedBanner] = useState<string | null>(null);
  const storeProject = useStudioStore((s) => s.project);
  const updateConfig = useStudioStore((s) => s.updateConfig);
  const applyVastuFixes = useStudioStore((s) => s.applyVastuFixes);
  const project = storeProject ?? projectProp;
  const unit = project.config.unit;

  const boq = computeProjectBoq(project);
  const costBreakdown = computeBoqCostBreakdown(project);
  const insights = analyzeProjectInsights(project);
  const houseVastuFixes = useMemo(
    () => applyDeterministicVastuFixesOnCopy(project),
    [project]
  );
  const sym = costBreakdown.currency === 'INR' ? '₹' : '$';
  const fmtMoney = (n: number) =>
    `${sym}${Math.round(n).toLocaleString(
      costBreakdown.currency === 'INR' ? 'en-IN' : 'en-US'
    )}`;

  const updateRateField = (key: keyof BoqRates, value: number) => {
    if (!Number.isFinite(value) || value < 0) return;
    updateConfig({
      boqRates: {
        ...costBreakdown.rates,
        [key]: value,
      },
    });
  };

  const switchCurrency = (currency: 'INR' | 'USD') => {
    if (currency === costBreakdown.currency) return;
    updateConfig({
      boqRates:
        currency === 'INR'
          ? { ...DEFAULT_BOQ_RATES_INR }
          : { ...DEFAULT_BOQ_RATES_USD },
    });
  };

  const downloadCsv = () => {
    const csv = buildBoqCsv(project);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'plan'}-boq.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              {tab === 'boq' ? (
                <Calculator className="h-5 w-5" />
              ) : (
                <Sun className="h-5 w-5 text-amber-600" />
              )}
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Material Estimate &amp; Sunlight Insights
              </h2>
              <p className="text-xs text-slate-500">
                Live quantities and directional analysis for {project.name}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setTab('boq')}
                className={`rounded-md px-3 py-1.5 font-semibold transition ${
                  tab === 'boq'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600'
                }`}
              >
                Bill of Quantities (BOQ)
              </button>
              <button
                type="button"
                onClick={() => setTab('insights')}
                className={`rounded-md px-3 py-1.5 font-semibold transition ${
                  tab === 'insights'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600'
                }`}
              >
                Daylight &amp; Vastu ({insights.overallScore}%)
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 text-xs">
          {tab === 'boq' ? (
            <div className="space-y-6">
              {/* Cost Summary Banner & Currency / Custom Rate Controls */}
              <div className="rounded-xl border border-emerald-200 bg-gradient-to-r from-emerald-50 to-teal-50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-semibold tracking-wider text-emerald-700 uppercase">
                      Live Estimated Construction Budget
                    </div>
                    <div className="mt-1 flex items-baseline gap-3">
                      <span className="font-mono-tabular text-2xl font-extrabold text-slate-900">
                        {fmtMoney(costBreakdown.totalCost)}
                      </span>
                      <span className="font-mono-tabular rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 shadow-2xs">
                        {fmtMoney(costBreakdown.costPerSqFt)} / sq ft
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="flex rounded-lg border border-emerald-200 bg-white p-0.5 text-[11px] font-semibold">
                      {(['INR', 'USD'] as const).map((cur) => (
                        <button
                          key={cur}
                          type="button"
                          onClick={() => switchCurrency(cur)}
                          className={`rounded px-2.5 py-1 transition ${
                            costBreakdown.currency === cur
                              ? 'bg-emerald-600 text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {cur === 'INR' ? '₹ INR' : '$ USD'}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditRatesOpen((v) => !v)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      {editRatesOpen ? 'Hide Rates' : 'Customize Rates'}
                    </button>
                  </div>
                </div>

                {editRatesOpen && (
                  <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-emerald-200/70 pt-3 sm:grid-cols-4">
                    {(
                      [
                        ['brickworkPerM3', 'Brickwork (/m³)'],
                        ['plasterPaintPerSqFt', 'Plaster & Paint (/sq ft)'],
                        ['floorTilePerSqFt', 'Tiles (/sq ft)'],
                        ['floorWoodPerSqFt', 'Wood Floor (/sq ft)'],
                        ['floorMarblePerSqFt', 'Marble (/sq ft)'],
                        ['doorUnit', 'Door (/unit)'],
                        ['windowUnit', 'Window (/unit)'],
                        ['pillarUnit', 'RCC Pillar (/col)'],
                        ['switchboardUnit', 'Switchboard (/unit)'],
                        ['lightPointUnit', 'Light/Socket (/pt)'],
                        ['acPointUnit', 'AC Point (/unit)'],
                        ['plumbingPointUnit', 'Plumbing Pt (/unit)'],
                      ] as Array<[keyof BoqRates, string]>
                    ).map(([key, label]) => (
                      <label key={key} className="block">
                        <span className="text-[10px] font-semibold text-slate-600">
                          {label} ({sym})
                        </span>
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={Number(costBreakdown.rates[key])}
                          onChange={(e) =>
                            updateRateField(key, Number(e.target.value))
                          }
                          className="font-mono-tabular mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-900"
                        />
                      </label>
                    ))}
                  </div>
                )}
              </div>

              {/* Top Metric Cards */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <span className="text-[11px] text-slate-500">Gross Plot</span>
                  <div className="font-mono-tabular mt-1 text-base font-bold text-slate-900">
                    {formatArea(boq.grossPlotAreaSqMm, unit)}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-blue-50/50 p-3.5">
                  <span className="text-[11px] text-slate-500">Net Carpet Area</span>
                  <div className="font-mono-tabular mt-1 text-base font-bold text-blue-700">
                    {formatArea(boq.netCarpetAreaSqMm, unit)}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <span className="text-[11px] text-slate-500">Wall Masonry</span>
                  <div className="font-mono-tabular mt-1 text-base font-bold text-slate-900">
                    {boq.totalMasonryVolumeM3.toFixed(2)} m³
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <span className="text-[11px] text-slate-500">
                    Paintable Wall Area
                  </span>
                  <div className="font-mono-tabular mt-1 text-base font-bold text-slate-900">
                    {formatArea(boq.totalPaintAreaSqMm, unit)}
                  </div>
                </div>
              </div>

              {/* Walls Table */}
              <div>
                <h3 className="mb-2 text-sm font-bold text-slate-900">
                  Walls &amp; Masonry Breakdown
                </h3>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-left">
                    <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                      <tr>
                        <th className="px-4 py-2.5">Wall Type</th>
                        <th className="px-4 py-2.5">Segments</th>
                        <th className="px-4 py-2.5">Total Length</th>
                        <th className="px-4 py-2.5">Net Paint (2 sides)</th>
                        <th className="px-4 py-2.5">Masonry Vol</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {boq.wallRows.map((wr) => (
                        <tr key={wr.role}>
                          <td className="px-4 py-2.5 font-semibold capitalize text-slate-900">
                            {wr.role} Walls
                          </td>
                          <td className="font-mono-tabular px-4 py-2.5">
                            {wr.count}
                          </td>
                          <td className="font-mono-tabular px-4 py-2.5">
                            {formatLength(wr.totalLengthMm, unit)}
                          </td>
                          <td className="font-mono-tabular px-4 py-2.5">
                            {formatArea(wr.netPaintSurfaceSqMm, unit)}
                          </td>
                          <td className="font-mono-tabular px-4 py-2.5 font-semibold">
                            {wr.masonryVolumeM3.toFixed(2)} m³
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Flooring & Openings */}
              <div className="grid gap-6 md:grid-cols-2">
                <div>
                  <h3 className="mb-2 text-sm font-bold text-slate-900">
                    Flooring Schedule
                  </h3>
                  <div className="overflow-hidden rounded-xl border border-slate-200">
                    {boq.floorRows.length === 0 ? (
                      <p className="p-4 text-slate-500">
                        Enclose rooms to compute flooring areas.
                      </p>
                    ) : (
                      <table className="w-full text-left">
                        <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                          <tr>
                            <th className="px-3 py-2">Material</th>
                            <th className="px-3 py-2">Rooms</th>
                            <th className="px-3 py-2">Area</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {boq.floorRows.map((fr) => (
                            <tr key={fr.materialId}>
                              <td className="px-3 py-2 font-medium text-slate-900">
                                {fr.materialLabel}
                              </td>
                              <td className="font-mono-tabular px-3 py-2">
                                {fr.roomCount}
                              </td>
                              <td className="font-mono-tabular px-3 py-2 font-semibold text-blue-600">
                                {areaFromSqMm(fr.areaSqMm, unit).toFixed(1)} sq{' '}
                                {unit}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>

                <div>
                  <h3 className="mb-2 text-sm font-bold text-slate-900">
                    Doors, Windows &amp; Columns
                  </h3>
                  <div className="overflow-hidden rounded-xl border border-slate-200">
                    {boq.openingRows.length === 0 && boq.pillarCount === 0 ? (
                      <p className="p-4 text-slate-500">
                        No doors, windows, or columns placed yet.
                      </p>
                    ) : (
                      <table className="w-full text-left">
                        <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                          <tr>
                            <th className="px-3 py-2">Item</th>
                            <th className="px-3 py-2">Qty</th>
                            <th className="px-3 py-2">Size / Volume</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {boq.openingRows.map((or) => (
                            <tr key={or.type}>
                              <td className="px-3 py-2 font-medium capitalize text-slate-900">
                                {or.type.replace('-', ' ')}
                              </td>
                              <td className="font-mono-tabular px-3 py-2">
                                {or.count}
                              </td>
                              <td className="font-mono-tabular px-3 py-2 text-slate-600">
                                {formatLength(or.sampleWidthMm, unit)} ×{' '}
                                {formatLength(or.sampleHeightMm, unit)}
                              </td>
                            </tr>
                          ))}
                          {boq.pillarCount > 0 && (
                            <tr>
                              <td className="px-3 py-2 font-medium text-slate-900">
                                RCC Structural Pillars
                              </td>
                              <td className="font-mono-tabular px-3 py-2">
                                {boq.pillarCount}
                              </td>
                              <td className="font-mono-tabular px-3 py-2 text-slate-600">
                                {boq.pillarConcreteM3.toFixed(2)} m³ concrete
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>
              </div>

              {/* Itemized Cost Breakdown + MEP Summary */}
              <div>
                <h3 className="mb-2 text-sm font-bold text-slate-900">
                  Itemized Cost Estimate (Civil + Finishing + MEP)
                </h3>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-left">
                    <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                      <tr>
                        <th className="px-4 py-2">Cost Item</th>
                        <th className="px-4 py-2">Quantity</th>
                        <th className="px-4 py-2">Local Rate</th>
                        <th className="px-4 py-2 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {costBreakdown.lines.map((line) => (
                        <tr key={line.id}>
                          <td className="px-4 py-2 font-medium text-slate-900">
                            {line.label}
                          </td>
                          <td className="font-mono-tabular px-4 py-2 text-slate-600">
                            {line.quantityLabel}
                          </td>
                          <td className="font-mono-tabular px-4 py-2 text-slate-600">
                            {sym}
                            {line.rate} {line.unitLabel}
                          </td>
                          <td className="font-mono-tabular px-4 py-2 text-right font-semibold text-slate-900">
                            {fmtMoney(line.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-bold text-slate-900">
                      <tr>
                        <td colSpan={3} className="px-4 py-2.5">
                          Total Estimated Construction Cost
                        </td>
                        <td className="font-mono-tabular px-4 py-2.5 text-right text-emerald-700">
                          {fmtMoney(costBreakdown.totalCost)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Overall Facing & Daylight Summary */}
              <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-slate-900">
                    <Compass className="h-4 w-4 text-amber-600" />
                    <span className="capitalize">
                      {project.config.facing} Facing Site Analysis
                    </span>
                  </div>
                  <span className="font-mono-tabular rounded-full bg-amber-600 px-3 py-0.5 font-semibold text-white">
                    Daylight Score: {insights.overallScore}%
                  </span>
                </div>
                <ul className="mt-2.5 space-y-1 text-slate-700">
                  {insights.summaryHighlights.map((line) => (
                    <li key={line}>• {line}</li>
                  ))}
                </ul>
              </div>

              {appliedBanner && (
                <div className="rounded-xl border border-emerald-400 bg-emerald-100 px-4 py-2.5 text-xs font-semibold text-emerald-950">
                  {appliedBanner}
                </div>
              )}

              {houseVastuFixes.changes.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-300 bg-emerald-50 p-4">
                  <div>
                    <div className="text-xs font-bold text-emerald-950">
                      {houseVastuFixes.changes.length} Automatic Vastu Improvement(s) Available
                    </div>
                    <p className="mt-0.5 text-[11px] text-emerald-900">
                      {houseVastuFixes.changes.map((c) => c.itemName).join(' · ')} (Score {houseVastuFixes.beforeScore} → {houseVastuFixes.afterScore}/100)
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCompareOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500 bg-white px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                    >
                      <CopyPlus className="h-3.5 w-3.5" />
                      Compare
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const res = applyVastuFixes();
                        if (res && res.changes.length > 0) {
                          setAppliedBanner(
                            `✓ Applied ${res.changes.length} Vastu fix(es) directly to your floor plan (Score: ${res.afterScore}/100). Press Ctrl+Z to undo.`
                          );
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 cursor-pointer"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Apply Vastu Fixes
                    </button>
                  </div>
                </div>
              )}

              {compareOpen && (
                <VastuCompareModal
                  originalProject={project}
                  onApplied={(cnt, sc) =>
                    setAppliedBanner(
                      `✓ Applied ${cnt} Vastu fix(es) directly to your floor plan (Score: ${sc}/100). Press Ctrl+Z to undo.`
                    )
                  }
                  onClose={() => setCompareOpen(false)}
                />
              )}

              {insights.rooms.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-slate-500">
                  Enclose rooms inside the floor plan to inspect room-level
                  sunlight, ventilation, and directional Vastu guidance.
                </p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {insights.rooms.map((r) => (
                    <div
                      key={r.roomId}
                      className="rounded-xl border border-slate-200 bg-white p-4"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-bold text-slate-900">
                            {r.roomName}
                          </div>
                          <div className="text-[11px] capitalize text-slate-500">
                            {r.roomType} · {r.compassZone} Quadrant
                          </div>
                        </div>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            r.vastuStatus === 'ideal'
                              ? 'bg-emerald-100 text-emerald-700'
                              : r.vastuStatus === 'warning'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {r.vastuStatus === 'ideal'
                            ? '✓ Vastu Ideal'
                            : r.vastuStatus === 'warning'
                              ? '! Review'
                              : r.sunlightExposure}
                        </span>
                      </div>

                      <div className="mt-3 flex flex-wrap gap-2 text-[11px]">
                        <span className="flex items-center gap-1 rounded bg-blue-50 px-2 py-0.5 font-medium text-blue-700">
                          <Sun className="h-3 w-3" />
                          {r.windowCount} {r.windowCount === 1 ? 'window' : 'windows'}
                        </span>
                        {r.hasCrossVentilation && (
                          <span className="flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700">
                            <Wind className="h-3 w-3" />
                            Cross-ventilation
                          </span>
                        )}
                      </div>

                      <p className="mt-2.5 leading-relaxed text-slate-600">
                        {r.vastuNote}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-6 py-3.5">
          <span className="text-[11px] text-slate-500">
            Estimates exclude wastage &amp; local structural factors.
          </span>
          <div className="flex items-center gap-2">
            {tab === 'boq' && (
              <button
                type="button"
                onClick={downloadCsv}
                className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download BOQ CSV</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
