import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  Box,
  Calculator,
  Compass,
  FileCode2,
  FileImage,
  FileJson,
  FileSpreadsheet,
  FileText,
  Footprints,
  Link2,
  PencilRuler,
  Sparkles,
  Sun,
} from 'lucide-react';
import { Navbar, BrandMark } from '../components/layout/Navbar.tsx';
import { LiveScaledPreview } from '../components/preview/LiveScaledPreview.tsx';
import {
  fromMm,
  getDefaultConfigForUnit,
  roundForUnit,
  toMm,
} from '../core/units.ts';
import type {
  FacingDirection,
  PlotShapeType,
  ProjectConfig,
  UnitType,
} from '../types/floorplan.ts';
import { useAuthStore } from '../store/authStore.ts';

const UNITS: UnitType[] = ['ft', 'in', 'cm', 'm', 'mm'];
const FACINGS: FacingDirection[] = ['east', 'north', 'west', 'south'];

export const LandingPage: React.FC = () => {
  const { user, loginDemo } = useAuthStore();
  const navigate = useNavigate();

  const [previewConfig, setPreviewConfig] = useState<ProjectConfig>(() =>
    getDefaultConfigForUnit('ft')
  );
  const [demoLoading, setDemoLoading] = useState(false);

  const handleUnitSwitch = (unit: UnitType) => {
    setPreviewConfig((prev) => ({
      ...prev,
      unit,
    }));
  };

  const handleFacingSwitch = (facing: FacingDirection) => {
    setPreviewConfig((prev) => ({
      ...prev,
      facing,
    }));
  };

  const handleShapeSwitch = (plotShape: PlotShapeType) => {
    setPreviewConfig((prev) => ({
      ...prev,
      plotShape,
    }));
  };

  const handleTryDemo = async () => {
    if (user) {
      navigate('/dashboard');
      return;
    }
    setDemoLoading(true);
    try {
      await loginDemo();
      navigate('/dashboard');
    } finally {
      setDemoLoading(false);
    }
  };

  const displayBreadth = roundForUnit(
    fromMm(previewConfig.breadthMm, previewConfig.unit),
    previewConfig.unit
  );
  const displayLength = roundForUnit(
    fromMm(previewConfig.lengthMm, previewConfig.unit),
    previewConfig.unit
  );

  return (
    <div className="min-h-screen bg-[#F5F2EB] text-[#161616]">
      <Navbar />

      {/* Full-Width Editorial Drafting-Board Hero */}
      <section className="relative overflow-hidden border-b border-[#161616]/12">
        {/* Custom aesthetic background image with graceful limestone surface fallback */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[#F5F2EB]"
        >
          <img
            src="/hero-bg.jpg"
            alt=""
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
            className="h-full w-full object-cover object-right select-none"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(245, 242, 235, 0.58) 0%, rgba(245, 242, 235, 0.88) 70%, #F5F2EB 100%)',
            }}
          />
        </div>

        {/* Subtle desktop left & right millimeter ruler ticks (#85827A at 25% opacity) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-6 left-3 hidden w-5 opacity-25 xl:block"
        >
          <svg viewBox="0 0 20 800" className="h-full w-full">
            {Array.from({ length: 41 }, (_, i) => {
              const y = i * 20;
              const major = i % 5 === 0;
              return (
                <line
                  key={i}
                  x1="0"
                  y1={y}
                  x2={major ? 14 : 7}
                  y2={y}
                  stroke="#85827A"
                  strokeWidth={major ? 1.1 : 0.75}
                />
              );
            })}
          </svg>
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-6 right-3 hidden w-5 opacity-25 xl:block"
        >
          <svg viewBox="0 0 20 800" className="h-full w-full">
            {Array.from({ length: 41 }, (_, i) => {
              const y = i * 20;
              const major = i % 5 === 0;
              return (
                <line
                  key={i}
                  x1={major ? 6 : 13}
                  y1={y}
                  x2="20"
                  y2={y}
                  stroke="#85827A"
                  strokeWidth={major ? 1.1 : 0.75}
                />
              );
            })}
          </svg>
        </div>

        <div className="relative mx-auto max-w-7xl px-4 pb-10 pt-6 sm:px-6 lg:px-8 lg:pb-14 lg:pt-8">
          {/* Tighter Above-the-Fold Editorial Copy */}
          <div className="mx-auto max-w-3xl text-center">
            <div className="inline-flex items-center gap-3 text-[10.5px] font-medium tracking-[0.14em] text-[#4A4945] uppercase">
              <span className="hidden h-px w-8 bg-[#161616]/20 sm:block" />
              <span className="font-mono-tabular">
                2D CAD · Real-Time 3D Walkthrough · Vastu, MEP &amp; BOQ · AI Studio
              </span>
              <span className="hidden h-px w-8 bg-[#161616]/20 sm:block" />
            </div>

            <h1 className="font-serif mt-3 text-[clamp(2.35rem,4.4vw,4.15rem)] leading-[1.03] tracking-[-0.02em] text-[#161616]">
              Precision floor plans from plot dimensions to{' '}
              <em className="italic text-[#C8553D]">walkable 3D</em>.
            </h1>

            <p className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed text-[#4A4945] sm:text-base">
              Lock in exact millimeter math, inward boundary walls, solar paths,
              and 1.65 m Three.js walkthroughs—then audit ergonomics, live ₹/$ BOQ
              costs, or generate entire layouts with Gemini, Groq, and offline
              architectural intelligence.
            </p>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <Link
                to={user ? '/dashboard' : '/signup'}
                className="group inline-flex items-center gap-2 rounded-sm bg-[#161616] px-5 py-2.5 text-sm font-medium text-[#FAF9F6] shadow-xs transition hover:bg-[#2a2927] active:scale-[0.99]"
              >
                <span>{user ? 'Open Workspace' : 'Launch Studio'}</span>
                <ArrowRight
                  className="h-4 w-4 text-[#C8553D] transition-transform group-hover:translate-x-0.5"
                  strokeWidth={1.5}
                />
              </Link>
              <button
                type="button"
                disabled={demoLoading}
                onClick={handleTryDemo}
                className="inline-flex items-center gap-2 rounded-sm border border-[#161616]/20 bg-white/85 px-5 py-2.5 text-sm font-medium text-[#161616] backdrop-blur-xs transition hover:border-[#C8553D] hover:bg-white active:scale-[0.99] disabled:opacity-60"
              >
                <span>
                  {demoLoading ? 'Opening demo...' : 'Open 30×40 Starter Plan'}
                </span>
              </button>
            </div>
          </div>

          {/* Slimmed Sheet A-101 Drafting Sheet for Immediate Above-the-Fold Preview */}
          <div className="mx-auto mt-6 max-w-6xl border border-[#161616]/12 bg-white shadow-[0_24px_60px_-15px_rgba(22,22,22,0.08)]">
            {/* Compact Title Block Control Strip */}
            <div className="flex flex-col justify-between gap-2 border-b border-[#161616]/12 bg-[#FAF8F3] px-4 py-2 lg:flex-row lg:items-center lg:px-5">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-[#C8553D]" />
                <span className="font-mono-tabular text-[11px] font-semibold tracking-wider text-[#161616] uppercase">
                  Sheet A-101 · Live Parametric Plot Scale
                </span>
              </div>

              {/* Compact Controls: Units, Facing, Shape */}
              <div className="flex flex-wrap items-center gap-1.5">
                <div
                  className="inline-flex border border-[#161616]/12 bg-white p-0.5"
                  role="group"
                  aria-label="Measurement Unit"
                >
                  {UNITS.map((u) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() => handleUnitSwitch(u)}
                      className={`font-mono-tabular px-2 py-0.5 text-[11.5px] font-medium transition ${
                        previewConfig.unit === u
                          ? 'bg-[#C8553D] text-white'
                          : 'text-[#4A4945] hover:text-[#161616]'
                      }`}
                    >
                      {u}
                    </button>
                  ))}
                </div>

                <div
                  className="inline-flex border border-[#161616]/12 bg-white p-0.5"
                  role="group"
                  aria-label="Plot Facing Direction"
                >
                  {FACINGS.map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => handleFacingSwitch(f)}
                      className={`font-mono-tabular px-2 py-0.5 text-[11.5px] font-medium transition ${
                        previewConfig.facing === f
                          ? 'bg-[#C8553D] text-white'
                          : 'text-[#4A4945] hover:text-[#161616]'
                      }`}
                    >
                      {f[0].toUpperCase()}
                    </button>
                  ))}
                </div>

                <div
                  className="inline-flex border border-[#161616]/12 bg-white p-0.5"
                  role="group"
                  aria-label="Plot Footprint Shape"
                >
                  {(
                    [
                      ['square', 'Square'],
                      ['rectangle', 'Rect'],
                      ['l-shape', 'L-Shape'],
                    ] as Array<[PlotShapeType, string]>
                  ).map(([shape, lbl]) => (
                    <button
                      key={shape}
                      type="button"
                      onClick={() => handleShapeSwitch(shape)}
                      className={`px-2 py-0.5 text-[11.5px] font-medium transition ${
                        previewConfig.plotShape === shape
                          ? 'bg-[#161616] text-[#FAF9F6]'
                          : 'text-[#4A4945] hover:text-[#161616]'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Compact Live Inputs Row */}
            <div className="grid grid-cols-2 gap-2.5 border-b border-[#161616]/12 bg-white px-4 py-2 text-xs sm:grid-cols-4 lg:px-5">
              <label className="flex flex-col gap-0.5">
                <span className="font-mono-tabular text-[10px] font-medium tracking-wider text-[#85827A] uppercase">
                  Breadth ({previewConfig.unit})
                </span>
                <input
                  type="number"
                  min={1}
                  step="any"
                  value={displayBreadth}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (v > 0) {
                      setPreviewConfig((prev) => ({
                        ...prev,
                        breadthMm: toMm(v, prev.unit),
                      }));
                    }
                  }}
                  className="font-mono-tabular border border-[#161616]/15 bg-[#F5F2EB]/60 px-2 py-1 font-medium text-[#161616] transition focus:border-[#C8553D] focus:bg-white focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-0.5">
                <span className="font-mono-tabular text-[10px] font-medium tracking-wider text-[#85827A] uppercase">
                  Length ({previewConfig.unit})
                </span>
                <input
                  type="number"
                  min={1}
                  step="any"
                  value={displayLength}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (v > 0) {
                      setPreviewConfig((prev) => ({
                        ...prev,
                        lengthMm: toMm(v, prev.unit),
                      }));
                    }
                  }}
                  className="font-mono-tabular border border-[#161616]/15 bg-[#F5F2EB]/60 px-2 py-1 font-medium text-[#161616] transition focus:border-[#C8553D] focus:bg-white focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-0.5">
                <span className="font-mono-tabular text-[10px] font-medium tracking-wider text-[#85827A] uppercase">
                  Boundary Wall ({previewConfig.unit})
                </span>
                <input
                  type="number"
                  min={0.05}
                  step="any"
                  value={roundForUnit(
                    fromMm(previewConfig.boundaryWallWidthMm, previewConfig.unit),
                    previewConfig.unit
                  )}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (v > 0) {
                      setPreviewConfig((prev) => ({
                        ...prev,
                        boundaryWallWidthMm: toMm(v, prev.unit),
                      }));
                    }
                  }}
                  className="font-mono-tabular border border-[#161616]/15 bg-[#F5F2EB]/60 px-2 py-1 font-medium text-[#161616] transition focus:border-[#C8553D] focus:bg-white focus:outline-none"
                />
              </label>

              <div className="flex flex-col justify-end">
                <button
                  type="button"
                  onClick={() =>
                    setPreviewConfig((prev) => ({
                      ...prev,
                      orientationMode:
                        prev.orientationMode === 'front-bottom'
                          ? 'north-up'
                          : 'front-bottom',
                    }))
                  }
                  className="flex items-center justify-center gap-1.5 border border-[#D99B26]/35 bg-[#D99B26]/[0.15] px-2.5 py-1 font-medium text-[#161616] transition hover:bg-[#D99B26]/[0.24]"
                >
                  <Sun className="h-3.5 w-3.5 text-[#D99B26]" strokeWidth={1.5} />
                  <span className="font-mono-tabular text-[11.5px]">
                    {previewConfig.orientationMode === 'front-bottom'
                      ? 'Front Bottom'
                      : 'North Top'}
                  </span>
                </button>
              </div>
            </div>

            <LiveScaledPreview
              config={previewConfig}
              className="h-[360px] border-0 lg:h-[385px]"
            />
          </div>
        </div>
      </section>

      {/* Core Studio Capabilities — Asymmetric 7/5 + 5/7 Architectural Bento */}
      <section
        id="features"
        className="mx-auto max-w-7xl px-4 py-24 sm:px-6 lg:px-8"
      >
        <div className="flex flex-col justify-between gap-4 border-b border-[#161616]/12 pb-6 md:flex-row md:items-end">
          <div className="max-w-2xl">
            <span className="font-mono-tabular text-[11px] font-medium tracking-[0.14em] text-[#C8553D] uppercase">
              Studio Architecture
            </span>
            <h2 className="font-serif mt-2 text-3xl leading-tight tracking-tight text-[#161616] sm:text-4xl">
              Every drafting, engineering, and AI tool on one lossless canvas
            </h2>
          </div>
          <p className="max-w-sm text-sm leading-relaxed text-[#4A4945]">
            Canonical millimeter math underneath keeps unit switches, inward
            walls, solar arcs, and multi-floor alignment exact.
          </p>
        </div>

        <div className="mt-10 grid gap-5 lg:grid-cols-12">
          {/* Card 1 (7 col): Lossless 2D CAD & Blueprint Trace */}
          <div className="group relative flex flex-col justify-between border border-[#161616]/12 bg-white p-6 transition hover:-translate-y-0.5 hover:border-[#161616]/25 lg:col-span-7">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2.5">
                  <PencilRuler
                    className="h-5 w-5 text-[#C8553D]"
                    strokeWidth={1.5}
                  />
                  <span className="font-mono-tabular text-[11px] text-[#85827A]">
                    CAPABILITY · 01
                  </span>
                </div>
                <h3 className="mt-3 text-lg font-semibold text-[#161616]">
                  Lossless 2D CAD &amp; Blueprint Trace
                </h3>
                <p className="mt-2 max-w-lg text-sm leading-relaxed text-[#4A4945]">
                  Free-draw interior and boundary walls with 45°/90° angle lock,
                  mitered corners, automatic Room Detection, open-zone Virtual
                  Dividers, and 2-point Sketch-to-Walls calibration.
                </p>
              </div>
            </div>

            {/* Minimalist Charcoal & Terracotta Architectural Line-Art SVG */}
            <div className="bg-cad-grid-warm mt-6 border border-[#161616]/10 bg-[#FAF8F3] p-4">
              <svg viewBox="0 0 480 96" className="w-full" aria-hidden="true">
                <rect
                  x="20"
                  y="16"
                  width="156"
                  height="64"
                  fill="#FFFFFF"
                  stroke="#161616"
                  strokeWidth="2"
                />
                <path
                  d="M 102 16 V 80 M 20 48 H 102"
                  stroke="#4A4945"
                  strokeWidth="1.5"
                />
                <path
                  d="M 102 38 A 14 14 0 0 1 116 24"
                  fill="none"
                  stroke="#C8553D"
                  strokeWidth="1.2"
                />
                {/* Calibrated 2-point trace */}
                <polyline
                  points="218,74 218,22 318,22 318,52 356,52"
                  fill="none"
                  stroke="#C8553D"
                  strokeWidth="2"
                />
                {[
                  [218, 74],
                  [218, 22],
                  [318, 22],
                  [356, 52],
                ].map(([cx, cy], idx) => (
                  <circle
                    key={idx}
                    cx={cx}
                    cy={cy}
                    r="4"
                    fill="#FFFFFF"
                    stroke="#161616"
                    strokeWidth="1.5"
                  />
                ))}
                <text
                  x="412"
                  y="44"
                  textAnchor="middle"
                  fill="#161616"
                  fontSize="9"
                  fontFamily="JetBrains Mono, monospace"
                >
                  2-PT SCALE
                </text>
                <text
                  x="412"
                  y="59"
                  textAnchor="middle"
                  fill="#C8553D"
                  fontSize="9"
                  fontFamily="JetBrains Mono, monospace"
                >
                  45°/90° SNAP
                </text>
              </svg>
            </div>
          </div>

          {/* Card 2 (5 col): Split 2D/3D & 1.65m First-Person Walk */}
          <div className="group relative flex flex-col justify-between border border-[#161616]/12 bg-white p-6 transition hover:-translate-y-0.5 hover:border-[#161616]/25 lg:col-span-5">
            <div>
              <div className="flex items-center gap-2.5">
                <Footprints
                  className="h-5 w-5 text-[#C8553D]"
                  strokeWidth={1.5}
                />
                <span className="font-mono-tabular text-[11px] text-[#85827A]">
                  CAPABILITY · 02
                </span>
              </div>
              <h3 className="mt-3 text-lg font-semibold text-[#161616]">
                Split 2D/3D &amp; 1.65m First-Person Walk
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#4A4945]">
                Instant Three.js extrusion with procedural wood, marble, tile,
                and brick materials, doorway-aware WASD walking, multi-floor
                ghost stacking, and 6:00 AM–6:30 PM solar shadows.
              </p>
            </div>

            <div className="mt-6 border border-[#161616]/10 bg-[#FAF8F3] p-4">
              <svg viewBox="0 0 320 96" className="w-full" aria-hidden="true">
                {/* Axonometric split + sun altitude arc */}
                <polygon
                  points="76,72 152,38 228,72 152,92"
                  fill="#ECE7DC"
                  stroke="#161616"
                  strokeWidth="1.2"
                />
                <polygon
                  points="96,64 152,40 152,72 96,90"
                  fill="#FFFFFF"
                  stroke="#161616"
                  strokeWidth="1.4"
                />
                <polygon
                  points="152,40 208,64 208,90 152,72"
                  fill="#FAF8F3"
                  stroke="#161616"
                  strokeWidth="1.4"
                />
                <path
                  d="M 28 32 Q 160 4 292 32"
                  fill="none"
                  stroke="#D99B26"
                  strokeWidth="1.2"
                  strokeDasharray="4 3"
                />
                <circle cx="242" cy="24" r="7" fill="#D99B26" fillOpacity="0.22" />
                <circle cx="242" cy="24" r="3" fill="#D99B26" />
                <line
                  x1="242"
                  y1="31"
                  x2="180"
                  y2="66"
                  stroke="#D99B26"
                  strokeOpacity="0.45"
                  strokeWidth="1"
                  strokeDasharray="2 2"
                />
                <text
                  x="272"
                  y="78"
                  textAnchor="middle"
                  fill="#C8553D"
                  fontSize="8.5"
                  fontFamily="JetBrains Mono, monospace"
                >
                  EYE 1.65M
                </text>
              </svg>
            </div>
          </div>

          {/* Card 3 (5 col): Engineering: Vastu, MEP & Live BOQ */}
          <div className="group relative flex flex-col justify-between border border-[#161616]/12 bg-white p-6 transition hover:-translate-y-0.5 hover:border-[#161616]/25 lg:col-span-5">
            <div>
              <div className="flex items-center gap-2.5">
                <Calculator
                  className="h-5 w-5 text-[#C8553D]"
                  strokeWidth={1.5}
                />
                <span className="font-mono-tabular text-[11px] text-[#85827A]">
                  CAPABILITY · 03
                </span>
              </div>
              <h3 className="mt-3 text-lg font-semibold text-[#161616]">
                Engineering: Vastu, MEP &amp; Live BOQ
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#4A4945]">
                Overlay the 3×3 Vastu Mandala grid, route electrical conduits and
                water/drainage shafts, and compute masonry, paint, and flooring
                costs live in ₹ INR or $ USD.
              </p>
            </div>

            <div className="mt-6 border border-[#161616]/10 bg-[#FAF8F3] p-4">
              <svg viewBox="0 0 320 96" className="w-full" aria-hidden="true">
                {/* 3x3 Vastu Mandala Matrix */}
                <g transform="translate(20, 12)">
                  <rect
                    x="0"
                    y="0"
                    width="108"
                    height="72"
                    fill="#FFFFFF"
                    stroke="#161616"
                    strokeWidth="1.2"
                  />
                  <line x1="36" y1="0" x2="36" y2="72" stroke="#161616" strokeOpacity="0.2" />
                  <line x1="72" y1="0" x2="72" y2="72" stroke="#161616" strokeOpacity="0.2" />
                  <line x1="0" y1="24" x2="108" y2="24" stroke="#161616" strokeOpacity="0.2" />
                  <line x1="0" y1="48" x2="108" y2="48" stroke="#161616" strokeOpacity="0.2" />
                  <rect
                    x="72"
                    y="48"
                    width="36"
                    height="24"
                    fill="#C8553D"
                    fillOpacity="0.16"
                  />
                  <text
                    x="90"
                    y="62"
                    textAnchor="middle"
                    fill="#C8553D"
                    fontSize="8"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    SE
                  </text>
                  <text
                    x="18"
                    y="15"
                    textAnchor="middle"
                    fill="#85827A"
                    fontSize="8"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    NW
                  </text>
                </g>
                {/* Live BOQ readout bar */}
                <line
                  x1="152"
                  y1="30"
                  x2="296"
                  y2="30"
                  stroke="#C8553D"
                  strokeWidth="1.4"
                  strokeDasharray="5 3"
                />
                <circle cx="152" cy="30" r="3" fill="#C8553D" />
                <circle cx="296" cy="30" r="3" fill="#161616" />
                <text
                  x="152"
                  y="54"
                  fill="#161616"
                  fontSize="9.5"
                  fontFamily="JetBrains Mono, monospace"
                  fontWeight="600"
                >
                  MEP + MASONRY ESTIMATE
                </text>
                <text
                  x="152"
                  y="70"
                  fill="#85827A"
                  fontSize="9"
                  fontFamily="JetBrains Mono, monospace"
                >
                  RATE UNITS: INR ₹ / USD $
                </text>
              </svg>
            </div>
          </div>

          {/* Card 4 (7 col): AI Studio (Gemini + Groq + Offline Engine) */}
          <div className="group relative flex flex-col justify-between border border-[#161616]/12 bg-white p-6 transition hover:-translate-y-0.5 hover:border-[#161616]/25 lg:col-span-7">
            <div>
              <div className="flex items-center gap-2.5">
                <Sparkles
                  className="h-5 w-5 text-[#C8553D]"
                  strokeWidth={1.5}
                />
                <span className="font-mono-tabular text-[11px] text-[#85827A]">
                  CAPABILITY · 04
                </span>
              </div>
              <h3 className="mt-3 text-lg font-semibold text-[#161616]">
                AI Studio (Gemini + Groq + Offline Engine)
              </h3>
              <p className="mt-2 max-w-lg text-sm leading-relaxed text-[#4A4945]">
                Turn prompts like <em>“30×50 West 2BHK with open kitchen”</em>{' '}
                into furnished geometry, trace photos via Vision AI, and run the
                Space Critic to flag corridors under 90 cm and door-swing hits.
              </p>
            </div>

            <div className="mt-6 border border-[#161616]/10 bg-[#FAF8F3] p-4">
              <svg viewBox="0 0 480 96" className="w-full" aria-hidden="true">
                {/* Prompt Box */}
                <rect
                  x="16"
                  y="24"
                  width="172"
                  height="48"
                  fill="#FFFFFF"
                  stroke="#161616"
                  strokeWidth="1.2"
                />
                <text
                  x="28"
                  y="44"
                  fill="#85827A"
                  fontSize="8.5"
                  fontFamily="JetBrains Mono, monospace"
                >
                  PROMPT SPEC:
                </text>
                <text
                  x="28"
                  y="59"
                  fill="#161616"
                  fontSize="9"
                  fontFamily="JetBrains Mono, monospace"
                >
                  30x50 FT · 2BHK · PARKING
                </text>

                {/* Arrow */}
                <line
                  x1="196"
                  y1="48"
                  x2="250"
                  y2="48"
                  stroke="#C8553D"
                  strokeWidth="1.4"
                />
                <polyline
                  points="244,43 250,48 244,53"
                  fill="none"
                  stroke="#C8553D"
                  strokeWidth="1.4"
                />

                {/* Compiled Floor Output */}
                <rect
                  x="262"
                  y="14"
                  width="116"
                  height="68"
                  fill="#FFFFFF"
                  stroke="#161616"
                  strokeWidth="1.5"
                />
                <line
                  x1="262"
                  y1="42"
                  x2="378"
                  y2="42"
                  stroke="#4A4945"
                  strokeWidth="1.2"
                />
                <line
                  x1="316"
                  y1="14"
                  x2="316"
                  y2="42"
                  stroke="#4A4945"
                  strokeWidth="1.2"
                />
                <line
                  x1="336"
                  y1="42"
                  x2="336"
                  y2="82"
                  stroke="#C8553D"
                  strokeWidth="1.4"
                  strokeDasharray="3 2"
                />

                <text
                  x="426"
                  y="42"
                  textAnchor="middle"
                  fill="#161616"
                  fontSize="8.5"
                  fontFamily="JetBrains Mono, monospace"
                >
                  CRITIC CHECK
                </text>
                <text
                  x="426"
                  y="58"
                  textAnchor="middle"
                  fill="#C8553D"
                  fontSize="8.5"
                  fontFamily="JetBrains Mono, monospace"
                >
                  CLEAR &gt; 90CM
                </text>
              </svg>
            </div>
          </div>
        </div>
      </section>

      {/* Four-Step Workflow Specification Strip */}
      <section
        id="workflow"
        className="border-y border-[#161616]/12 bg-white py-20"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <span className="font-mono-tabular text-[11px] font-medium tracking-[0.14em] text-[#C8553D] uppercase">
                Drafting Sequence
              </span>
              <h2 className="font-serif mt-2 text-3xl tracking-tight text-[#161616] sm:text-4xl">
                From empty plot to client-ready architectural sheet
              </h2>
            </div>
            <Link
              to={user ? '/dashboard' : '/signup'}
              className="inline-flex items-center gap-1.5 font-mono-tabular text-xs font-semibold tracking-wider text-[#161616] uppercase transition hover:text-[#C8553D]"
            >
              <span>Launch workspace</span>
              <ArrowUpRight className="h-4 w-4 text-[#C8553D]" strokeWidth={1.5} />
            </Link>
          </div>

          <div className="relative mt-12 border border-[#161616]/12 bg-[#FAF8F3]">
            {/* Subtle dashed horizontal drafting rule */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-11 right-8 left-8 hidden border-t border-dashed border-[#161616]/20 md:block"
            />
            <div className="grid divide-y divide-[#161616]/12 md:grid-cols-4 md:divide-x md:divide-y-0">
              {[
                {
                  num: '01',
                  title: 'Plot & Facing',
                  body: 'Pick ft, in, cm, m, or mm, set dimensions, inward boundary wall thickness, and sun facing.',
                },
                {
                  num: '02',
                  title: 'Draft or AI-Generate',
                  body: 'Free-draw interior walls, drop L-shapes, auto-trace sketches, or generate via Gemini & Groq.',
                },
                {
                  num: '03',
                  title: 'Walk 3D & Audit Vastu/MEP',
                  body: 'Inspect 1.65 m first-person walk view, 3×3 Vastu quadrants, MEP runs, and Space Critic alerts.',
                },
                {
                  num: '04',
                  title: 'Cost BOQ & Export',
                  body: 'Price brickwork, paint, flooring & MEP in ₹/$, then export PDF sheets, SVG, .OBJ, or share links.',
                },
              ].map((step) => (
                <div key={step.num} className="relative p-6">
                  <span className="font-mono-tabular relative z-10 inline-flex h-10 w-10 items-center justify-center border border-[#C8553D]/35 bg-white text-sm font-semibold text-[#C8553D]">
                    {step.num}
                  </span>
                  <h3 className="mt-5 text-base font-semibold text-[#161616]">
                    {step.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#4A4945]">
                    {step.body}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Starter Plans */}
      <section
        id="templates"
        className="mx-auto max-w-7xl px-4 py-24 sm:px-6 lg:px-8"
      >
        <div className="max-w-2xl">
          <span className="font-mono-tabular text-[11px] font-medium tracking-[0.14em] text-[#C8553D] uppercase">
            Starter Footprints
          </span>
          <h2 className="font-serif mt-2 text-3xl tracking-tight text-[#161616] sm:text-4xl">
            Ready-to-customize architectural footprints
          </h2>
          <p className="mt-2.5 text-base text-[#4A4945]">
            Open the demo workspace to inspect pre-built East-facing and
            L-shaped layouts or generate your own plot in seconds.
          </p>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-3">
          {[
            {
              title: 'East-Facing 30 × 40 ft Residence',
              desc: 'Morning-sun frontage, 9 in inward boundary walls, and 4.5 in interior partitions.',
              meta: '1,200 SQ FT · EAST-FACING · 3D READY',
              icon: Compass,
              preview: (
                <svg
                  viewBox="0 0 280 144"
                  className="h-full w-full"
                  aria-hidden="true"
                >
                  <rect
                    x="56"
                    y="18"
                    width="168"
                    height="108"
                    fill="#FFFFFF"
                    stroke="#161616"
                    strokeWidth="3.5"
                  />
                  <line
                    x1="56"
                    y1="72"
                    x2="224"
                    y2="72"
                    stroke="#4A4945"
                    strokeWidth="2"
                  />
                  <line
                    x1="142"
                    y1="18"
                    x2="142"
                    y2="72"
                    stroke="#4A4945"
                    strokeWidth="2"
                  />
                  <line
                    x1="162"
                    y1="72"
                    x2="162"
                    y2="126"
                    stroke="#4A4945"
                    strokeWidth="2"
                  />
                  <path
                    d="M 100 126 A 18 18 0 0 1 118 108"
                    fill="none"
                    stroke="#C8553D"
                    strokeWidth="1.25"
                  />
                  <circle
                    cx="248"
                    cy="72"
                    r="8"
                    fill="#D99B26"
                    fillOpacity="0.18"
                    stroke="#D99B26"
                  />
                  <circle cx="248" cy="72" r="2.8" fill="#D99B26" />
                </svg>
              ),
            },
            {
              title: 'L-Shaped Courtyard Studio',
              desc: '900 × 1200 cm L-footprint with landscaped courtyard setback and 23 cm perimeter walls.',
              meta: '92.2 SQ M · L-COURTYARD · 23 CM WALLS',
              icon: Box,
              preview: (
                <svg
                  viewBox="0 0 280 144"
                  className="h-full w-full"
                  aria-hidden="true"
                >
                  <path
                    d="M 62 18 H 168 V 68 H 218 V 126 H 62 Z"
                    fill="#FFFFFF"
                    stroke="#161616"
                    strokeWidth="3.5"
                  />
                  <line
                    x1="62"
                    y1="68"
                    x2="168"
                    y2="68"
                    stroke="#4A4945"
                    strokeWidth="2"
                  />
                  <line
                    x1="142"
                    y1="68"
                    x2="142"
                    y2="126"
                    stroke="#4A4945"
                    strokeWidth="2"
                  />
                  <rect
                    x="174"
                    y="18"
                    width="44"
                    height="44"
                    fill="#D99B26"
                    fillOpacity="0.12"
                    stroke="#C8553D"
                    strokeOpacity="0.45"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                  />
                  <text
                    x="196"
                    y="43"
                    textAnchor="middle"
                    fill="#C8553D"
                    fontSize="8"
                    fontFamily="JetBrains Mono, monospace"
                    fontWeight="600"
                  >
                    COURT
                  </text>
                </svg>
              ),
            },
            {
              title: 'Full 3D Isometric Walkthrough',
              desc: 'Extrude walls at true thickness with doorway cutouts, oak floors, and live sunlight.',
              meta: 'THREE.JS WEBGL · 1.65M WALK · SOLAR',
              icon: Footprints,
              preview: (
                <svg
                  viewBox="0 0 280 144"
                  className="h-full w-full"
                  aria-hidden="true"
                >
                  <polygon
                    points="140,26 228,66 140,108 52,66"
                    fill="#FFFFFF"
                    stroke="#161616"
                    strokeOpacity="0.2"
                    strokeWidth="1.2"
                  />
                  <polygon
                    points="68,64 140,96 140,124 68,92"
                    fill="#ECE7DC"
                    stroke="#161616"
                    strokeWidth="1.4"
                  />
                  <polygon
                    points="68,64 140,32 140,64 68,94"
                    fill="#FAF8F3"
                    stroke="#161616"
                    strokeWidth="1.4"
                  />
                  <polygon
                    points="140,32 212,64 212,94 140,64"
                    fill="#FFFFFF"
                    stroke="#161616"
                    strokeWidth="1.4"
                  />
                  <polygon
                    points="162,50 188,61 188,75 162,64"
                    fill="#C8553D"
                    fillOpacity="0.22"
                    stroke="#C8553D"
                    strokeWidth="1.2"
                  />
                </svg>
              ),
            },
          ].map((tpl) => (
            <div
              key={tpl.title}
              className="group relative flex flex-col justify-between border border-[#161616]/12 bg-white transition duration-200 hover:-translate-y-0.5 hover:border-[#161616]/30 hover:shadow-[0_18px_38px_-14px_rgba(22,22,22,0.09)]"
            >
              {/* Terracotta hover corner brackets */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-0 left-0 h-2.5 w-2.5 border-t-2 border-l-2 border-[#C8553D] opacity-0 transition-opacity group-hover:opacity-100"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute right-0 bottom-0 h-2.5 w-2.5 border-r-2 border-b-2 border-[#C8553D] opacity-0 transition-opacity group-hover:opacity-100"
              />

              <div>
                <div className="bg-cad-grid-warm h-44 border-b border-[#161616]/10 bg-[#ECE7DC]/50 p-3">
                  {tpl.preview}
                </div>

                <div className="p-6 pb-4">
                  <div className="font-mono-tabular text-[10.5px] font-medium tracking-wider text-[#C8553D]">
                    {tpl.meta}
                  </div>
                  <h3 className="mt-2 text-base font-semibold text-[#161616]">
                    {tpl.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#4A4945]">
                    {tpl.desc}
                  </p>
                </div>
              </div>

              <div className="px-6 pb-6 pt-2">
                <button
                  type="button"
                  onClick={handleTryDemo}
                  className="flex w-full items-center justify-center gap-2 border border-[#161616]/15 bg-[#F5F2EB] py-2.5 text-sm font-medium text-[#161616] transition group-hover:border-[#161616] group-hover:bg-[#161616] group-hover:text-[#FAF9F6]"
                >
                  <span>Open in Studio</span>
                  <ArrowUpRight className="h-4 w-4" strokeWidth={1.5} />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Pro Export & Client Sharing Specification Band */}
      <section
        id="exports"
        className="border-t border-[#161616]/12 bg-white py-16"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <span className="font-mono-tabular text-[11px] font-medium tracking-[0.14em] text-[#C8553D] uppercase">
                Deliverables
              </span>
              <h2 className="font-serif mt-2 text-3xl tracking-tight text-[#161616]">
                One-click engineering sheets, 3D meshes &amp; client links
              </h2>
            </div>
            <span className="font-mono-tabular text-xs text-[#85827A]">
              ALL 7 EXPORT FORMATS BUILT IN
            </span>
          </div>

          <div className="mt-8 grid grid-cols-2 gap-px border border-[#161616]/12 bg-[#161616]/12 sm:grid-cols-4 lg:grid-cols-7">
            {[
              { icon: FileImage, title: 'PNG Blueprint', note: 'Title block & scale' },
              { icon: FileText, title: 'PDF Sheet', note: 'Room Area Schedule' },
              { icon: FileCode2, title: 'SVG Vector', note: 'Layered CAD mm' },
              { icon: Box, title: 'Wavefront .OBJ', note: '3D mesh walls' },
              { icon: FileSpreadsheet, title: 'BOQ CSV', note: 'Quantities & ₹/$' },
              { icon: FileJson, title: 'JSON Backup', note: 'Full project file' },
              { icon: Link2, title: '/view/:shareId', note: 'Client viewer link' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="bg-[#FAF8F3] p-4">
                  <Icon
                    className="h-4 w-4 text-[#C8553D]"
                    strokeWidth={1.5}
                  />
                  <div className="font-mono-tabular mt-3 text-xs font-semibold text-[#161616]">
                    {item.title}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#4A4945]">
                    {item.note}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Closing Title-Block CTA */}
      <section className="border-t border-[#161616]/12 bg-[#ECE7DC] py-16">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <div className="border border-[#161616]/15 bg-white p-8 sm:p-10">
            <div className="flex flex-col justify-between gap-6 border-b border-[#161616]/10 pb-6 md:flex-row md:items-end">
              <div>
                <div className="font-mono-tabular text-[11px] font-medium tracking-[0.14em] text-[#85827A] uppercase">
                  DWG REF · DRAFTING WORKSPACE · REV 03
                </div>
                <h2 className="font-serif mt-2 text-3xl leading-tight text-[#161616] sm:text-4xl">
                  Start drawing at true plot scale today.
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  to={user ? '/dashboard' : '/signup'}
                  className="group inline-flex items-center gap-2 rounded-sm bg-[#161616] px-5 py-3 text-sm font-medium text-[#FAF9F6] transition hover:bg-[#2a2927]"
                >
                  <span>{user ? 'Open Workspace' : 'Launch Studio'}</span>
                  <ArrowRight
                    className="h-4 w-4 text-[#C8553D] transition-transform group-hover:translate-x-0.5"
                    strokeWidth={1.5}
                  />
                </Link>
                <button
                  type="button"
                  disabled={demoLoading}
                  onClick={handleTryDemo}
                  className="rounded-sm border border-[#161616]/20 bg-[#F5F2EB] px-5 py-3 text-sm font-medium text-[#161616] transition hover:border-[#C8553D] hover:bg-white"
                >
                  {demoLoading ? 'Opening demo...' : 'Try Demo Account'}
                </button>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 font-mono-tabular text-[11px] text-[#85827A]">
              <span>MILLIMETER PRECISION · ZERO INSTALL REQUIRED</span>
              <span>GEMINI 2.5 · GROQ LLAMA 3.3 · LOCAL CAD FALLBACK</span>
            </div>
          </div>
        </div>
      </section>

      {/* Minimalist Architectural Footer */}
      <footer className="border-t border-[#161616]/12 bg-[#F5F2EB]">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 py-8 text-sm text-[#4A4945] sm:flex-row sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <BrandMark className="h-6 w-6" />
            <span className="font-semibold text-[#161616]">
              DraftSpace Studio
            </span>
          </div>
          <p className="font-mono-tabular text-xs text-[#85827A]">
            Precision multi-unit floor planning, CAD walls, and 3D walkthrough.
          </p>
        </div>
      </footer>
    </div>
  );
};
