import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Crosshair,
  Info,
  KeyRound,
  Loader2,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import {
  aiApi,
  getSessionAiKeys,
  projectsApi,
  setSessionAiKeys,
  type AiProviderMode,
  type AiStatusResponse,
} from '../../api/client.ts';
import {
  compileAiLayoutSpec,
  generateFloorPlanFromPrompt,
} from '../../core/aiFloorPlanGenerator.ts';
import {
  analyzeSpaceErgonomics,
  buildProjectSummaryForAi,
  type SpaceIssue,
} from '../../core/spaceCritic.ts';
import { getCompassMapping, lerp } from '../../core/geometry.ts';
import { remapArrangedFurnitureToRoom } from '../../core/roomPhotoArranger.ts';
import {
  getCompassZoneForPoint,
  vectorToCardinal,
} from '../../core/vastuRules.ts';
import { useStudioStore } from '../../store/studioStore.ts';
import type { RoomType } from '../../types/floorplan.ts';
import { AiPromptBriefForm } from './AiPromptBriefForm.tsx';
import {
  RoomPhotoAdvisorPanel,
  type RoomPhotoTargetContext,
} from './RoomPhotoAdvisorPanel.tsx';

interface AiStudioModalProps {
  initialTab?: 'prompt' | 'critic' | 'photo';
  targetRoomId?: string | null;
  onClose: () => void;
  onFitAfterGenerate: () => void;
}

export const AiStudioModal: React.FC<AiStudioModalProps> = ({
  initialTab = 'prompt',
  targetRoomId = null,
  onClose,
  onFitAfterGenerate,
}) => {
  const navigate = useNavigate();
  const {
    project,
    applyGeneratedFloorPlan,
    applyArrangedFurnitureToRoom,
    selectWall,
    selectOpening,
    selectFurniture,
    selectRoom,
    setTool,
  } = useStudioStore();

  const [tab, setTab] = useState<'prompt' | 'critic' | 'photo'>(initialTab);
  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);
  const [filterSev, setFilterSev] = useState<'all' | 'critical' | 'warning' | 'tip'>(
    'all'
  );

  // Provider & Key State
  const [provider, setProvider] = useState<AiProviderMode>('auto');
  const [aiStatus, setAiStatus] = useState<AiStatusResponse | null>(null);
  const [keysOpen, setKeysOpen] = useState(false);
  const [geminiInput, setGeminiInput] = useState(
    () => getSessionAiKeys().geminiKey
  );
  const [groqInput, setGroqInput] = useState(() => getSessionAiKeys().groqKey);

  // Async Execution State
  const [generating, setGenerating] = useState(false);
  const [genStatusMsg, setGenStatusMsg] = useState<string | null>(null);
  const [aiReviewBusy, setAiReviewBusy] = useState(false);
  const [aiAdvice, setAiAdvice] = useState<string | null>(null);
  const [aiExtraIssues, setAiExtraIssues] = useState<SpaceIssue[]>([]);
  const [aiReviewEngine, setAiReviewEngine] = useState<string | null>(null);

  const refreshStatus = async () => {
    try {
      const s = await aiApi.status();
      setAiStatus(s);
    } catch {
      // Ignore offline status check errors
    }
  };

  useEffect(() => {
    void refreshStatus();
  }, []);

  const audit = useMemo(
    () => (project ? analyzeSpaceErgonomics(project) : null),
    [project]
  );

  const targetRoomContext = useMemo<RoomPhotoTargetContext | null>(() => {
    if (!project || !targetRoomId) return null;
    const room = project.rooms.find((r) => r.id === targetRoomId);
    if (!room) return null;
    const compass = getCompassMapping(
      project.config.facing,
      project.config.orientationMode
    );
    let roomGateFacing = compass.edges.bottom;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of room.polygon) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
    for (const op of project.openings) {
      if (!op.type.startsWith('door')) continue;
      const host = project.walls.find((w) => w.id === op.wallId);
      if (!host) continue;
      const pos = lerp(host.start, host.end, op.offsetRatio);
      if (
        pos.x >= minX - 300 &&
        pos.x <= maxX + 300 &&
        pos.y >= minY - 300 &&
        pos.y <= maxY + 300
      ) {
        roomGateFacing = vectorToCardinal(
          { x: pos.x - room.center.x, y: pos.y - room.center.y },
          project
        ).toLowerCase() as typeof roomGateFacing;
        break;
      }
    }
    return {
      id: room.id,
      name: room.name,
      type: room.type,
      widthMm: room.widthMm,
      heightMm: room.heightMm,
      houseZone: getCompassZoneForPoint(room.center, project),
      roomGateFacing,
    };
  }, [project, targetRoomId]);

  if (!project) return null;

  const hasCloudKey = Boolean(
    aiStatus?.geminiConfigured || aiStatus?.groqConfigured
  );

  const handleSaveSessionKeys = async (e: React.FormEvent) => {
    e.preventDefault();
    setSessionAiKeys({
      geminiKey: geminiInput,
      groqKey: groqInput,
    });
    await refreshStatus();
    setKeysOpen(false);
  };

  const handleGenerate = async (enrichedPrompt: string) => {
    if (!enrichedPrompt.trim()) return;
    setGenerating(true);
    setGenStatusMsg(null);

    try {
      if (provider !== 'local' && hasCloudKey) {
        try {
          const remote = await aiApi.generatePlan({
            prompt: enrichedPrompt.trim(),
            provider,
          });
          const compiled = compileAiLayoutSpec(
            remote.spec,
            enrichedPrompt,
            project.config
          );
          const roomHints =
            compiled.roomHints && compiled.roomHints.length > 0
              ? compiled.roomHints
              : (remote.spec.rooms ?? []).map((r) => ({
                  x:
                    (Number(r.xRatio) || 0.5) *
                    (compiled.config.breadthMm ?? project.config.breadthMm),
                  y:
                    (Number(r.yRatio) || 0.5) *
                    (compiled.config.lengthMm ?? project.config.lengthMm),
                  name: r.name,
                  type: r.type as RoomType,
                }));
          applyGeneratedFloorPlan({
            config: compiled.config,
            walls: compiled.walls,
            openings: compiled.openings,
            furniture: compiled.furniture,
            roomHints,
          });
          setTool('select');
          onClose();
          setTimeout(onFitAfterGenerate, 40);
          return;
        } catch (err) {
          setGenStatusMsg(
            `Cloud AI fallback (${err instanceof Error ? err.message : 'unavailable'}) — used Local Architect Engine.`
          );
        }
      }

      const generated = generateFloorPlanFromPrompt(
        enrichedPrompt,
        project.config
      );
      applyGeneratedFloorPlan({
        config: generated.config,
        walls: generated.walls,
        openings: generated.openings,
        furniture: generated.furniture,
        roomHints: generated.roomHints,
      });
      setTool('select');
      onClose();
      setTimeout(onFitAfterGenerate, 40);
    } finally {
      setGenerating(false);
    }
  };

  const handleRunCloudCritic = async () => {
    if (!audit) return;
    setAiReviewBusy(true);
    try {
      const res = await aiApi.critic({
        projectSummary: buildProjectSummaryForAi(project, audit),
        provider: provider === 'local' ? 'auto' : provider,
      });
      setAiAdvice(res.advice);
      setAiReviewEngine(`${res.usedProvider} (${res.model})`);
      setAiExtraIssues(
        res.extraIssues.map((ei, idx) => ({
          id: `cloud-${idx}`,
          severity: ei.severity,
          category: 'Ergonomics',
          title: `[${res.usedProvider.toUpperCase()}] ${ei.title}`,
          description: ei.description,
          fixSuggestion: ei.fixSuggestion,
        }))
      );
    } catch (err) {
      setAiAdvice(
        err instanceof Error ? `AI Review error: ${err.message}` : 'Review failed'
      );
    } finally {
      setAiReviewBusy(false);
    }
  };

  const handleLocateIssue = (issue: SpaceIssue) => {
    if (!issue.target) return;
    setTool('select');
    if (issue.target.kind === 'furniture') selectFurniture(issue.target.id);
    else if (issue.target.kind === 'opening') selectOpening(issue.target.id);
    else if (issue.target.kind === 'wall') selectWall(issue.target.id);
    else if (issue.target.kind === 'room') selectRoom(issue.target.id);
    onClose();
  };

  const combinedIssues = [...(audit?.issues ?? []), ...aiExtraIssues];
  const filteredIssues = combinedIssues.filter((i) =>
    filterSev === 'all' ? true : i.severity === filterSev
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div
        className={`flex max-h-[92vh] w-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl ${
          tab === 'photo' ? 'max-w-4xl' : 'max-w-3xl'
        }`}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <Wand2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                DraftSpace AI Studio
              </h2>
              <p className="text-xs text-slate-500">
                Gemini &amp; Groq Architect + Deterministic CAD Verification
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setTab('prompt')}
                className={`rounded-md px-3 py-1.5 font-semibold transition ${
                  tab === 'prompt'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600'
                }`}
              >
                Prompt-to-Floor-Plan
              </button>
              <button
                type="button"
                onClick={() => setTab('photo')}
                className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 font-semibold transition ${
                  tab === 'photo'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600'
                }`}
              >
                <Camera className="h-3.5 w-3.5 text-indigo-600" />
                <span>Room Photo</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('critic')}
                className={`rounded-md px-3 py-1.5 font-semibold transition ${
                  tab === 'critic'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600'
                }`}
              >
                Space Critic ({combinedIssues.length})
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

        {/* Provider & Safe Key Configuration Bar */}
        <div className="border-b border-slate-200 bg-slate-50/80 px-6 py-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-slate-600">Engine:</span>
              <div className="flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] font-semibold">
                {(
                  [
                    ['auto', 'Auto'],
                    ['gemini', 'Gemini 2.5'],
                    ['groq', 'Groq Llama 3.3'],
                    ['local', 'Local CAD'],
                  ] as Array<[AiProviderMode, string]>
                ).map(([id, lbl]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setProvider(id)}
                    className={`rounded px-2 py-0.5 transition ${
                      provider === id
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  aiStatus?.geminiConfigured
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-slate-200 text-slate-600'
                }`}
              >
                Gemini {aiStatus?.geminiConfigured ? 'Ready' : 'Off'}
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  aiStatus?.groqConfigured
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-slate-200 text-slate-600'
                }`}
              >
                Groq {aiStatus?.groqConfigured ? 'Ready' : 'Off'}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setKeysOpen((v) => !v)}
              className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
            >
              <KeyRound className="h-3.5 w-3.5 text-indigo-600" />
              <span>{keysOpen ? 'Hide Keys' : 'API Keys'}</span>
            </button>
          </div>

          {keysOpen && (
            <form
              onSubmit={handleSaveSessionKeys}
              className="mt-2.5 grid gap-2.5 border-t border-slate-200 pt-2.5 sm:grid-cols-3"
            >
              <input
                type="password"
                value={geminiInput}
                onChange={(e) => setGeminiInput(e.target.value)}
                placeholder="Gemini API Key (session)"
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
              <input
                type="password"
                value={groqInput}
                onChange={(e) => setGroqInput(e.target.value)}
                placeholder="Groq API Key (session)"
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Apply Session Keys
              </button>
              <p className="text-[10px] text-slate-500 sm:col-span-3">
                Session keys stay masked in memory for this browser tab only. You
                can also store `GEMINI_API_KEY` &amp; `GROQ_API_KEY` in `.env`.
              </p>
            </form>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 text-xs">
          {tab === 'photo' ? (
            <RoomPhotoAdvisorPanel
              key={targetRoomContext?.id ?? 'standalone-photo'}
              provider={provider}
              hasCloudKey={hasCloudKey}
              defaultUnit={project.config.unit}
              defaultPlotFacing={project.config.facing}
              targetRoom={targetRoomContext}
              onApplyToTargetRoom={(roomId, arrangedProj) => {
                const room = project.rooms.find((r) => r.id === roomId);
                if (!room) return;
                const mapped = remapArrangedFurnitureToRoom(
                  arrangedProj,
                  room,
                  project.walls
                );
                applyArrangedFurnitureToRoom(roomId, mapped);
                setTool('select');
                selectRoom(roomId);
                onClose();
              }}
              onApplyToStudio={(arrangedProj) => {
                applyGeneratedFloorPlan({
                  config: arrangedProj.config,
                  walls: arrangedProj.walls,
                  openings: arrangedProj.openings,
                  furniture: arrangedProj.furniture,
                  roomHints: arrangedProj.rooms.map((r) => ({
                    x: r.center.x,
                    y: r.center.y,
                    name: r.name,
                    type: r.type,
                  })),
                });
                setTool('select');
                onClose();
                setTimeout(onFitAfterGenerate, 40);
              }}
              onOpenAsNewProject={async (arrangedProj) => {
                const { project: created } = await projectsApi.create({
                  name: `${arrangedProj.name} (Photo Layout)`,
                  config: arrangedProj.config,
                  walls: arrangedProj.walls,
                  openings: arrangedProj.openings,
                  rooms: arrangedProj.rooms,
                  furniture: arrangedProj.furniture,
                });
                onClose();
                navigate(`/studio/${created.id}`);
              }}
            />
          ) : tab === 'prompt' ? (
            <div className="space-y-3">
              {genStatusMsg && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
                  {genStatusMsg}
                </div>
              )}
              <AiPromptBriefForm
                baseConfig={project.config}
                submitting={generating}
                submitLabel="Generate 2D + 3D Plan"
                onSubmit={handleGenerate}
              />
              <p className="text-[11px] text-slate-400">
                Replaces active floor geometry (supports Undo `Ctrl+Z`).
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {audit && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <div>
                      <div className="text-sm font-bold text-slate-900">
                        Ergonomics &amp; Circulation Health
                      </div>
                      <p className="mt-0.5 text-slate-600">{audit.summary}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {hasCloudKey && (
                        <button
                          type="button"
                          disabled={aiReviewBusy}
                          onClick={handleRunCloudCritic}
                          className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                        >
                          {aiReviewBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Sparkles className="h-3.5 w-3.5" />
                          )}
                          <span>Deep AI Review</span>
                        </button>
                      )}
                      <div
                        className={`font-mono-tabular rounded-xl px-4 py-2 text-lg font-extrabold ${
                          audit.score >= 85
                            ? 'bg-emerald-100 text-emerald-700'
                            : audit.score >= 65
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-rose-100 text-rose-700'
                        }`}
                      >
                        {audit.score}/100
                      </div>
                    </div>
                  </div>

                  {aiAdvice && (
                    <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5 text-indigo-950">
                      <div className="mb-1 flex items-center justify-between text-[11px] font-bold text-indigo-700">
                        <span>AI Architectural Review</span>
                        {aiReviewEngine && <span>{aiReviewEngine}</span>}
                      </div>
                      <p className="leading-relaxed">{aiAdvice}</p>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ['all', `All (${combinedIssues.length})`],
                        ['critical', `Critical (${audit.criticalCount})`],
                        [
                          'warning',
                          `Warnings (${
                            audit.warningCount +
                            aiExtraIssues.filter((i) => i.severity === 'warning')
                              .length
                          })`,
                        ],
                        [
                          'tip',
                          `Tips (${
                            audit.tipCount +
                            aiExtraIssues.filter((i) => i.severity === 'tip').length
                          })`,
                        ],
                      ] as const
                    ).map(([sev, label]) => (
                      <button
                        key={sev}
                        type="button"
                        onClick={() => setFilterSev(sev)}
                        className={`rounded-lg border px-3 py-1.5 font-semibold transition ${
                          filterSev === sev
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {filteredIssues.length === 0 ? (
                    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-emerald-300 bg-emerald-50/40 p-8 text-center">
                      <CheckCircle2 className="h-8 w-8 text-emerald-600" />
                      <div className="mt-2 text-sm font-bold text-slate-900">
                        Clean Ergonomic Check
                      </div>
                      <p className="mt-1 text-slate-600">
                        No issues in this category on the active floor.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {filteredIssues.map((issue) => (
                        <div
                          key={issue.id}
                          className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              {issue.severity === 'critical' ? (
                                <AlertTriangle className="h-4 w-4 text-rose-600" />
                              ) : issue.severity === 'warning' ? (
                                <AlertTriangle className="h-4 w-4 text-amber-600" />
                              ) : (
                                <Info className="h-4 w-4 text-blue-600" />
                              )}
                              <span className="font-bold text-slate-900">
                                {issue.title}
                              </span>
                              <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                                {issue.category}
                              </span>
                            </div>
                            <p className="text-slate-600">{issue.description}</p>
                            <p className="text-[11px] font-medium text-indigo-700">
                              Fix: {issue.fixSuggestion}
                            </p>
                          </div>
                          {issue.target && (
                            <button
                              type="button"
                              onClick={() => handleLocateIssue(issue)}
                              className="flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 font-semibold text-slate-800 hover:bg-slate-100"
                            >
                              <Crosshair className="h-3.5 w-3.5 text-indigo-600" />
                              <span>Locate</span>
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
