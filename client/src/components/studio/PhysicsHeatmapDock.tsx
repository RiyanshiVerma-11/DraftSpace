import React, { useMemo, useState } from 'react';
import { Flame, Wind, X } from 'lucide-react';
import {
  analyzeBuildingPhysics,
  type RoomPhysicsAudit,
} from '../../core/buildingPhysics';
import { useStudioStore } from '../../store/studioStore';

function thermalBadge(level: RoomPhysicsAudit['thermalLevel']): string {
  if (level === 'cool')
    return 'bg-sky-100 text-sky-900 border-sky-400';
  if (level === 'comfortable')
    return 'bg-emerald-100 text-emerald-900 border-emerald-400';
  if (level === 'warm')
    return 'bg-amber-100 text-amber-900 border-amber-400';
  return 'bg-rose-100 text-rose-900 border-rose-400';
}

/**
 * Toggleable bottom-left Cross-Ventilation & Indian Summer Thermal Comfort dock.
 */
export const PhysicsHeatmapDock: React.FC<{
  controlledOpen?: boolean;
  onClosePanel?: () => void;
}> = ({ controlledOpen, onClosePanel }) => {
  const { project, selectRoom } = useStudioStore();
  const [internalOpen, setInternalOpen] = useState(false);
  const isControlled = typeof controlledOpen === 'boolean';
  const open = isControlled ? controlledOpen : internalOpen;
  const closePanel = () => {
    if (isControlled) onClosePanel?.();
    else setInternalOpen(false);
  };

  const report = useMemo(
    () => (project ? analyzeBuildingPhysics(project) : null),
    [project]
  );

  if (!project || !report) return null;
  if (isControlled && !open) return null;

  return (
    <div
      data-vastu-popover="true"
      onWheel={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      className={
        isControlled
          ? 'fixed left-3 right-3 sm:left-[74px] sm:right-auto bottom-4 z-40 select-text'
          : 'fixed left-[228px] bottom-4 z-40 select-text'
      }
    >
      {!open ? (
        <button
          type="button"
          onClick={() => setInternalOpen(true)}
          title="Cross-Ventilation & Indian Summer Thermal Comfort Audit"
          className="inline-flex items-center gap-1 rounded-full border border-white bg-sky-700 px-2.5 py-1 text-[10.5px] font-bold text-white shadow-md hover:bg-sky-800 hover:scale-105 transition-transform cursor-pointer"
        >
          <Wind className="h-3 w-3" />
          <span>Climate · {report.overallComfortScore}%</span>
        </button>
      ) : (
        <div className="w-full sm:w-[360px] max-h-[70vh] overflow-y-auto overscroll-contain rounded-2xl border-2 border-slate-300 bg-white p-3.5 shadow-2xl text-slate-900">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-950">
                <Flame className="h-4 w-4 text-orange-600" />
                <span>Airflow &amp; Summer Heat</span>
                <span className="rounded-full border border-sky-400 bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-900">
                  {report.overallComfortScore}%
                </span>
              </div>
              <p className="text-[11px] font-medium text-slate-600">
                {report.crossVentRoomCount} Cross-Vent ·{' '}
                {report.deadAirRoomCount} Dead-Air · {report.hotRoomCount} Hot
              </p>
            </div>
            <button
              type="button"
              onClick={closePanel}
              className="rounded-md p-1 text-slate-700 hover:bg-slate-200 cursor-pointer"
              aria-label="Close Climate Audit"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-2.5 space-y-1.5">
            {report.rooms.map((r) => (
              <div
                key={r.roomId}
                className="rounded-xl border border-slate-300 bg-slate-50 p-2 text-[11px]"
              >
                <button
                  type="button"
                  onClick={() => selectRoom(r.roomId)}
                  className="flex w-full items-center justify-between gap-2 text-left cursor-pointer"
                >
                  <span className="font-bold text-slate-950 truncate">
                    {r.roomName}{' '}
                    <span className="text-[10px] font-medium text-slate-600">
                      ({r.compassZone})
                    </span>
                  </span>
                  <span
                    className={`rounded-full border px-1.5 py-px text-[9.5px] font-bold uppercase ${thermalBadge(
                      r.thermalLevel
                    )}`}
                  >
                    {r.thermalLevel} · {r.thermalScore}
                  </span>
                </button>
                <div className="mt-1 flex flex-wrap gap-1.5 text-[10px] font-semibold">
                  <span
                    className={`rounded px-1.5 py-px ${
                      r.hasCrossVentilation
                        ? 'bg-emerald-100 text-emerald-900'
                        : r.ventilationStatus === 'dead-air'
                          ? 'bg-rose-100 text-rose-900'
                          : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {r.hasCrossVentilation
                      ? '✓ Cross-Ventilated'
                      : r.ventilationStatus === 'dead-air'
                        ? '⚠ Dead-Air Pocket'
                        : '• Single-Flow'}
                  </span>
                  <span className="rounded bg-slate-200 px-1.5 py-px text-slate-800">
                    {r.openingCount} opening(s)
                  </span>
                </div>
                <p className="mt-1 text-[10.5px] text-slate-800 leading-snug">
                  {r.tip}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
