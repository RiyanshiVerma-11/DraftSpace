import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  Loader2,
  MessageCircle,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  aiApi,
  type VastuChatFixItem,
  type VastuChatGoodItem,
} from '../../api/client';
import {
  buildRoomVastuReport,
  type VastuLanguage,
} from '../../core/vastuRules';
import { applyDeterministicVastuFixesOnCopy } from '../../core/vastuAutoFix';
import { useStudioStore } from '../../store/studioStore';
import { VastuCompareModal } from './VastuCompareModal';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  summary?: string;
  good?: VastuChatGoodItem[];
  needsFix?: VastuChatFixItem[];
  quickTip?: string;
  referencedRooms?: string[];
  provider?: string;
}

/**
 * Renders **bold** markers cleanly into <strong> elements so raw double-stars
 * never appear in older saved messages or plain-text replies.
 */
function renderInlineBold(raw: string): React.ReactNode {
  const parts = raw.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-bold text-slate-950">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function getChatKey(projectId: string): string {
  return `draftspace_vastu_chat_${projectId}`;
}

function loadChat(projectId: string): ChatMessage[] {
  try {
    const raw = localStorage.getItem(getChatKey(projectId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export const VastuChatbotWidget: React.FC = () => {
  const { project, selectRoom, applyVastuFixes } = useStudioStore();
  const [open, setOpen] = useState(false);
  const [lang, setLang] = useState<VastuLanguage>('hinglish');
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const [appliedBanner, setAppliedBanner] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const houseFixPreview = useMemo(
    () => (project ? applyDeterministicVastuFixesOnCopy(project) : null),
    [project]
  );

  useEffect(() => {
    if (!project) return;
    setMessages(loadChat(project.id));
  }, [project?.id]);

  useEffect(() => {
    if (!project) return;
    try {
      localStorage.setItem(getChatKey(project.id), JSON.stringify(messages));
    } catch {
      // Ignore quota errors
    }
  }, [project?.id, messages]);

  useEffect(() => {
    if (open) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, open]);

  const houseContext = useMemo(() => {
    if (!project) return {};
    return {
      projectName: project.name,
      plotFacing: `${project.config.facing}-facing`,
      orientationMode: project.config.orientationMode,
      rooms: project.rooms.map((r) => {
        const rep = buildRoomVastuReport(r, project);
        return {
          name: r.name,
          type: r.type,
          compassZone: rep.compassZone,
          depthZone: rep.depthZone,
          score: rep.score,
          doorWalls: rep.doorWalls,
          furniture: rep.furnitureSummary,
        };
      }),
    };
  }, [project]);

  if (!project) return null;

  const firstBedroom =
    project.rooms.find((r) => r.type === 'bedroom')?.name ?? 'Bedroom';
  const firstBath =
    project.rooms.find((r) => r.type === 'bathroom')?.name ?? 'Bathroom';

  const quickPrompts =
    lang === 'hinglish'
      ? [
          `${firstBedroom} mein bed aur wardrobe kahan rakhun?`,
          `${firstBath} mein WC facing kis side ho?`,
          'Staircase aur Mandir ki best jagah?',
          'Mere ghar mein kya sahi / galat hai?',
        ]
      : [
          `Bed & wardrobe placement in ${firstBedroom}?`,
          `Which side should WC face in ${firstBath}?`,
          'Best spot for staircase & Mandir?',
          'What is right vs wrong in my plan?',
        ];

  async function sendMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed || loading || !project) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setLoading(true);

    try {
      const resp = await aiApi.chatVastu({
        message: trimmed,
        history: nextHistory.slice(-8).map((m) => ({
          role: m.role,
          text: m.summary || m.text,
        })),
        houseContext,
        language: lang,
        provider: 'auto',
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: resp.reply,
          summary: resp.summary,
          good: resp.good,
          needsFix: resp.needsFix,
          quickTip: resp.quickTip,
          referencedRooms: resp.referencedRooms,
          provider: resp.usedProvider,
        },
      ]);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to reach AI Vastu Guru.';
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          text:
            msg === 'NO_API_KEY_CONFIGURED'
              ? 'No AI API key configured. Please add a Gemini or Groq key in AI Settings.'
              : `Error: ${msg}`,
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  function focusRoomByName(name: string) {
    if (!project) return;
    const match = project.rooms.find(
      (r) => r.name.toLowerCase() === name.toLowerCase()
    );
    if (match) {
      selectRoom(match.id);
    }
  }

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          title="Ask Vastu Guru Chat (knows your entire floor plan)"
          aria-label="Open Vastu Guru Chatbot"
          className="fixed right-5 bottom-5 z-50 flex h-12 w-12 items-center justify-center rounded-full bg-orange-700 text-white shadow-xl border-2 border-white hover:bg-orange-800 hover:scale-105 transition-transform cursor-pointer"
        >
          <MessageCircle className="h-5.5 w-5.5" />
        </button>
      )}

      {open && (
        <div
          data-vastu-popover="true"
          onWheel={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onCopy={(e) => e.stopPropagation()}
          className="fixed right-4 bottom-4 z-50 flex h-[470px] max-h-[80vh] w-[356px] max-w-[calc(100vw-20px)] flex-col overflow-hidden rounded-2xl border-2 border-slate-300 bg-white shadow-2xl select-text text-slate-900"
        >
          {/* Compact Header */}
          <div className="flex items-center justify-between border-b border-slate-200 bg-amber-50 px-3 py-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-orange-700 text-white">
                <Compass className="h-4 w-4" />
              </div>
              <div className="min-w-0 leading-tight">
                <div className="truncate text-xs font-bold text-slate-950">
                  Vastu Guru Chat
                </div>
                <div className="truncate text-[10px] font-semibold text-slate-700">
                  {project.config.facing.toUpperCase()}-Facing · {project.rooms.length} Rooms
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() =>
                  setLang((prev) => (prev === 'hinglish' ? 'en' : 'hinglish'))
                }
                className="rounded-md border border-slate-400 bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-900 hover:bg-slate-100 cursor-pointer"
                title="Toggle Hinglish / English"
              >
                {lang === 'hinglish' ? 'EN' : 'Hinglish'}
              </button>
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMessages([])}
                  className="rounded-md p-1 text-slate-600 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                  title="Clear chat"
                  aria-label="Clear chat"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-md p-1 text-slate-700 hover:bg-slate-200 cursor-pointer"
                aria-label="Close Vastu Guru Chat"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto overscroll-contain space-y-2 bg-slate-50 p-2.5">
            {messages.length === 0 && (
              <div className="space-y-1.5">
                <div className="rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-2 text-[11px] font-medium text-slate-900 leading-snug">
                  {lang === 'hinglish'
                    ? 'Namaste! Aapke current floor plan se seedha poochhein — kya sahi hai, kya galat, aur exact fix:'
                    : 'Namaste! Ask directly about your plan — what is right, what is wrong, and how to fix it:'}
                </div>
                <div className="space-y-1">
                  {quickPrompts.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => sendMessage(q)}
                      className="block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-left text-[11px] font-medium text-slate-900 hover:border-orange-500 hover:bg-orange-50 cursor-pointer transition-colors"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m) => {
              const hasStructured =
                m.role === 'assistant' &&
                ((m.good && m.good.length > 0) ||
                  (m.needsFix && m.needsFix.length > 0));

              return (
                <div
                  key={m.id}
                  className={`flex flex-col ${
                    m.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  {m.role === 'user' ? (
                    <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-orange-700 px-2.5 py-1.5 text-[11px] font-medium text-white leading-snug">
                      {m.text}
                    </div>
                  ) : hasStructured ? (
                    <div className="w-full space-y-1.5 rounded-xl border border-slate-300 bg-white p-2 text-[11px] shadow-xs">
                      {m.summary && (
                        <p className="font-semibold text-slate-950 leading-snug">
                          {renderInlineBold(m.summary)}
                        </p>
                      )}

                      {/* ✓ Already Right */}
                      {m.good && m.good.length > 0 && (
                        <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-1.5 space-y-1">
                          <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-emerald-900">
                            <CheckCircle2 className="h-3 w-3 shrink-0" />
                            <span>
                              {lang === 'hinglish' ? 'Sahi Hai' : 'Already Right'}
                            </span>
                          </div>
                          {m.good.map((g, i) => (
                            <div
                              key={i}
                              className="leading-snug text-slate-900"
                            >
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="font-bold text-emerald-950">
                                  {g.item}
                                </span>
                                {g.zone && (
                                  <span className="rounded bg-emerald-200/80 px-1 py-px text-[9.5px] font-bold text-emerald-950">
                                    Zone: {g.zone}
                                  </span>
                                )}
                                {g.facing && (
                                  <span className="rounded bg-sky-100 px-1 py-px text-[9.5px] font-bold text-sky-950">
                                    Face: {g.facing}
                                  </span>
                                )}
                              </div>
                              <div className="text-[10.5px] text-slate-800">
                                {g.note}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* ⚠ Needs Fix */}
                      {m.needsFix && m.needsFix.length > 0 && (
                        <div className="rounded-lg border border-rose-300 bg-rose-50 p-1.5 space-y-1.5">
                          <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-rose-900">
                            <AlertTriangle className="h-3 w-3 shrink-0" />
                            <span>
                              {lang === 'hinglish'
                                ? 'Badlein / Fix Karein'
                                : 'Needs Fix'}
                            </span>
                          </div>
                          {m.needsFix.map((n, i) => (
                            <div
                              key={i}
                              className="border-t border-rose-200/80 first:border-t-0 first:pt-0 pt-1 leading-snug text-slate-900"
                            >
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="font-bold text-rose-950">
                                  {n.item}
                                </span>
                                {n.zone && (
                                  <span className="rounded bg-rose-200/80 px-1 py-px text-[9.5px] font-bold text-rose-950">
                                    Zone: {n.zone}
                                  </span>
                                )}
                                {n.facing && (
                                  <span className="rounded bg-amber-200/80 px-1 py-px text-[9.5px] font-bold text-amber-950">
                                    Face: {n.facing}
                                  </span>
                                )}
                              </div>
                              <div className="text-[10.5px] text-slate-800">
                                {n.issue}
                              </div>
                              <div className="mt-0.5 text-[10.5px] font-semibold text-emerald-950">
                                Fix: {n.fix}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {m.quickTip && (
                        <div className="rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-[10.5px] font-medium text-amber-950">
                          <strong className="font-bold">Tip:</strong>{' '}
                          {renderInlineBold(m.quickTip)}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="max-w-[94%] whitespace-pre-wrap rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-[11px] font-medium text-slate-900 leading-snug shadow-xs">
                      {renderInlineBold(m.text)}
                    </div>
                  )}

                  {m.role === 'assistant' &&
                    m.referencedRooms &&
                    m.referencedRooms.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {m.referencedRooms.map((rn) => (
                          <button
                            key={rn}
                            type="button"
                            onClick={() => focusRoomByName(rn)}
                            className="rounded-full border border-amber-400 bg-amber-100 px-1.5 py-px text-[9.5px] font-bold text-amber-950 hover:bg-amber-200 cursor-pointer"
                            title={`Select ${rn} on plan`}
                          >
                            {rn}
                          </button>
                        ))}
                      </div>
                    )}
                </div>
              );
            })}

            {loading && (
              <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-800">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-orange-700" />
                {lang === 'hinglish'
                  ? 'Plan check ho raha hai...'
                  : 'Checking your plan...'}
              </div>
            )}
            <div ref={endRef} />
          </div>

          {/* Compact Input */}
          {appliedBanner && (
            <div className="border-t border-emerald-300 bg-emerald-100 px-2.5 py-1.5 text-[10.5px] font-semibold text-emerald-950">
              {appliedBanner}
            </div>
          )}
          {houseFixPreview && houseFixPreview.changes.length > 0 && (
            <div className="flex items-center justify-between gap-1.5 border-t border-emerald-200 bg-emerald-50 px-2.5 py-1.5">
              <span className="text-[10px] font-bold text-emerald-950 truncate">
                {houseFixPreview.changes.length}{' '}
                {lang === 'hinglish' ? 'Vastu fix ready' : 'Vastu fix(es) ready'}
              </span>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setCompareOpen(true)}
                  className="rounded border border-emerald-500 bg-white px-2 py-0.5 text-[10px] font-bold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                >
                  Compare
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const res = applyVastuFixes();
                    if (res && res.changes.length > 0) {
                      setAppliedBanner(
                        lang === 'hinglish'
                          ? `✓ ${res.changes.length} fix plan par apply ho gaye (Score ${res.afterScore}/100 · Ctrl+Z Undo)`
                          : `✓ Applied ${res.changes.length} fix(es) to plan (Score ${res.afterScore}/100 · Ctrl+Z Undo)`
                      );
                    }
                  }}
                  className="rounded bg-emerald-700 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-emerald-800 cursor-pointer"
                >
                  {lang === 'hinglish' ? 'Apply to Plan' : 'Apply to Plan'}
                </button>
              </div>
            </div>
          )}
          {compareOpen && (
            <VastuCompareModal
              originalProject={project}
              onApplied={(cnt, sc) =>
                setAppliedBanner(
                  lang === 'hinglish'
                    ? `✓ ${cnt} fix plan par apply ho gaye (Score ${sc}/100 · Ctrl+Z Undo)`
                    : `✓ Applied ${cnt} fix(es) to plan (Score ${sc}/100 · Ctrl+Z Undo)`
                )
              }
              onClose={() => setCompareOpen(false)}
            />
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(input);
            }}
            className="flex items-center gap-1.5 border-t border-slate-200 bg-white p-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                lang === 'hinglish'
                  ? 'Poocho: Bed, WC, Mandir...'
                  : 'Ask: Bed, WC, Mandir...'
              }
              className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-900 placeholder:text-slate-500 focus:border-orange-500 focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-orange-700 text-white hover:bg-orange-800 disabled:opacity-50 cursor-pointer"
              aria-label="Send message"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      )}
    </>
  );
};
