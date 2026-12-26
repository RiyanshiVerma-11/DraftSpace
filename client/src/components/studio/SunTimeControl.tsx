import React from 'react';
import { Sun } from 'lucide-react';
import { computeSolarVector, formatSunHour } from '../../core/sunlight.ts';
import { useStudioStore } from '../../store/studioStore.ts';

export const SunTimeControl: React.FC<{ className?: string }> = ({
  className = 'right-4 bottom-4',
}) => {
  const { project, setSunHour, updateConfig } = useStudioStore();
  if (!project) return null;

  const { config } = project;
  const sunHour = config.sunHour ?? 9.5;
  const solar = computeSolarVector(
    config.facing,
    config.orientationMode,
    sunHour
  );

  if (!config.showSunlight) {
    return (
      <button
        type="button"
        onClick={() => updateConfig({ showSunlight: true })}
        className={`absolute z-10 flex items-center gap-1.5 rounded-full border border-slate-200 bg-white/95 px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm hover:bg-white ${className}`}
      >
        <Sun className="h-3.5 w-3.5 text-amber-500" />
        <span>Enable Sun Simulation</span>
      </button>
    );
  }

  return (
    <div
      className={`absolute z-10 flex flex-col gap-1.5 rounded-xl border border-slate-200 bg-white/95 px-3.5 py-2.5 text-xs shadow-sm backdrop-blur ${className}`}
    >
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-1.5 font-semibold text-slate-900">
          <Sun className="h-3.5 w-3.5 text-amber-500" />
          <span className="font-mono-tabular">{formatSunHour(sunHour)}</span>
        </div>
        <span className="text-[11px] font-medium text-amber-700">
          {solar.phaseLabel}
        </span>
      </div>
      <input
        type="range"
        min={6}
        max={18.5}
        step={0.25}
        value={sunHour}
        aria-label="Sunlight Time of Day"
        onChange={(e) => setSunHour(Number(e.target.value))}
        className="h-1.5 w-52 cursor-pointer accent-amber-500"
      />
      <div className="flex justify-between text-[10px] text-slate-400">
        <span>6 AM (E)</span>
        <span>12 PM (S)</span>
        <span>6 PM (W)</span>
      </div>
    </div>
  );
};
