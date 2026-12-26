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
    return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (status === 'neutral')
    return 'bg-amber-50 text-amber-700 border-amber-200';
  return 'bg-rose-50 text-rose-700 border-rose-200';
}

function StatusIcon({ status }: { status: VastuStatus }) {
  if (status === 'ideal')
    return <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />;
  if (status === 'neutral')
    return <Info className="h-3.5 w-3.5 text-amber-600 shrink-0" />;
  return <AlertTriangle className="h-3.5 w-3.5 text-rose-600 shrink-0" />;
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
      className={
        mode === 'popover'
          ? 'w-[340px] max-h-[75vh] overflow-y-auto rounded-2xl border border-amber-200 bg-white/95 p-3.5 shadow-2xl backdrop-blur-md text-slate-800'
          : 'rounded-xl border border-amber-200 bg-amber-50/40 p-3 text-slate-800'
      }
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700 border border-amber-200">
            <Compass className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-xs font-bold text-slate-900">
                Vastu Guide · {report.roomName}
              </span>
              <span
                className={`inline-flex items-center rounded-full border px-1.5 py-0.5 text-[10px] font-bold ${badgeClasses(
                  report.status
                )}`}
              >
                {report.score}/100
              </span>
            </div>
            <p className="truncate text-[10px] text-slate-500">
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
            className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
            title="Switch between English & Hinglish"
          >
            {lang === 'en' ? 'Hinglish' : 'EN'}
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              aria-label="Close Vastu Guide"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Summary */}
      <p className="mt-2 text-[11px] leading-relaxed text-slate-600">
        {lang === 'en' ? report.summaryEn : report.summaryHinglish}
      </p>

      {/* Instant Checks */}
      <div className="mt-2.5 space-y-1.5">
        {report.checks.map((check) => (
          <div
            key={check.id}
            className={`rounded-lg border px-2 py-1.5 text-[11px] ${
              check.status === 'ideal'
                ? 'border-emerald-100 bg-emerald-50/60'
                : check.status === 'neutral'
                  ? 'border-amber-100 bg-amber-50/60'
                  : 'border-rose-100 bg-rose-50/70'
            }`}
          >
            <div className="flex items-center gap-1.5 font-semibold text-slate-800">
              <StatusIcon status={check.status} />
              <span className="truncate">{check.label}</span>
            </div>
            <div className="mt-0.5 pl-5 text-[10px] text-slate-500">
              <span className="font-medium text-slate-700">Now:</span>{' '}
              {check.currentDir}
            </div>
            <div className="mt-0.5 pl-5 text-[10px] text-slate-600 leading-snug">
              {lang === 'en' ? check.tipEn : check.tipHinglish}
            </div>
          </div>
        ))}
      </div>

      {/* Ideal Room Checklist */}
      <div className="mt-2.5 rounded-lg border border-slate-200/80 bg-white px-2.5 py-2">
        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
          {lang === 'en'
            ? `Ideal Setup (${report.plotFacingLabel})`
            : `Ideal Setup (${report.plotFacingLabel})`}
        </div>
        <ul className="mt-1 space-y-1 text-[10px] text-slate-600 list-disc pl-3.5">
          {(lang === 'en'
            ? report.idealItemsGuideEn
            : report.idealItemsGuideHinglish
          ).map((line, i) => (
            <li key={i} className="leading-snug">
              {line}
            </li>
          ))}
        </ul>
      </div>

      {/* AI Vastu Guru Button & Output */}
      <div className="mt-2.5">
        <button
          type="button"
          onClick={handleAskGuru}
          disabled={loading}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-amber-600 to-orange-600 px-3 py-2 text-[11px] font-semibold text-white shadow-sm hover:from-amber-700 hover:to-orange-700 disabled:opacity-60 cursor-pointer transition-colors"
        >
          {loading ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              {lang === 'en'
                ? 'Consulting AI Vastu Guru...'
                : 'AI Vastu Guru se pooch rahe hain...'}
            </>
          ) : (
            <>
              <Sparkles className="h-3.5 w-3.5" />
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
          <div className="mt-2 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[10px] text-rose-700">
            {error}
          </div>
        )}

        {activeAi && (
          <div className="mt-2.5 space-y-2 rounded-xl border border-amber-300 bg-gradient-to-br from-amber-50 to-orange-50/60 p-2.5 text-[11px]">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-amber-800">
                <Sparkles className="h-3 w-3" />
                AI Vastu Guru
              </span>
              <span className="text-[9px] text-amber-700/80 uppercase">
                {activeAi.usedProvider}
              </span>
            </div>
            <p className="text-[11px] leading-relaxed text-slate-800">
              {activeAi.summary}
            </p>
            {activeAi.issuesFound.length > 0 && (
              <div>
                <div className="text-[10px] font-bold text-rose-700">
                  {lang === 'en' ? 'Issues Found' : 'Dhyan Dene Wali Baatein'}
                </div>
                <ul className="mt-0.5 list-disc pl-3.5 space-y-0.5 text-[10px] text-slate-700">
                  {activeAi.issuesFound.map((it, i) => (
                    <li key={i}>{it}</li>
                  ))}
                </ul>
              </div>
            )}
            {activeAi.idealPlacements.length > 0 && (
              <div>
                <div className="text-[10px] font-bold text-emerald-700">
                  {lang === 'en' ? 'Recommended Placements' : 'Sahi Jagah'}
                </div>
                <ul className="mt-0.5 list-disc pl-3.5 space-y-0.5 text-[10px] text-slate-700">
                  {activeAi.idealPlacements.map((it, i) => (
                    <li key={i}>{it}</li>
                  ))}
                </ul>
              </div>
            )}
            {activeAi.remedies.length > 0 && (
              <div>
                <div className="text-[10px] font-bold text-amber-800">
                  {lang === 'en'
                    ? 'Non-Destructive Remedies (Upay)'
                    : 'Bina Tod-Fod ke Upay'}
                </div>
                <ul className="mt-0.5 list-disc pl-3.5 space-y-0.5 text-[10px] text-slate-700">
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
