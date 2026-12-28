import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  Compass,
  CopyPlus,
  History,
  Info,
  Loader2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { aiApi, type AiVastuConsultResponse } from '../../api/client';
import { applyDeterministicVastuFixesOnCopy } from '../../core/vastuAutoFix';
import { VastuCompareModal } from './VastuCompareModal';
import {
  buildRoomVastuReport,
  getCompassZoneForPoint,
  getPlotDepthInfo,
  type RoomVastuReport,
  type VastuLanguage,
  type VastuStatus,
} from '../../core/vastuRules';
import { useStudioStore } from '../../store/studioStore';
import type { FloorPlanProject, RoomZone } from '../../types/floorplan';

const vastuAiCache = new Map<string, AiVastuConsultResponse>();

export interface SavedVastuReportEntry {
  id: string;
  savedAt: string;
  roomId: string;
  roomName: string;
  compassZone: string;
  plotFacingLabel: string;
  language: VastuLanguage;
  result: AiVastuConsultResponse;
}

function getReportsStorageKey(projectId: string): string {
  return `draftspace_vastu_reports_${projectId}`;
}

function loadSavedReports(projectId: string): SavedVastuReportEntry[] {
  try {
    const raw = localStorage.getItem(getReportsStorageKey(projectId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persistSavedReports(
  projectId: string,
  entries: SavedVastuReportEntry[]
): void {
  try {
    localStorage.setItem(
      getReportsStorageKey(projectId),
      JSON.stringify(entries)
    );
  } catch {
    // Ignore storage quota errors
  }
}

function badgeClasses(status: VastuStatus): string {
  if (status === 'ideal')
    return 'bg-emerald-100 text-emerald-900 border-emerald-400';
  if (status === 'neutral')
    return 'bg-amber-100 text-amber-900 border-amber-400';
  return 'bg-rose-100 text-rose-900 border-rose-400';
}

function StatusIcon({ status }: { status: VastuStatus }) {
  if (status === 'ideal')
    return <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />;
  if (status === 'neutral')
    return <Info className="h-4 w-4 text-amber-700 shrink-0" />;
  return <AlertTriangle className="h-4 w-4 text-rose-700 shrink-0" />;
}

export function buildVastuCacheKey(
  report: RoomVastuReport,
  project: FloorPlanProject,
  language: VastuLanguage
): string {
  const houseSig = project.rooms
    .map((r) => `${r.id}:${r.type}:${Math.round(r.center.x)}:${Math.round(r.center.y)}`)
    .join('|');
  const checksSig = report.checks
    .map((c) => `${c.id}:${c.status}:${c.currentDir}`)
    .join('|');
  return `${project.config.facing}::${report.roomId}::${language}::${checksSig}::${houseSig}`;
}

export const VastuInfoPanel: React.FC<{
  room: RoomZone;
  project: FloorPlanProject;
  mode?: 'inline' | 'popover';
  onClose?: () => void;
}> = ({ room, project, mode = 'inline', onClose }) => {
  const [lang, setLang] = useState<VastuLanguage>('en');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<AiVastuConsultResponse | null>(null);
  const [savedReports, setSavedReports] = useState<SavedVastuReportEntry[]>(() =>
    loadSavedReports(project.id)
  );
  const [showSaved, setShowSaved] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [appliedInfo, setAppliedInfo] = useState<{
    count: number;
    score: number;
  } | null>(null);
  const applyVastuFixes = useStudioStore((s) => s.applyVastuFixes);

  // Reset per-room AI state when switching rooms or projects so stale data never leaks
  useEffect(() => {
    setAiResult(null);
    setError(null);
    setJustSaved(false);
    setCompareOpen(false);
    setShowSaved(false);
    setAppliedInfo(null);
  }, [room.id, project.id]);

  useEffect(() => {
    setSavedReports(loadSavedReports(project.id));
  }, [project.id]);

  const report = useMemo(
    () => buildRoomVastuReport(room, project),
    [room, project]
  );

  // Preview safe deterministic fixes across this room and the whole house
  const fixPreview = useMemo(
    () => applyDeterministicVastuFixesOnCopy(project, room.id),
    [project, room.id]
  );
  const houseFixPreview = useMemo(
    () => applyDeterministicVastuFixesOnCopy(project),
    [project]
  );

  const houseRoomsContext = useMemo(
    () =>
      project.rooms.map((r) => {
        const depth = getPlotDepthInfo(r.center, project);
        return {
          name: r.name,
          type: r.type,
          compassZone: getCompassZoneForPoint(r.center, project),
          depthZone: depth.depthZone,
          isSelected: r.id === room.id,
        };
      }),
    [project, room.id]
  );

  const cacheKey = useMemo(
    () => buildVastuCacheKey(report, project, lang),
    [report, project, lang]
  );

  const activeAi = aiResult ?? vastuAiCache.get(cacheKey) ?? null;

  async function handleAskGuru() {
    const cached = vastuAiCache.get(cacheKey);
    if (cached) {
      setAiResult(cached);
      setError(null);
      setJustSaved(false);
      return;
    }
    setLoading(true);
    setError(null);
    setJustSaved(false);
    try {
      const resp = await aiApi.consultVastu({
        roomReport: {
          roomName: report.roomName,
          roomType: report.roomType,
          plotFacing: report.plotFacingLabel,
          compassZone: report.compassZone,
          sanskritZone: report.sanskritZone,
          depthZone: report.depthZone,
          depthRatio: Number(report.depthRatio.toFixed(2)),
          score: report.score,
          doorWalls: report.doorWalls,
          furniture: report.furnitureSummary,
          checks: report.checks.map((c) => ({
            label: c.label,
            status: c.status,
            currentDir: c.currentDir,
            idealDir: c.idealDir,
          })),
        },
        houseRooms: houseRoomsContext,
        language: lang,
        provider: 'auto',
      });
      vastuAiCache.set(cacheKey, resp);
      setAiResult(resp);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to reach AI Vastu Guru.';
      setError(
        msg === 'NO_API_KEY_CONFIGURED'
          ? 'No AI API key configured. Add a Gemini or Groq key in AI Settings to enable live Vastu Guru advice.'
          : msg
      );
    } finally {
      setLoading(false);
    }
  }

  function handleSaveReport() {
    if (!activeAi) return;
    const entry: SavedVastuReportEntry = {
      id: `vr-${Date.now()}`,
      savedAt: new Date().toLocaleString(),
      roomId: room.id,
      roomName: room.name,
      compassZone: report.compassZone,
      plotFacingLabel: report.plotFacingLabel,
      language: lang,
      result: activeAi,
    };
    const next = [entry, ...savedReports].slice(0, 25);
    setSavedReports(next);
    persistSavedReports(project.id, next);
    setJustSaved(true);
  }

  function handleDeleteSaved(id: string) {
    const next = savedReports.filter((r) => r.id !== id);
    setSavedReports(next);
    persistSavedReports(project.id, next);
  }

  return (
    <div
      data-vastu-popover={mode === 'popover' ? 'true' : undefined}
      onWheel={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onCopy={(e) => e.stopPropagation()}
      className={
        mode === 'popover'
          ? 'select-text w-[368px] max-h-[74vh] overflow-y-auto overscroll-contain rounded-2xl border-2 border-slate-300 bg-white p-4 shadow-2xl text-slate-900'
          : 'select-text rounded-xl border border-slate-300 bg-white p-3.5 text-slate-900'
      }
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-900 border border-amber-400">
            <Compass className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="truncate text-[13px] font-bold text-slate-950">
                Vastu Guide · {report.roomName}
              </span>
              <span
                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-bold ${badgeClasses(
                  report.status
                )}`}
              >
                {report.score}/100
              </span>
            </div>
            <p className="truncate text-xs font-medium text-slate-700">
              {report.plotFacingLabel} Plot · {report.compassZone} ({report.depthZone})
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              const next: VastuLanguage = lang === 'en' ? 'hinglish' : 'en';
              setLang(next);
              setAiResult(null);
              setJustSaved(false);
            }}
            className="rounded-md border border-slate-400 bg-slate-50 px-2 py-1 text-[11px] font-bold text-slate-900 hover:bg-slate-200 cursor-pointer"
            title="Switch between English & Hinglish"
          >
            {lang === 'en' ? 'Hinglish' : 'EN'}
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1 text-slate-700 hover:bg-slate-200 hover:text-slate-950 cursor-pointer"
              aria-label="Close Vastu Guide"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Saved Reports Toggle */}
      {savedReports.length > 0 && (
        <div className="mt-2">
          <button
            type="button"
            onClick={() => setShowSaved((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-900 hover:bg-slate-200 cursor-pointer"
          >
            <History className="h-3.5 w-3.5" />
            Saved Reports ({savedReports.length})
          </button>
        </div>
      )}

      {showSaved && savedReports.length > 0 && (
        <div className="mt-2 space-y-1.5 rounded-xl border border-slate-300 bg-slate-50 p-2.5">
          {savedReports.map((entry) => (
            <div
              key={entry.id}
              className="flex items-start justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
            >
              <button
                type="button"
                onClick={() => {
                  setAiResult(entry.result);
                  setLang(entry.language);
                  setShowSaved(false);
                }}
                className="min-w-0 flex-1 text-left cursor-pointer"
              >
                <div className="font-bold text-slate-950 truncate">
                  {entry.roomName} · {entry.compassZone} ({entry.result.score}/100)
                </div>
                <div className="text-[11px] text-slate-600">{entry.savedAt}</div>
              </button>
              <button
                type="button"
                onClick={() => handleDeleteSaved(entry.id)}
                className="rounded p-1 text-slate-500 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                title="Delete saved report"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Summary */}
      <p className="mt-2.5 text-xs font-medium leading-relaxed text-slate-800">
        {lang === 'en' ? report.summaryEn : report.summaryHinglish}
      </p>

      {/* Instant Checks */}
      <div className="mt-3 space-y-2">
        {report.checks.map((check) => (
          <div
            key={check.id}
            className={`rounded-xl border px-3 py-2 text-xs ${
              check.status === 'ideal'
                ? 'border-emerald-300 bg-emerald-50'
                : check.status === 'neutral'
                  ? 'border-amber-300 bg-amber-50'
                  : 'border-rose-300 bg-rose-50'
            }`}
          >
            <div className="flex items-center gap-1.5 font-bold text-slate-950">
              <StatusIcon status={check.status} />
              <span className="truncate">{check.label}</span>
            </div>
            <div className="mt-1 pl-5.5 text-xs text-slate-800">
              <span className="font-bold text-slate-950">Now:</span>{' '}
              {check.currentDir}
            </div>
            <div className="mt-0.5 pl-5.5 text-xs text-slate-800 leading-relaxed">
              {lang === 'en' ? check.tipEn : check.tipHinglish}
            </div>
          </div>
        ))}
      </div>

      {/* Direct Apply & Split Compare Actions */}
      {appliedInfo && (
        <div className="mt-3 rounded-xl border border-emerald-400 bg-emerald-100 px-3 py-2 text-xs font-semibold text-emerald-950">
          {lang === 'en'
            ? `✓ Applied ${appliedInfo.count} Vastu fix(es) to your floor plan (Score: ${appliedInfo.score}/100). Press Ctrl+Z to undo.`
            : `✓ Floor plan par ${appliedInfo.count} Vastu fix apply ho gaye (Score: ${appliedInfo.score}/100). Undo ke liye Ctrl+Z dabayein.`}
        </div>
      )}

      {houseFixPreview.changes.length > 0 && (
        <div className="mt-3 rounded-xl border border-emerald-300 bg-emerald-50 p-2.5">
          <div className="text-[11px] font-bold text-emerald-950">
            {fixPreview.changes.length > 0
              ? lang === 'en'
                ? `${fixPreview.changes.length} fix(es) in this room (${houseFixPreview.changes.length} in whole house)`
                : `Is room mein ${fixPreview.changes.length} fix (poore ghar mein ${houseFixPreview.changes.length})`
              : lang === 'en'
                ? `${houseFixPreview.changes.length} fix(es) available across the house`
                : `Poore ghar mein ${houseFixPreview.changes.length} Vastu fix available`}
          </div>
          <p className="mt-0.5 text-[11px] text-emerald-900">
            {lang === 'en'
              ? `Apply directly to this floor plan (with Undo) or preview side-by-side first.`
              : `Seedha isi floor plan par apply karein (Ctrl+Z Undo ke saath) ya side-by-side compare dekhein.`}
          </p>
          <div className="mt-2 flex flex-col gap-1.5">
            <button
              type="button"
              onClick={() => {
                const targetScope =
                  fixPreview.changes.length > 0 ? room.id : undefined;
                const res = applyVastuFixes(targetScope);
                if (res && res.changes.length > 0) {
                  setAppliedInfo({
                    count: res.changes.length,
                    score: res.afterScore,
                  });
                }
              }}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-800 cursor-pointer"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {fixPreview.changes.length > 0
                ? lang === 'en'
                  ? `Apply Directly to ${room.name}`
                  : `Seedha ${room.name} par Apply Karein`
                : lang === 'en'
                  ? `Apply Whole House Fixes (${houseFixPreview.changes.length})`
                  : `Poore Ghar par Apply Karein (${houseFixPreview.changes.length})`}
            </button>
            {fixPreview.changes.length > 0 &&
              houseFixPreview.changes.length > fixPreview.changes.length && (
                <button
                  type="button"
                  onClick={() => {
                    const res = applyVastuFixes();
                    if (res && res.changes.length > 0) {
                      setAppliedInfo({
                        count: res.changes.length,
                        score: res.afterScore,
                      });
                    }
                  }}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-600 bg-white px-3 py-1.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {lang === 'en'
                    ? `Apply All House Fixes (${houseFixPreview.changes.length})`
                    : `Poore Ghar ke Sabhi Fixes Apply (${houseFixPreview.changes.length})`}
                </button>
              )}
            <button
              type="button"
              onClick={() => setCompareOpen(true)}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-400 bg-white px-3 py-1.5 text-[11px] font-bold text-emerald-900 hover:bg-emerald-100 cursor-pointer"
            >
              <CopyPlus className="h-3.5 w-3.5" />
              {lang === 'en'
                ? 'Compare Side-by-Side (Original vs Fixed)'
                : 'Side-by-Side Compare Dekhein'}
            </button>
          </div>
        </div>
      )}

      {compareOpen && (
        <VastuCompareModal
          originalProject={project}
          targetRoomId={fixPreview.changes.length > 0 ? room.id : undefined}
          targetRoomName={room.name}
          onApplied={(count, score) => setAppliedInfo({ count, score })}
          onClose={() => setCompareOpen(false)}
        />
      )}

      {/* Ideal Room Checklist */}
      <div className="mt-3 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-900">
          {`Ideal Setup (${report.plotFacingLabel})`}
        </div>
        <ul className="mt-1.5 space-y-1.5 text-xs font-medium text-slate-800 list-disc pl-4">
          {(lang === 'en'
            ? report.idealItemsGuideEn
            : report.idealItemsGuideHinglish
          ).map((line, i) => (
            <li key={i} className="leading-relaxed">
              {line}
            </li>
          ))}
        </ul>
      </div>

      {/* AI Vastu Guru Button & Output */}
      <div className="mt-3">
        <button
          type="button"
          onClick={handleAskGuru}
          disabled={loading}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-orange-700 px-3.5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-orange-800 disabled:opacity-60 cursor-pointer transition-colors"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              {lang === 'en'
                ? 'Consulting AI Vastu Guru...'
                : 'AI Vastu Guru se pooch rahe hain...'}
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" />
              {activeAi
                ? lang === 'en'
                  ? 'AI Vastu Guru Analysis Loaded'
                  : 'AI Vastu Guru Report Ready'
                : lang === 'en'
                  ? 'Ask AI Vastu Guru (with Upay)'
                  : 'AI Vastu Guru se Poochein (Upay sahit)'}
            </>
          )}
        </button>

        {error && (
          <div className="mt-2 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-900">
            {error}
          </div>
        )}

        {activeAi && (
          <div className="mt-3 space-y-2.5 rounded-xl border-2 border-amber-400 bg-amber-50 p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-amber-950">
                <Sparkles className="h-3.5 w-3.5" />
                AI Vastu Guru
              </span>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-bold text-amber-900 uppercase">
                  {activeAi.usedProvider}
                </span>
                <button
                  type="button"
                  onClick={handleSaveReport}
                  className="inline-flex items-center gap-1 rounded-md border border-amber-500 bg-white px-2 py-0.5 text-[11px] font-bold text-amber-950 hover:bg-amber-100 cursor-pointer"
                  title="Save this AI Vastu report so you never lose it"
                >
                  {justSaved ? (
                    <>
                      <BookmarkCheck className="h-3.5 w-3.5 text-emerald-700" />
                      Saved
                    </>
                  ) : (
                    <>
                      <Bookmark className="h-3.5 w-3.5" />
                      Save
                    </>
                  )}
                </button>
              </div>
            </div>
            <p className="text-xs font-medium leading-relaxed text-slate-900">
              {activeAi.summary}
            </p>
            {activeAi.issuesFound.length > 0 && (
              <div>
                <div className="text-xs font-bold text-rose-900">
                  {lang === 'en' ? 'Issues Found' : 'Dhyan Dene Wali Baatein'}
                </div>
                <ul className="mt-1 list-disc pl-4 space-y-1 text-xs text-slate-900">
                  {activeAi.issuesFound.map((it, i) => (
                    <li key={i}>{it}</li>
                  ))}
                </ul>
              </div>
            )}
            {activeAi.idealPlacements.length > 0 && (
              <div>
                <div className="text-xs font-bold text-emerald-900">
                  {lang === 'en' ? 'Recommended Placements' : 'Sahi Jagah'}
                </div>
                <ul className="mt-1 list-disc pl-4 space-y-1 text-xs text-slate-900">
                  {activeAi.idealPlacements.map((it, i) => (
                    <li key={i}>{it}</li>
                  ))}
                </ul>
              </div>
            )}
            {activeAi.remedies.length > 0 && (
              <div>
                <div className="text-xs font-bold text-amber-950">
                  {lang === 'en'
                    ? 'Non-Destructive Remedies (Upay)'
                    : 'Bina Tod-Fod ke Upay'}
                </div>
                <ul className="mt-1 list-disc pl-4 space-y-1 text-xs text-slate-900">
                  {activeAi.remedies.map((it, i) => (
                    <li key={i}>{it}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
