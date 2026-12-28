import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, Download, Loader2, Sparkles, Upload, X } from 'lucide-react';
import { aiApi } from '../../api/client';
import { useStudioStore } from '../../store/studioStore';
import { compressPhotoToDataUrl } from './RoomPhotoAdvisorPanel';

const STYLE_PRESETS = [
  'Indian Modern',
  'Luxury Minimalist',
  'Japandi',
  'Warm Contemporary',
];

function captureVisible3DCanvas(): string | null {
  const canvases = Array.from(document.querySelectorAll('canvas'));
  // Prefer the Three.js WebGL canvas if present, otherwise capture the largest canvas
  for (const c of canvases) {
    try {
      const gl = c.getContext('webgl2') || c.getContext('webgl');
      if (gl && c.width > 120 && c.height > 120) {
        return c.toDataURL('image/png');
      }
    } catch {
      // Ignore context check error
    }
  }
  const largest = canvases.sort(
    (a, b) => b.width * b.height - a.width * a.height
  )[0];
  try {
    return largest ? largest.toDataURL('image/png') : null;
  } catch {
    return null;
  }
}

export const AiRenderDock: React.FC<{
  controlledOpen?: boolean;
  onClosePanel?: () => void;
}> = ({ controlledOpen, onClosePanel }) => {
  const { project } = useStudioStore();
  const [internalOpen, setInternalOpen] = useState(false);
  const isControlled = typeof controlledOpen === 'boolean';
  const open = isControlled ? controlledOpen : internalOpen;
  const [beforeImg, setBeforeImg] = useState<string | null>(null);
  const [afterImg, setAfterImg] = useState<string | null>(null);
  const [style, setStyle] = useState<string>(STYLE_PRESETS[0]);
  const [splitPct, setSplitPct] = useState<number>(50);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  const handleImageFile = async (file: File) => {
    setError(null);
    setAfterImg(null);
    try {
      const compressed = await compressPhotoToDataUrl(file);
      setBeforeImg(compressed.dataUrl);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not load uploaded image.'
      );
    }
  };

  React.useEffect(() => {
    if (isControlled && controlledOpen) {
      setError(null);
      setAfterImg(null);
      setBeforeImg(captureVisible3DCanvas());
    }
  }, [isControlled, controlledOpen]);

  if (!project) return null;
  if (isControlled && !open) return null;

  function openAndCapture() {
    setError(null);
    setAfterImg(null);
    setBeforeImg(captureVisible3DCanvas());
    setInternalOpen(true);
  }

  function closeModal() {
    if (isControlled) onClosePanel?.();
    else setInternalOpen(false);
  }

  async function handleGenerate() {
    const snap = beforeImg || captureVisible3DCanvas();
    if (!snap) {
      setError('No visible 3D or 2D canvas found. Switch to 3D or Split view first.');
      return;
    }
    setBeforeImg(snap);
    setLoading(true);
    setError(null);
    try {
      const res = await aiApi.renderRoom({
        imageDataUrl: snap,
        stylePreset: style,
        roomName: project?.name,
      });
      setAfterImg(res.imageDataUrl);
      setSplitPct(50);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'AI Photoreal Render failed. Check your Gemini key quota.'
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      {!isControlled && (
        <button
          type="button"
          onClick={openAndCapture}
          title="Turn current 3D view into a photorealistic AI render with Before/After slider"
          className="fixed left-[430px] bottom-4 z-40 inline-flex items-center gap-1 rounded-full border border-white bg-amber-600 px-2.5 py-1 text-[10.5px] font-bold text-white shadow-md hover:bg-amber-700 hover:scale-105 transition-transform cursor-pointer"
        >
          <Camera className="h-3 w-3" />
          <span>AI Render</span>
        </button>
      )}

      {open &&
        createPortal(
          <div
            data-vastu-popover="true"
            onWheel={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/75 p-4 backdrop-blur-xs select-text"
          >
            <div className="w-full max-w-4xl overflow-hidden rounded-2xl border-2 border-slate-300 bg-white shadow-2xl text-slate-900">
              {/* Header */}
              <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-950">
                    AI Photorealistic Interior Render (Before / After)
                  </h2>
                  <p className="text-xs font-medium text-slate-600">
                    Captures your current viewport and transforms it into a styled photo while keeping the layout intact.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closeModal}
                  className="rounded-lg p-1.5 text-slate-700 hover:bg-slate-200 cursor-pointer"
                  aria-label="Close AI Render modal"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Preview / Before-After Slider */}
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const f = Array.from(e.dataTransfer.files).find((x) =>
                    x.type.startsWith('image/')
                  );
                  if (f) void handleImageFile(f);
                }}
                className="relative h-[420px] w-full bg-slate-950 flex items-center justify-center overflow-hidden"
              >
                {!beforeImg ? (
                  <p className="text-xs font-medium text-slate-300">
                    Switch to 3D or Split view, then click Recapture Snapshot.
                  </p>
                ) : afterImg ? (
                  <>
                    {/* AFTER (AI) */}
                    <img
                      src={afterImg}
                      alt="AI Photoreal Render"
                      className="absolute inset-0 h-full w-full object-contain"
                    />
                    {/* BEFORE (3D) clipped */}
                    <div
                      className="absolute inset-0 overflow-hidden"
                      style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
                    >
                      <img
                        src={beforeImg}
                        alt="Original 3D Viewport"
                        className="h-full w-full object-contain"
                      />
                    </div>
                    {/* Divider line */}
                    <div
                      className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-white shadow-lg"
                      style={{ left: `${splitPct}%` }}
                    />
                    <span className="absolute top-3 left-3 rounded-full bg-slate-900/80 px-2.5 py-1 text-[11px] font-bold text-white">
                      BEFORE (3D)
                    </span>
                    <span className="absolute top-3 right-3 rounded-full bg-amber-600/95 px-2.5 py-1 text-[11px] font-bold text-white">
                      AFTER ({style})
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={splitPct}
                      onChange={(e) => setSplitPct(Number(e.target.value))}
                      aria-label="Before and after split slider"
                      className="absolute bottom-4 left-1/2 w-2/3 -translate-x-1/2 accent-amber-500 cursor-ew-resize"
                    />
                  </>
                ) : (
                  <img
                    src={beforeImg}
                    alt="Captured 3D Viewport"
                    className="h-full w-full object-contain"
                  />
                )}
              </div>

              {/* Controls */}
              <div className="space-y-2.5 border-t border-slate-200 bg-white px-4 py-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-bold text-slate-700 mr-1">
                    Style:
                  </span>
                  {STYLE_PRESETS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setStyle(s)}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-bold cursor-pointer ${
                        style === s
                          ? 'border-amber-700 bg-amber-600 text-white'
                          : 'border-slate-300 bg-slate-50 text-slate-800 hover:bg-slate-200'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>

                {error && (
                  <div className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-900">
                    {error}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setBeforeImg(captureVisible3DCanvas())}
                      className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100 cursor-pointer"
                    >
                      Recapture View
                    </button>
                    <input
                      ref={uploadInputRef}
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (f) void handleImageFile(f);
                      }}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => uploadInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100 cursor-pointer"
                    >
                      <Upload className="h-3.5 w-3.5 text-amber-600" />
                      Upload Room Image
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    {afterImg && (
                      <a
                        href={afterImg}
                        download={`draftspace-${style.toLowerCase().replace(/\s+/g, '-')}.png`}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-600 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download PNG
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={handleGenerate}
                      disabled={loading}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-60 cursor-pointer"
                    >
                      {loading ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Rendering...
                        </>
                      ) : (
                        <>
                          <Sparkles className="h-4 w-4" />
                          Generate Photoreal Render
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
