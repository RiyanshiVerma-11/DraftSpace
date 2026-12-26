import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  Info,
  Loader2,
  Sparkles,
  X,
} from 'lucide-react';
import { aiApi, type AiVastuConsultResponse } from '../../api/client';
import {
  buildRoomVastuReport,
  getCompassZoneForPoint,
  getPlotDepthInfo,
  type RoomVastuReport,
  type VastuLanguage,
  type VastuStatus,
} from '../../core/vastuRules';
import type { FloorPlanProject, RoomZone } from '../../types/floorplan';

// Simple in-memory cache so re-opening 'i' doesn't re-hit Gemini/Groq unnecessarily
const vastuAiCache = new Map<string, AiVastuConsultResponse>();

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

  const report = useMemo(
    () => buildRoomVastuReport(room, project),
    [room, project]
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
      return;
    }
    setLoading(true);
    setError(null);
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

  return (
    <div
      data-vastu-popover={mode === 'popover' ? 'true' : undefined}
      onWheel={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onCopy={(e) => e.stopPropagation()}
      className={
        mode === 'popover'
          ? 'select-text w-[360px] max-h-[72vh] overflow-y-auto overscroll-contain rounded-2xl border-2 border-slate-300 bg-white p-4 shadow-2xl text-slate-900'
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
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-amber-950">
                <Sparkles className="h-3.5 w-3.5" />
                AI Vastu Guru
              </span>
              <span className="text-[10px] font-bold text-amber-900 uppercase">
                {activeAi.usedProvider}
              </span>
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
