import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Camera,
  Compass,
  Copy,
  Edit3,
  KeyRound,
  LogOut,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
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
} from '../api/client.ts';
import { BrandMark } from '../components/layout/Navbar.tsx';
import { ProjectThumb } from '../components/dashboard/ProjectThumb.tsx';
import { PlotSetupWizard } from '../components/wizard/PlotSetupWizard.tsx';
import { AiPromptBriefForm } from '../components/studio/AiPromptBriefForm.tsx';
import { RoomPhotoAdvisorPanel } from '../components/studio/RoomPhotoAdvisorPanel.tsx';
import {
  compileAiLayoutSpec,
  generateFloorPlanFromPrompt,
} from '../core/aiFloorPlanGenerator.ts';
import { detectRooms, getRoomFill } from '../core/roomDetector.ts';
import { dist } from '../core/geometry.ts';
import { generateBoundaryWalls } from '../core/plotGenerator.ts';
import { formatArea, formatLength } from '../core/units.ts';
import { useAuthStore } from '../store/authStore.ts';
import type { FloorPlanProject, ProjectConfig } from '../types/floorplan.ts';

export const DashboardPage: React.FC = () => {
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();

  const [projects, setProjects] = useState<FloorPlanProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [wizardOpen, setWizardOpen] = useState(false);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [photoAdvisorOpen, setPhotoAdvisorOpen] = useState(false);
  const [photoProvider, setPhotoProvider] = useState<AiProviderMode>('auto');
  const [aiStatus, setAiStatus] = useState<AiStatusResponse | null>(null);
  const [keysOpen, setKeysOpen] = useState(false);
  const [groqInput, setGroqInput] = useState(() => getSessionAiKeys().groqKey);
  const [geminiInput, setGeminiInput] = useState(
    () => getSessionAiKeys().geminiKey
  );
  const [creating, setCreating] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const loadProjects = async () => {
    setLoading(true);
    try {
      const { projects: list } = await projectsApi.list();
      setProjects(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load projects.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadProjects();
  }, []);

  const handleCreateProject = async ({
    name,
    config,
  }: {
    name: string;
    config: ProjectConfig;
  }) => {
    setCreating(true);
    try {
      const walls = generateBoundaryWalls(config);
      const { project } = await projectsApi.create({
        name,
        config,
        walls,
        openings: [],
        rooms: [],
        furniture: [],
      });
      setWizardOpen(false);
      navigate(`/studio/${project.id}`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not create floor plan.'
      );
    } finally {
      setCreating(false);
    }
  };

  const handleDuplicate = async (id: string) => {
    try {
      const { project } = await projectsApi.duplicate(id);
      setProjects((prev) => [project, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Duplicate failed.');
    }
  };

  const handleDelete = async (id: string, name: string) => {
    if (!window.confirm(`Delete "${name}"? This cannot be undone.`)) return;
    try {
      await projectsApi.remove(id);
      setProjects((prev) => prev.filter((p) => p.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleRenameSubmit = async (id: string) => {
    const trimmed = renameText.trim();
    if (!trimmed) {
      setRenamingId(null);
      return;
    }
    try {
      const { project } = await projectsApi.update(id, { name: trimmed });
      setProjects((prev) => prev.map((p) => (p.id === id ? project : p)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rename failed.');
    } finally {
      setRenamingId(null);
    }
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw) as Partial<FloorPlanProject>;
      if (!parsed.config || !Array.isArray(parsed.walls)) {
        throw new Error('Invalid floor plan JSON format.');
      }
      const { project } = await projectsApi.create({
        name: parsed.name ? `${parsed.name} (Imported)` : 'Imported Floor Plan',
        config: parsed.config,
        walls: parsed.walls,
        openings: parsed.openings ?? [],
        rooms: parsed.rooms ?? [],
        furniture: parsed.furniture ?? [],
      });
      setProjects((prev) => [project, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      e.target.value = '';
    }
  };

  const filtered = projects.filter((p) =>
    p.name.toLowerCase().includes(search.trim().toLowerCase())
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Header */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link to="/" className="flex items-center gap-2.5">
            <BrandMark />
            <div>
              <span className="text-base font-bold text-slate-900">
                DraftSpace
              </span>
              <span className="ml-2 rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                Workspace
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-4">
            <div className="hidden text-right sm:block">
              <div className="text-sm font-semibold text-slate-900">
                {user?.name}
              </div>
              <div className="text-xs text-slate-500">{user?.email}</div>
            </div>
            <button
              type="button"
              onClick={async () => {
                await logout();
                navigate('/');
              }}
              className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {/* Top Action Hero */}
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Your Floor Plans
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Create a new scaled plot with length, breadth, facing, and wall
              widths, or continue editing a saved plan.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <input
              ref={importInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportJson}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <Upload className="h-4 w-4" />
              <span>Import JSON</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPhotoAdvisorOpen(true);
                void aiApi
                  .status()
                  .then(setAiStatus)
                  .catch(() => {});
              }}
              className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-800 transition hover:bg-emerald-100"
            >
              <Camera className="h-4 w-4" />
              <span>Room Photo Advisor</span>
            </button>
            <button
              type="button"
              onClick={() => setAiModalOpen(true)}
              className="flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm font-semibold text-indigo-700 transition hover:bg-indigo-100"
            >
              <Wand2 className="h-4 w-4" />
              <span>AI Prompt Plan</span>
            </button>
            <button
              type="button"
              onClick={() => setWizardOpen(true)}
              className="flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" />
              <span>New Floor Plan</span>
            </button>
          </div>
        </div>

        {/* Search & Filter */}
        <div className="mt-6 flex items-center justify-between gap-4">
          <div className="relative max-w-sm flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search saved plans..."
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>
          <span className="text-xs font-medium text-slate-500">
            {filtered.length} {filtered.length === 1 ? 'plan' : 'plans'}
          </span>
        </div>

        {error && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {/* Projects Grid */}
        {loading ? (
          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white"
              />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="mt-10 flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white py-16 text-center">
            <Compass className="h-10 w-10 text-slate-300" />
            <h3 className="mt-3 text-base font-semibold text-slate-900">
              {search ? 'No matching floor plans' : 'No floor plans yet'}
            </h3>
            <p className="mt-1 max-w-sm text-sm text-slate-500">
              Start by setting your plot length, breadth, unit, facing, and wall
              widths.
            </p>
            <button
              type="button"
              onClick={() => setWizardOpen(true)}
              className="mt-5 flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" />
              <span>Create first floor plan</span>
            </button>
          </div>
        ) : (
          <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((proj) => {
              const cfg = proj.config;
              const areaSqMm = cfg.breadthMm * cfg.lengthMm;
              return (
                <div
                  key={proj.id}
                  className="group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white transition hover:border-blue-300 hover:shadow-sm"
                >
                  <Link
                    to={`/studio/${proj.id}`}
                    className="relative h-44 w-full border-b border-slate-200 bg-slate-50"
                  >
                    <ProjectThumb project={proj} />
                    <span className="absolute right-3 top-3 rounded-full border border-slate-200 bg-white/95 px-2.5 py-0.5 text-[11px] font-semibold capitalize text-slate-700 shadow-2xs">
                      {cfg.facing} facing
                    </span>
                  </Link>

                  <div className="flex flex-1 flex-col justify-between p-4">
                    <div>
                      {renamingId === proj.id ? (
                        <input
                          autoFocus
                          value={renameText}
                          onChange={(e) => setRenameText(e.target.value)}
                          onBlur={() => handleRenameSubmit(proj.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void handleRenameSubmit(proj.id);
                            if (e.key === 'Escape') setRenamingId(null);
                          }}
                          className="w-full rounded border border-blue-500 px-2 py-1 text-sm font-semibold text-slate-900 focus:outline-none"
                        />
                      ) : (
                        <Link
                          to={`/studio/${proj.id}`}
                          className="block truncate text-base font-semibold text-slate-900 hover:text-blue-600"
                        >
                          {proj.name}
                        </Link>
                      )}

                      <div className="font-mono-tabular mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                        <span>
                          {formatLength(cfg.breadthMm, cfg.unit)} ×{' '}
                          {formatLength(cfg.lengthMm, cfg.unit)}
                        </span>
                        <span>·</span>
                        <span>{formatArea(areaSqMm, cfg.unit)}</span>
                      </div>
                    </div>

                    <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                      <Link
                        to={`/studio/${proj.id}`}
                        className="text-xs font-semibold text-blue-600 hover:text-blue-700"
                      >
                        Open in Studio
                      </Link>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          title="Rename"
                          onClick={() => {
                            setRenamingId(proj.id);
                            setRenameText(proj.name);
                          }}
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Duplicate"
                          onClick={() => handleDuplicate(proj.id)}
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Delete"
                          onClick={() => handleDelete(proj.id, proj.name)}
                          className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {wizardOpen && (
        <PlotSetupWizard
          mode="create"
          submitting={creating}
          onClose={() => setWizardOpen(false)}
          onConfirm={handleCreateProject}
        />
      )}

      {aiModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                  <Sparkles className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Prompt-to-Floor-Plan Generator
                  </h2>
                  <p className="text-xs text-slate-500">
                    Generate scaled plot walls, rooms, doors, windows &amp; furniture.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAiModalOpen(false)}
                className="rounded-lg px-2 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-100"
              >
                Close
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              <AiPromptBriefForm
                submitting={creating}
                submitLabel="Generate & Open Studio"
                onCancel={() => setAiModalOpen(false)}
                onSubmit={async (enrichedPrompt, brief) => {
                  setCreating(true);
                  try {
                    let gen = generateFloorPlanFromPrompt(enrichedPrompt);
                    let remoteHints = gen.roomHints ?? [];
                    const status = await aiApi.status().catch(() => null);
                    if (
                      status &&
                      (status.geminiConfigured || status.groqConfigured)
                    ) {
                      try {
                        const remote = await aiApi.generatePlan({
                          prompt: enrichedPrompt,
                          provider: 'auto',
                        });
                        const compiled = compileAiLayoutSpec(
                          remote.spec,
                          enrichedPrompt
                        );
                        gen = compiled;
                        const bMm = compiled.config.breadthMm ?? 9144;
                        const lMm = compiled.config.lengthMm ?? 15240;
                        remoteHints =
                          compiled.roomHints && compiled.roomHints.length > 0
                            ? compiled.roomHints
                            : (remote.spec.rooms ?? []).map((r) => ({
                                x: (Number(r.xRatio) || 0.5) * bMm,
                                y: (Number(r.yRatio) || 0.5) * lMm,
                                name: r.name,
                                type: r.type as import('../types/floorplan.ts').RoomType,
                              }));
                      } catch {
                        // Fallback cleanly to deterministic generator
                      }
                    }

                    const detectedRooms = detectRooms(gen.walls, []);
                    const span = Math.max(
                      gen.config.breadthMm ?? 10000,
                      gen.config.lengthMm ?? 10000
                    );
                    for (const rm of detectedRooms) {
                      let best: (typeof remoteHints)[number] | null = null;
                      let bestD = Infinity;
                      for (const h of remoteHints) {
                        const d = dist(rm.center, { x: h.x, y: h.y });
                        if (d < bestD) {
                          bestD = d;
                          best = h;
                        }
                      }
                      if (best && bestD < span * 0.35) {
                        rm.name = best.name;
                        rm.type = best.type;
                        rm.fill = getRoomFill(best.type);
                      }
                    }

                    const { project } = await projectsApi.create({
                      name: `AI ${brief.bedrooms}BHK ${brief.facing.toUpperCase()} Plan`,
                      config: gen.config as ProjectConfig,
                      walls: gen.walls,
                      openings: gen.openings,
                      rooms: detectedRooms,
                      furniture: gen.furniture,
                    });
                    setAiModalOpen(false);
                    navigate(`/studio/${project.id}`);
                  } catch (err) {
                    setError(
                      err instanceof Error
                        ? err.message
                        : 'Could not generate floor plan.'
                    );
                  } finally {
                    setCreating(false);
                  }
                }}
              />
            </div>
          </div>
        </div>
      )}

      {photoAdvisorOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                  <Camera className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Room Photo Furniture &amp; Vastu Advisor
                  </h2>
                  <p className="text-xs text-slate-500">
                    Upload a room photo + dimensions &amp; compass direction to
                    arrange your existing furniture cleanly.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPhotoAdvisorOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                aria-label="Close Room Photo Advisor"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="border-b border-slate-200 bg-slate-50/80 px-6 py-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-slate-600">Vision:</span>
                  <div className="flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] font-semibold">
                    {(
                      [
                        ['auto', 'Auto (Groq First)'],
                        ['groq', 'Groq Vision'],
                        ['gemini', 'Gemini Vision'],
                      ] as Array<[AiProviderMode, string]>
                    ).map(([id, lbl]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setPhotoProvider(id)}
                        className={`rounded px-2 py-0.5 transition ${
                          photoProvider === id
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
                      aiStatus?.groqConfigured
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    Groq {aiStatus?.groqConfigured ? 'Ready' : 'Off'}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      aiStatus?.geminiConfigured
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    Gemini {aiStatus?.geminiConfigured ? 'Ready' : 'Off'}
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
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setSessionAiKeys({
                      groqKey: groqInput,
                      geminiKey: geminiInput,
                    });
                    const next = await aiApi.status().catch(() => null);
                    if (next) setAiStatus(next);
                    setKeysOpen(false);
                  }}
                  className="mt-2.5 grid gap-2.5 border-t border-slate-200 pt-2.5 sm:grid-cols-3"
                >
                  <input
                    type="password"
                    value={groqInput}
                    onChange={(e) => setGroqInput(e.target.value)}
                    placeholder="Groq API Key (recommended free tier)"
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                  />
                  <input
                    type="password"
                    value={geminiInput}
                    onChange={(e) => setGeminiInput(e.target.value)}
                    placeholder="Gemini API Key (optional fallback)"
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    Apply Session Keys
                  </button>
                </form>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              <RoomPhotoAdvisorPanel
                provider={photoProvider}
                hasCloudKey={Boolean(
                  aiStatus?.groqConfigured || aiStatus?.geminiConfigured
                )}
                onOpenAsNewProject={async (arrangedProj) => {
                  const { project } = await projectsApi.create({
                    name: `${arrangedProj.name} (Photo Layout)`,
                    config: arrangedProj.config,
                    walls: arrangedProj.walls,
                    openings: arrangedProj.openings,
                    rooms: arrangedProj.rooms,
                    furniture: arrangedProj.furniture,
                  });
                  setPhotoAdvisorOpen(false);
                  navigate(`/studio/${project.id}`);
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
