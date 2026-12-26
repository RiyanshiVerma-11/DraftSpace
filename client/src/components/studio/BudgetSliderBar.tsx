import React, { useEffect, useMemo, useState } from 'react';
import { IndianRupee, Sparkles, X } from 'lucide-react';
import {
  FINISH_TIERS,
  computeBudgetRange,
  formatInrLakhs,
  selectBestTierForBudget,
  type FinishTierId,
} from '../../core/budgetOptimizer';
import { useStudioStore } from '../../store/studioStore';

/**
 * Toggleable bottom-left pill & compact card for Live "Budget-to-Design"
 * Value Engineering: drag Target Budget (₹ Lakhs) and watch 3D floor/wall/furniture
 * materials morph in real time with zero API latency.
 */
export const BudgetSliderBar: React.FC<{
  controlledOpen?: boolean;
  onClosePanel?: () => void;
}> = ({ controlledOpen, onClosePanel }) => {
  const { project, applyFinishTier } = useStudioStore();
  const [internalOpen, setInternalOpen] = useState(false);
  const isControlled = typeof controlledOpen === 'boolean';
  const open = isControlled ? controlledOpen : internalOpen;
  const closePanel = () => {
    if (isControlled) onClosePanel?.();
    else setInternalOpen(false);
  };
  const [activeTierId, setActiveTierId] = useState<FinishTierId>('standard');
  const [targetBudgetInr, setTargetBudgetInr] = useState<number | null>(null);

  useEffect(() => {
    setTargetBudgetInr(null);
    setActiveTierId('standard');
  }, [project?.id]);

  const range = useMemo(
    () => (project ? computeBudgetRange(project) : null),
    [project]
  );

  if (!project || !range) return null;
  if (isControlled && !open) return null;

  const effectiveTarget =
    targetBudgetInr !== null
      ? Math.max(range.minInr, Math.min(range.maxInr, targetBudgetInr))
      : range.tierCosts[activeTierId];

  const recommended = selectBestTierForBudget(effectiveTarget, range.areaSqFt);
  const savingsVsLuxury = Math.max(0, range.maxInr - range.tierCosts[recommended.id]);

  function handleSliderChange(nextVal: number) {
    setTargetBudgetInr(nextVal);
    const tier = selectBestTierForBudget(nextVal, range!.areaSqFt);
    if (tier.id !== activeTierId) {
      setActiveTierId(tier.id);
      applyFinishTier(tier.id);
    }
  }

  function handleSelectTier(tierId: FinishTierId) {
    setActiveTierId(tierId);
    setTargetBudgetInr(range!.tierCosts[tierId]);
    applyFinishTier(tierId);
  }

  return (
    <div
      data-vastu-popover="true"
      onWheel={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      className={
        isControlled
          ? 'fixed left-3 right-3 sm:left-[74px] sm:right-auto bottom-4 z-40 select-text'
          : 'fixed left-3 bottom-4 z-40 select-text'
      }
    >
      {!open ? (
        <button
          type="button"
          onClick={() => setInternalOpen(true)}
          title="Live Budget-to-Design Slider — drag budget to morph 3D finishes live"
          className="inline-flex items-center gap-1 rounded-full border border-white bg-emerald-700 px-2.5 py-1 text-[10.5px] font-bold text-white shadow-md hover:bg-emerald-800 hover:scale-105 transition-transform cursor-pointer"
        >
          <IndianRupee className="h-3 w-3" />
          <span>Budget · {formatInrLakhs(effectiveTarget)}</span>
        </button>
      ) : (
        <div className="w-full sm:w-[330px] rounded-2xl border-2 border-slate-300 bg-white p-3.5 shadow-2xl text-slate-900">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-950">
                <Sparkles className="h-3.5 w-3.5 text-emerald-700" />
                <span>Budget-to-Design Optimizer</span>
              </div>
              <p className="text-[11px] font-medium text-slate-600">
                {range.areaSqFt} sq ft built-up · Drag to morph 3D finishes live
              </p>
            </div>
            <button
              type="button"
              onClick={closePanel}
              className="rounded-md p-1 text-slate-700 hover:bg-slate-200 cursor-pointer"
              aria-label="Close Budget Optimizer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Target Budget Readout */}
          <div className="mt-2.5 flex items-baseline justify-between">
            <span className="text-lg font-extrabold text-emerald-800">
              {formatInrLakhs(effectiveTarget)}
            </span>
            <span className="rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-900">
              {recommended.label} · ₹{recommended.ratePerSqFtInr}/sqft
            </span>
          </div>

          {/* Live Range Slider */}
          <input
            type="range"
            min={range.minInr}
            max={range.maxInr}
            step={25000}
            value={effectiveTarget}
            onChange={(e) => handleSliderChange(Number(e.target.value))}
            className="mt-2 w-full accent-emerald-700 cursor-pointer"
            aria-label="Target construction budget in rupees"
          />
          <div className="flex justify-between text-[10px] font-semibold text-slate-600">
            <span>{formatInrLakhs(range.minInr)}</span>
            <span>{formatInrLakhs(range.maxInr)}</span>
          </div>

          {/* Quick Tier Buttons */}
          <div className="mt-2.5 grid grid-cols-4 gap-1">
            {FINISH_TIERS.map((tier) => {
              const active = recommended.id === tier.id;
              return (
                <button
                  key={tier.id}
                  type="button"
                  onClick={() => handleSelectTier(tier.id)}
                  className={`rounded-lg border px-1.5 py-1.5 text-[10.5px] font-bold transition cursor-pointer ${
                    active
                      ? 'border-emerald-700 bg-emerald-700 text-white'
                      : 'border-slate-300 bg-slate-50 text-slate-800 hover:bg-slate-200'
                  }`}
                >
                  {tier.label}
                </button>
              );
            })}
          </div>

          {/* Active Finish Summary */}
          <div className="mt-2.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-[11px]">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-950">
                {recommended.tagline}
              </span>
              {savingsVsLuxury > 0 && (
                <span className="font-bold text-emerald-800">
                  Saves {formatInrLakhs(savingsVsLuxury)}
                </span>
              )}
            </div>
            <ul className="mt-1 list-disc pl-3.5 space-y-0.5 text-slate-800">
              {recommended.finishSummary.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
};
