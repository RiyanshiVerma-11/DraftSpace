import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Compass,
  Loader2,
  MessageCircle,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { aiApi } from '../../api/client';
import {
  buildRoomVastuReport,
  type VastuLanguage,
} from '../../core/vastuRules';
import { useStudioStore } from '../../store/studioStore';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  referencedRooms?: string[];
  provider?: string;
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
  const { project, selectRoom } = useStudioStore();
  const [open, setOpen] = useState(false);
  const [lang, setLang] = useState<VastuLanguage>('hinglish');
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const endRef = useRef<HTMLDivElement | null>(null);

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

  const firstBedroom = project.rooms.find((r) => r.type === 'bedroom')?.name ?? 'Bedroom';
  const firstBath = project.rooms.find((r) => r.type === 'bathroom')?.name ?? 'Bathroom';

  const quickPrompts =
    lang === 'hinglish'
      ? [
          `${firstBedroom} mein bed aur wardrobe kahan rakhun?`,
          `${firstBath} mein baithte waqt kis side face hona chahiye?`,
          'Staircase aur Puja Mandir ke liye best jagah?',
          'Mere ghar mein sabse bada Vastu issue kya hai?',
        ]
      : [
          `Where should I place bed and wardrobe in ${firstBedroom}?`,
          `Which direction should I face while seated in ${firstBath}?`,
          'Best spot for staircase and Puja Mandir?',
          'What is the biggest Vastu issue in my plan?',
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
          text: m.text,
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
      {/* Floating Chat Trigger */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          title="Ask Vastu Guru Chat (knows your entire floor plan)"
          aria-label="Open Vastu Guru Chatbot"
          className="fixed right-5 bottom-5 z-50 flex h-13 w-13 items-center justify-center rounded-full bg-orange-700 text-white shadow-xl border-2 border-white hover:bg-orange-800 hover:scale-105 transition-transform cursor-pointer"
        >
          <MessageCircle className="h-6 w-6" />
        </button>
      )}

      {/* Chat Drawer */}
      {open && (
        <div
          data-vastu-popover="true"
          onWheel={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onCopy={(e) => e.stopPropagation()}
          className="fixed right-5 bottom-5 z-50 flex h-[500px] max-h-[82vh] w-[370px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-2xl border-2 border-slate-300 bg-white shadow-2xl select-text text-slate-900"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-200 bg-amber-50 px-3.5 py-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-orange-700 text-white">
                <Compass className="h-4.5 w-4.5" />
              </div>
              <div className="min-w-0">
                <div className="truncate text-xs font-bold text-slate-950">
                  Vastu Guru Chat
                </div>
                <div className="truncate text-[11px] font-medium text-slate-700">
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
                className="rounded-md border border-slate-400 bg-white px-2 py-1 text-[11px] font-bold text-slate-900 hover:bg-slate-100 cursor-pointer"
                title="Toggle Hinglish / English"
              >
                {lang === 'hinglish' ? 'EN' : 'Hinglish'}
              </button>
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMessages([])}
                  className="rounded-md p-1.5 text-slate-600 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                  title="Clear chat"
                  aria-label="Clear chat"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-md p-1.5 text-slate-700 hover:bg-slate-200 cursor-pointer"
                aria-label="Close Vastu Guru Chat"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto overscroll-contain space-y-2.5 bg-slate-50/70 p-3">
            {messages.length === 0 && (
              <div className="space-y-2">
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-medium text-slate-900 leading-relaxed">
                  {lang === 'hinglish'
                    ? 'Namaste! Main aapke current floor plan ko jaanta hoon. Kisi bhi room, bed, wardrobe, WC facing, staircase ya Mandir ke baare mein seedha pooch sakte hain:'
                    : 'Namaste! I can see your entire current floor plan. Ask me directly about any room, bed, wardrobe, WC seating direction, staircase, or Puja Mandir:'}
                </div>
                <div className="space-y-1.5">
                  {quickPrompts.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => sendMessage(q)}
                      className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-left text-xs font-medium text-slate-900 hover:border-orange-400 hover:bg-orange-50 cursor-pointer transition-colors"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${
                  m.role === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                <div
                  className={`max-w-[88%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-xs leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-orange-700 text-white font-medium'
                      : 'border border-slate-300 bg-white text-slate-900 font-medium shadow-xs'
                  }`}
                >
                  {m.text}
                </div>
                {m.role === 'assistant' &&
                  m.referencedRooms &&
                  m.referencedRooms.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {m.referencedRooms.map((rn) => (
                        <button
                          key={rn}
                          type="button"
                          onClick={() => focusRoomByName(rn)}
                          className="rounded-full border border-amber-400 bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-950 hover:bg-amber-200 cursor-pointer"
                          title={`Select ${rn} on plan`}
                        >
                          Select {rn}
                        </button>
                      ))}
                    </div>
                  )}
              </div>
            ))}

            {loading && (
              <div className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-orange-700" />
                {lang === 'hinglish'
                  ? 'Vastu Guru soch rahe hain...'
                  : 'Checking your floor plan...'}
              </div>
            )}
            <div ref={endRef} />
          </div>

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(input);
            }}
            className="flex items-center gap-2 border-t border-slate-200 bg-white p-2.5"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                lang === 'hinglish'
                  ? 'Poocho: Room 3 mein bed kahan rakhun?'
                  : 'Ask: Where should bed go in Room 3?'
              }
              className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900 placeholder:text-slate-500 focus:border-orange-500 focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-700 text-white hover:bg-orange-800 disabled:opacity-50 cursor-pointer"
              aria-label="Send message"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
};
