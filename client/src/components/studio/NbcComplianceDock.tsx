import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  auditNbcIndiaCompliance,
  type ComplianceStatus,
} from '../../core/nbcCompliance';
import { useStudioStore } from '../../store/studioStore';

function statusBadge(status: ComplianceStatus): string {
  if (status === 'pass')
    return 'bg-emerald-100 text-emerald-900 border-emerald-400';
  if (status === 'warn')
    return 'bg-amber-100 text-amber-900 border-amber-400';
  return 'bg-rose-100 text-rose-900 border-rose-400';
}

/**
 * Toggleable bottom-left NBC India Bye-Law & Setback Compliance Auditor dock.
 */
export const NbcComplianceDock: React.FC<{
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
    () => (project ? auditNbcIndiaCompliance(project) : null),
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
          : 'fixed left-[136px] bottom-4 z-40 select-text'
      }
    >
      {!open ? (
        <button
          type="button"
          onClick={() => setInternalOpen(true)}
          title="NBC India 2016 Compliance Auditor — min room sizes, ventilation, coverage & FAR"
          className={`inline-flex items-center gap-1 rounded-full border border-white px-2.5 py-1 text-[10.5px] font-bold text-white shadow-md hover:scale-105 transition-transform cursor-pointer ${
            report.status === 'pass'
              ? 'bg-emerald-700 hover:bg-emerald-800'
              : report.status === 'warn'
                ? 'bg-amber-600 hover:bg-amber-700'
                : 'bg-rose-700 hover:bg-rose-800'
          }`}
        >
          <ShieldCheck className="h-3 w-3" />
          <span>NBC · {report.overallScore}%</span>
        </button>
      ) : (
        <div className="w-full sm:w-[360px] max-h-[70vh] overflow-y-auto overscroll-contain rounded-2xl border-2 border-slate-300 bg-white p-3.5 shadow-2xl text-slate-900">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-950">
                <ShieldCheck className="h-4 w-4 text-slate-800" />
                <span>NBC India 2016 Compliance</span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusBadge(
                    report.status
                  )}`}
                >
                  {report.overallScore}%
                </span>
              </div>
              <p className="text-[11px] font-medium text-slate-600">
                {report.passCount} Pass · {report.warnCount} Warn ·{' '}
                {report.failCount} Fail
              </p>
            </div>
            <button
              type="button"
              onClick={closePanel}
              className="rounded-md p-1 text-slate-700 hover:bg-slate-200 cursor-pointer"
              aria-label="Close NBC Compliance Auditor"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Global Plot Checks */}
          <div className="mt-2.5 space-y-1.5">
            {report.globalChecks.map((c) => (
              <div
                key={c.id}
                className={`rounded-lg border px-2.5 py-1.5 text-[11px] ${
                  c.status === 'pass'
                    ? 'border-emerald-300 bg-emerald-50'
                    : c.status === 'warn'
                      ? 'border-amber-300 bg-amber-50'
                      : 'border-rose-300 bg-rose-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-950">{c.title}</span>
                  <span className="text-[10px] font-bold text-slate-700">
                    {c.clause}
                  </span>
                </div>
                <div className="text-slate-800">
                  <strong>{c.actual}</strong> · Req: {c.required}
                </div>
              </div>
            ))}
          </div>

          {/* Per-Room Audits */}
          <div className="mt-2.5 space-y-1.5">
            {report.roomAudits.map((r) => (
              <div
                key={r.roomId}
                className="rounded-xl border border-slate-300 bg-slate-50 p-2 text-[11px]"
              >
                <button
                  type="button"
                  onClick={() => selectRoom(r.roomId)}
                  className="flex w-full items-center justify-between gap-2 text-left cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1 font-bold text-slate-950">
                    {r.status === 'pass' ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                    ) : (
                      <AlertTriangle
                        className={`h-3.5 w-3.5 ${
                          r.status === 'warn'
                            ? 'text-amber-700'
                            : 'text-rose-700'
                        }`}
                      />
                    )}
                    {r.roomName}
                  </span>
                  <span
                    className={`rounded-full border px-1.5 py-px text-[9.5px] font-bold uppercase ${statusBadge(
                      r.status
                    )}`}
                  >
                    {r.status}
                  </span>
                </button>
                <div className="mt-1 space-y-0.5 pl-4 text-[10.5px] text-slate-800">
                  {r.checks.map((c) => (
                    <div key={c.id} className="leading-snug">
                      <span
                        className={`font-bold ${
                          c.status === 'pass'
                            ? 'text-emerald-900'
                            : c.status === 'warn'
                              ? 'text-amber-900'
                              : 'text-rose-900'
                        }`}
                      >
                        {c.status === 'pass' ? '✓' : '⚠'} {c.title}:
                      </span>{' '}
                      {c.actual} (Req {c.required})
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
