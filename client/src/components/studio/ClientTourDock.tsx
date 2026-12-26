import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { buildClientTourStops } from '../../core/clientTour';
import { useStudioStore } from '../../store/studioStore';

/**
 * Hands-free Auto-Narrated Client Tour mode powered by the browser's
 * built-in Web Speech API (zero API keys, offline-ready for live demos!).
 */
export const ClientTourDock: React.FC<{
  controlledOpen?: boolean;
  onClosePanel?: () => void;
}> = ({ controlledOpen, onClosePanel }) => {
  const { project, triggerTourFocus } = useStudioStore();
  const [internalActive, setInternalActive] = useState(false);
  const isControlled = typeof controlledOpen === 'boolean';
  const active = isControlled ? controlledOpen : internalActive;
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    if (isControlled && controlledOpen) {
      setIndex(0);
      setPlaying(true);
    } else if (isControlled && !controlledOpen) {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      setPlaying(false);
    }
  }, [isControlled, controlledOpen]);

  const stops = useMemo(
    () => (project ? buildClientTourStops(project) : []),
    [project]
  );

  const current = stops[index] ?? null;

  useEffect(() => {
    if (!active || !current) return;
    triggerTourFocus(current.roomId, current.centerMm);

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      if (playing && !muted) {
        const utter = new SpeechSynthesisUtterance(current.narration);
        utter.rate = 0.98;
        utter.lang = 'en-IN';
        utter.onend = () => {
          if (index < stops.length - 1) {
            setIndex((i) => i + 1);
          } else {
            setPlaying(false);
          }
        };
        window.speechSynthesis.speak(utter);
      }
    }
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [active, index, playing, muted, current?.roomId]);

  if (!project || stops.length === 0) return null;
  if (isControlled && !active) return null;

  function startTour() {
    setIndex(0);
    setInternalActive(true);
    setPlaying(true);
  }

  function closeTour() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setPlaying(false);
    if (isControlled) onClosePanel?.();
    else setInternalActive(false);
  }

  return (
    <div
      data-vastu-popover="true"
      onWheel={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      className={
        isControlled
          ? 'fixed left-3 right-3 sm:left-[74px] sm:right-auto bottom-4 z-40 select-text'
          : 'fixed left-[334px] bottom-4 z-40 select-text'
      }
    >
      {!active ? (
        <button
          type="button"
          onClick={startTour}
          title="Start Auto-Narrated Client Tour (uses free browser voiceover)"
          className="inline-flex items-center gap-1 rounded-full border border-white bg-violet-700 px-2.5 py-1 text-[10.5px] font-bold text-white shadow-md hover:bg-violet-800 hover:scale-105 transition-transform cursor-pointer"
        >
          <Play className="h-3 w-3 fill-white" />
          <span>Client Tour</span>
        </button>
      ) : (
        current && (
          <div className="w-full sm:w-[340px] rounded-2xl border-2 border-violet-300 bg-white p-3.5 shadow-2xl text-slate-900">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-violet-800">
                  Client Tour · Stop {index + 1} of {stops.length}
                </div>
                <div className="text-sm font-extrabold text-slate-950">
                  {current.roomName}
                </div>
              </div>
              <button
                type="button"
                onClick={closeTour}
                className="rounded-md p-1 text-slate-700 hover:bg-slate-200 cursor-pointer"
                aria-label="Close Client Tour"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-2 flex flex-wrap gap-1.5 text-[10.5px] font-bold">
              <span className="rounded-full border border-slate-300 bg-slate-100 px-2 py-0.5 text-slate-900">
                {current.widthM.toFixed(1)}×{current.lengthM.toFixed(1)} m ({current.areaSqM.toFixed(1)} m²)
              </span>
              <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-amber-950">
                {current.compassZone} · Vastu {current.vastuScore}/100
              </span>
              <span className="rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-emerald-950">
                Est. {current.estCostLabel}
              </span>
            </div>

            <p className="mt-2 text-xs font-medium leading-relaxed text-slate-800">
              {current.narration}
            </p>

            <div className="mt-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={index === 0}
                  onClick={() => setIndex((i) => Math.max(0, i - 1))}
                  className="rounded-lg border border-slate-300 p-1.5 text-slate-800 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                  aria-label="Previous room"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setPlaying((p) => !p)}
                  className="inline-flex items-center gap-1 rounded-lg bg-violet-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-violet-800 cursor-pointer"
                >
                  {playing ? (
                    <>
                      <Pause className="h-3.5 w-3.5" /> Pause
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5 fill-white" /> Resume
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={index >= stops.length - 1}
                  onClick={() =>
                    setIndex((i) => Math.min(stops.length - 1, i + 1))
                  }
                  className="rounded-lg border border-slate-300 p-1.5 text-slate-800 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                  aria-label="Next room"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                className="rounded-lg border border-slate-300 p-1.5 text-slate-800 hover:bg-slate-100 cursor-pointer"
                title={muted ? 'Unmute voiceover' : 'Mute voiceover'}
              >
                {muted ? (
                  <VolumeX className="h-4 w-4 text-rose-700" />
                ) : (
                  <Volume2 className="h-4 w-4 text-violet-700" />
                )}
              </button>
            </div>
          </div>
        )
      )}
    </div>
  );
};
