import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeftRight,
  ArrowRight,
  Box,
  Camera,
  CheckCircle2,
  Compass,
  DoorOpen,
  FileCode2,
  FileImage,
  FileJson,
  FileSpreadsheet,
  FileText,
  Flame,
  Footprints,
  IndianRupee,
  Link2,
  MessageCircle,
  Play,
  ShieldCheck,
  Sparkles,
  Sun,
  Wind,
} from 'lucide-react';
import { BrandMark, Navbar } from '../components/layout/Navbar.tsx';
import { LiveScaledPreview } from '../components/preview/LiveScaledPreview.tsx';
import {
  fromMm,
  getDefaultConfigForUnit,
  roundForUnit,
  toMm,
} from '../core/units.ts';
import { useAuthStore } from '../store/authStore.ts';
import type {
  FacingDirection,
  PlotShapeType,
  ProjectConfig,
  UnitType,
} from '../types/floorplan.ts';

const UNITS: UnitType[] = ['ft', 'in', 'cm', 'm', 'mm'];
const FACINGS: FacingDirection[] = ['east', 'north', 'west', 'south'];

type ShowcaseTab = 'vastu' | 'budget' | 'nbc' | 'tour';

const MINI_TIERS = [
  {
    id: 'eco',
    label: 'Economy',
    budget: '₹15.0 L',
    rate: '₹1,250 / sq ft',
    floor: 'Smooth Concrete / IPS',
    wall: 'Crisp White Emulsion',
    furniture: 'Laminate & Linen',
    save: 'Saves ₹20.4 L vs Luxury',
  },
  {
    id: 'std',
    label: 'Standard',
    budget: '₹19.8 L',
    rate: '₹1,650 / sq ft',
    floor: 'Porcelain Tiles & Terrazzo',
    wall: 'Warm Cream Plaster',
    furniture: 'Oak-Finish Carpentry',
    save: 'Saves ₹15.6 L vs Luxury',
  },
  {
    id: 'pre',
    label: 'Premium',
    budget: '₹26.4 L',
    rate: '₹2,200 / sq ft',
    floor: 'Engineered Oak & Marble Hall',
    wall: 'Sage Mist Designer Walls',
    furniture: 'Walnut Veneer',
    save: 'Saves ₹9.0 L vs Luxury',
  },
  {
    id: 'lux',
    label: 'Luxury',
    budget: '₹35.4 L',
    rate: '₹2,950 / sq ft',
    floor: 'Italian Carrara Marble',
    wall: 'Exposed Brick Feature Walls',
    furniture: 'Teak & Navy Velvet',
    save: 'Signature Finish Tier',
  },
];

export const LandingPage: React.FC = () => {
  const { user, loginDemo } = useAuthStore();
  const navigate = useNavigate();

  const [previewConfig, setPreviewConfig] = useState<ProjectConfig>(() =>
    getDefaultConfigForUnit('ft')
  );
  const [demoLoading, setDemoLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<ShowcaseTab>('vastu');
  const [demoTierIdx, setDemoTierIdx] = useState(1);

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
  const activeTier = MINI_TIERS[demoTierIdx];

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <Navbar />

      {/* Product-Led Split Hero */}
      <section className="relative overflow-hidden border-b border-slate-200 bg-gradient-to-b from-slate-50 via-white to-white">
        {/* Subtle crisp blueprint grid background */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-45"
          style={{
            backgroundImage:
              'linear-gradient(to right, #e2e8f0 1px, transparent 1px), linear-gradient(to bottom, #e2e8f0 1px, transparent 1px)',
            backgroundSize: '36px 36px',
            maskImage:
              'radial-gradient(ellipse 80% 70% at 65% 35%, black 40%, transparent 100%)',
          }}
        />

        <div className="relative mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
          <div className="grid items-center gap-10 lg:grid-cols-12">
            {/* Left Copy & Conversion Stack */}
            <div className="lg:col-span-5">
              <div className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800">
                <Sparkles className="h-3.5 w-3.5 text-blue-600" />
                <span>Built for Indian homes, architects &amp; builders</span>
              </div>

              <h1 className="mt-4 text-[clamp(2.25rem,3.9vw,3.5rem)] font-extrabold leading-[1.06] tracking-[-0.03em] text-slate-950">
                Plan your home in 2D, walk it in 3D, check Vastu &amp; budget live.
              </h1>

              <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-slate-600">
                DraftSpace combines millimeter-accurate CAD drafting with an
                AI Vastu Guru (English &amp; Hinglish), NBC India compliance
                checks, live ₹ finish optimization, 3D Puja Mandir, and
                wide-angle 3D walkthroughs — all in your browser.
              </p>

              {/* Primary & Secondary CTAs */}
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Link
                  to={user ? '/dashboard' : '/signup'}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-blue-700 active:scale-[0.99]"
                >
                  <span>{user ? 'Open Workspace' : 'Start Designing Free'}</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <button
                  type="button"
                  disabled={demoLoading}
                  onClick={handleTryDemo}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-bold text-slate-900 shadow-xs transition hover:border-blue-400 hover:bg-slate-50 active:scale-[0.99] disabled:opacity-60 cursor-pointer"
                >
                  <span>
                    {demoLoading ? 'Opening demo...' : 'Try 30×40 Demo Plan'}
                  </span>
                </button>
              </div>

              {/* Compact Proof Strip */}
              <div className="mt-7 grid grid-cols-3 gap-3 border-t border-slate-200 pt-5">
                <div>
                  <div className="text-lg font-extrabold text-slate-950">
                    Vastu + NBC
                  </div>
                  <div className="text-xs font-medium text-slate-600">
                    EN &amp; Hinglish checks
                  </div>
                </div>
                <div>
                  <div className="text-lg font-extrabold text-slate-950">
                    ₹ Live BOQ
                  </div>
                  <div className="text-xs font-medium text-slate-600">
                    4 finish tiers in 3D
                  </div>
                </div>
                <div>
                  <div className="text-lg font-extrabold text-slate-950">
                    80°+ Walk
                  </div>
                  <div className="text-xs font-medium text-slate-600">
                    Human-scale + Tour
                  </div>
                </div>
              </div>
            </div>

            {/* Right Interactive Live Plot Preview */}
            <div className="lg:col-span-7">
              <div className="overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-[0_24px_60px_-20px_rgba(15,23,42,0.18)]">
                {/* Control Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                    <span className="text-xs font-bold text-slate-900">
                      Interactive Plot Preview
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <div
                      className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5"
                      role="group"
                      aria-label="Measurement Unit"
                    >
                      {UNITS.map((u) => (
                        <button
                          key={u}
                          type="button"
                          onClick={() =>
                            setPreviewConfig((prev) => ({ ...prev, unit: u }))
                          }
                          className={`rounded-md px-2 py-0.5 text-[11px] font-bold transition cursor-pointer ${
                            previewConfig.unit === u
                              ? 'bg-blue-600 text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {u}
                        </button>
                      ))}
                    </div>

                    <div
                      className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5"
                      role="group"
                      aria-label="Plot Facing Direction"
                    >
                      {FACINGS.map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() =>
                            setPreviewConfig((prev) => ({ ...prev, facing: f }))
                          }
                          className={`rounded-md px-2 py-0.5 text-[11px] font-bold transition cursor-pointer ${
                            previewConfig.facing === f
                              ? 'bg-amber-600 text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {f[0].toUpperCase()}
                        </button>
                      ))}
                    </div>

                    <div
                      className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5"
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
                          onClick={() =>
                            setPreviewConfig((prev) => ({
                              ...prev,
                              plotShape: shape,
                            }))
                          }
                          className={`rounded-md px-2 py-0.5 text-[11px] font-bold transition cursor-pointer ${
                            previewConfig.plotShape === shape
                              ? 'bg-slate-900 text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Live Inputs Row */}
                <div className="grid grid-cols-2 gap-2.5 border-b border-slate-200 bg-white px-4 py-2.5 text-xs sm:grid-cols-4">
                  <label className="flex flex-col gap-1">
                    <span className="text-[10.5px] font-semibold text-slate-500">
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
                      className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 font-semibold text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="text-[10.5px] font-semibold text-slate-500">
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
                      className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 font-semibold text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="text-[10.5px] font-semibold text-slate-500">
                      Boundary Wall ({previewConfig.unit})
                    </span>
                    <input
                      type="number"
                      min={0.05}
                      step="any"
                      value={roundForUnit(
                        fromMm(
                          previewConfig.boundaryWallWidthMm,
                          previewConfig.unit
                        ),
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
                      className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 font-semibold text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none"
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
                      className="flex items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 font-bold text-amber-900 transition hover:bg-amber-100 cursor-pointer"
                    >
                      <Sun className="h-3.5 w-3.5 text-amber-600" />
                      <span className="text-[11px]">
                        {previewConfig.orientationMode === 'front-bottom'
                          ? 'Front Bottom'
                          : 'North Top'}
                      </span>
                    </button>
                  </div>
                </div>

                <LiveScaledPreview
                  config={previewConfig}
                  className="h-[330px] border-0 lg:h-[360px]"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Dark Flagship Showcase Band — 4 Interactive Pillars */}
      <section className="bg-slate-950 py-16 text-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
            <div className="max-w-2xl">
              <h2 className="text-3xl font-extrabold tracking-[-0.02em] text-white sm:text-4xl">
                Not just another Western floor-plan tool.
              </h2>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-300 sm:text-base">
                Every feature in DraftSpace is engineered around how Indian
                families actually plan, price, check Vastu, and present their
                homes.
              </p>
            </div>

            {/* Interactive Tab Switcher */}
            <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-700 bg-slate-900 p-1">
              {(
                [
                  ['vastu', 'AI Vastu Guru', Compass],
                  ['budget', 'Budget Slider', IndianRupee],
                  ['nbc', 'NBC & Climate', ShieldCheck],
                  ['tour', '3D Tour & Mandir', Play],
                ] as Array<[ShowcaseTab, string, React.FC<{ className?: string }>]>
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition cursor-pointer ${
                    activeTab === id
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Active Pillar Content */}
          <div className="mt-8 rounded-2xl border border-slate-700 bg-slate-900 p-6 lg:p-8">
            {activeTab === 'vastu' && (
              <div className="grid items-center gap-8 lg:grid-cols-2">
                <div>
                  <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-300">
                    <Compass className="h-3.5 w-3.5" />
                    <span>Context-Aware · English &amp; Hinglish</span>
                  </div>
                  <h3 className="mt-3 text-2xl font-extrabold text-white">
                    Click ‘i’ on any room for live Vastu, Upay remedies &amp; a safe comparison copy.
                  </h3>
                  <ul className="mt-4 space-y-2.5 text-sm text-slate-300">
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                      <span>
                        Checks <strong className="text-white">bed headboards</strong>,{' '}
                        <strong className="text-white">WC seated facing direction</strong>,{' '}
                        <strong className="text-white">wardrobe walls</strong>,{' '}
                        <strong className="text-white">staircases</strong>, and{' '}
                        <strong className="text-white">Puja Mandir</strong> zones.
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                      <span>
                        Understands front-vs-rear privacy flow (keeps Drawing Room
                        in front and Master Bedroom toward the rear).
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                      <span>
                        <strong className="text-white">Compare &amp; Apply on Split Copy</strong>{' '}
                        never touches your original — shows both side-by-side with
                        highlighted fixes.
                      </span>
                    </li>
                  </ul>
                </div>

                {/* Crisp Mock Vastu Card */}
                <div className="rounded-2xl border border-slate-700 bg-white p-4 text-slate-900 shadow-2xl">
                  <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
                    <div>
                      <div className="text-xs font-extrabold text-slate-950">
                        Vastu Guru Chat · West-Facing 2BHK
                      </div>
                      <div className="text-[11px] font-medium text-slate-600">
                        Structured cards · Zero clutter
                      </div>
                    </div>
                    <span className="rounded-full border border-emerald-400 bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-900">
                      53 → 88/100
                    </span>
                  </div>
                  <div className="mt-3 space-y-2 text-xs">
                    <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-2.5">
                      <div className="flex flex-wrap items-center gap-1.5 font-bold text-emerald-950">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                        <span>Puja Mandir</span>
                        <span className="rounded bg-emerald-200 px-1.5 py-px text-[10px]">
                          Zone: NE
                        </span>
                        <span className="rounded bg-sky-100 px-1.5 py-px text-[10px] text-sky-900">
                          Face: East
                        </span>
                      </div>
                      <p className="mt-1 text-slate-800">
                        Auspicious Ishanya corner with worshipper facing East.
                      </p>
                    </div>
                    <div className="rounded-xl border border-rose-300 bg-rose-50 p-2.5">
                      <div className="flex flex-wrap items-center gap-1.5 font-bold text-rose-950">
                        <MessageCircle className="h-3.5 w-3.5 text-rose-700" />
                        <span>Master Bedroom · Queen Bed</span>
                        <span className="rounded bg-amber-200 px-1.5 py-px text-[10px] text-amber-950">
                          Head: North
                        </span>
                      </div>
                      <p className="mt-1 font-semibold text-emerald-900">
                        Fix: Rotate headboard to South wall on a safe copy.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'budget' && (
              <div className="grid items-center gap-8 lg:grid-cols-2">
                <div>
                  <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-300">
                    <IndianRupee className="h-3.5 w-3.5" />
                    <span>Live Value Engineering · Zero Latency</span>
                  </div>
                  <h3 className="mt-3 text-2xl font-extrabold text-white">
                    Drag your budget slider and watch 3D finishes morph in real time.
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-slate-300">
                    Instead of discovering costs after designing, pick your target
                    budget in Lakhs. DraftSpace swaps Italian marble, oak wood,
                    porcelain tiles, walls, and furniture finishes live across
                    your 3D scene while tracking savings instantly.
                  </p>
                </div>

                {/* Interactive Mini Budget Demo right on Landing Page */}
                <div className="rounded-2xl border border-slate-700 bg-white p-5 text-slate-900 shadow-2xl">
                  <div className="flex items-baseline justify-between">
                    <span className="text-2xl font-extrabold text-emerald-800">
                      {activeTier.budget}
                    </span>
                    <span className="rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-900">
                      {activeTier.label} · {activeTier.rate}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={3}
                    step={1}
                    value={demoTierIdx}
                    onChange={(e) => setDemoTierIdx(Number(e.target.value))}
                    className="mt-3 w-full accent-emerald-700 cursor-pointer"
                    aria-label="Preview finish tier budget"
                  />
                  <div className="mt-2 grid grid-cols-4 gap-1">
                    {MINI_TIERS.map((t, idx) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setDemoTierIdx(idx)}
                        className={`rounded-lg border py-1 text-[11px] font-bold cursor-pointer ${
                          demoTierIdx === idx
                            ? 'border-emerald-700 bg-emerald-700 text-white'
                            : 'border-slate-300 bg-slate-50 text-slate-800'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                  <div className="mt-4 space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                    <div>
                      <strong>Floors:</strong> {activeTier.floor}
                    </div>
                    <div>
                      <strong>Walls:</strong> {activeTier.wall}
                    </div>
                    <div>
                      <strong>Furniture:</strong> {activeTier.furniture}
                    </div>
                    <div className="pt-1 font-bold text-emerald-800">
                      {activeTier.save}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'nbc' && (
              <div className="grid gap-6 md:grid-cols-2">
                <div className="rounded-2xl border border-slate-700 bg-slate-800/70 p-5">
                  <div className="flex items-center gap-2 text-emerald-400">
                    <ShieldCheck className="h-5 w-5" />
                    <span className="text-sm font-bold text-white">
                      NBC India 2016 Compliance Auditor
                    </span>
                  </div>
                  <p className="mt-2 text-sm text-slate-300">
                    Automatically audits minimum habitable room areas (≥ 9.5 m²),
                    minimum widths (≥ 2.4 m), kitchen &amp; bathroom standards,
                    window-to-floor ventilation ratios (≥ 10%), ground coverage %,
                    and Floor Area Ratio (FAR).
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-700 bg-slate-800/70 p-5">
                  <div className="flex items-center gap-2 text-sky-400">
                    <Wind className="h-5 w-5" />
                    <Flame className="h-5 w-5 text-orange-400" />
                    <span className="text-sm font-bold text-white">
                      Airflow &amp; Indian Summer Heat Audit
                    </span>
                  </div>
                  <p className="mt-2 text-sm text-slate-300">
                    Traces opposing windows and doors for cross-ventilation, flags
                    dead-air pockets, and scores afternoon West/SW solar heat gain
                    so homes stay naturally cooler in Indian summers.
                  </p>
                </div>
              </div>
            )}

            {activeTab === 'tour' && (
              <div className="grid gap-6 md:grid-cols-3">
                <div className="rounded-2xl border border-slate-700 bg-slate-800/70 p-5">
                  <Footprints className="h-5 w-5 text-blue-400" />
                  <h4 className="mt-2 text-sm font-bold text-white">
                    Wide 80°+ Walk &amp; Human Scale
                  </h4>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                    Natural eye-level 3D walkthrough with Normal/Wide/Ultra FOV
                    presets plus insertable standing, walking, seated &amp; child
                    figures to judge real room clearance.
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-700 bg-slate-800/70 p-5">
                  <Sparkles className="h-5 w-5 text-amber-400" />
                  <h4 className="mt-2 text-sm font-bold text-white">
                    Sculpted 3D Puja Mandir
                  </h4>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                    Editable breadth, length &amp; height with torana arch, brass
                    bell, glowing diyas, jaali lattice, mandala backdrop, and a
                    3-tier Nagara Shikhara finial.
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-700 bg-slate-800/70 p-5">
                  <Play className="h-5 w-5 text-violet-400" />
                  <h4 className="mt-2 text-sm font-bold text-white">
                    Auto-Narrated Client Tour
                  </h4>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                    Hands-free room-by-room voiceover pitch powered by built-in
                    browser speech — narrating dimensions, Vastu zone &amp; score,
                    and estimated finish cost.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Spatial Editing Superpowers */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <h2 className="text-3xl font-extrabold tracking-[-0.02em] text-slate-950">
            Built for fast, fearless editing.
          </h2>
          <p className="mt-2 text-sm text-slate-600 sm:text-base">
            Rearrange rooms, move doors across walls, or preview photorealistic
            AI renders in seconds.
          </p>
        </div>

        <div className="mt-8 grid gap-5 md:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 transition hover:border-blue-300 hover:shadow-md">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-100 text-blue-700">
              <ArrowLeftRight className="h-5 w-5" />
            </div>
            <h3 className="mt-4 text-base font-bold text-slate-950">
              Hold &amp; Drag Room Swapping
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Drag Room 3 onto Room 5 to swap names, types, floor materials,
              furniture, and MEP fixtures — auto-fitted into the target walls
              without moving walls.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 transition hover:border-blue-300 hover:shadow-md">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <DoorOpen className="h-5 w-5" />
            </div>
            <h3 className="mt-4 text-base font-bold text-slate-950">
              Cross-Wall Movable Doors
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Select any door or window and slide it along its wall or onto any
              other solid wall with midpoint snap and live jamb clearance
              brackets.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 transition hover:border-amber-300 hover:shadow-md">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
              <Camera className="h-5 w-5" />
            </div>
            <h3 className="mt-4 text-base font-bold text-slate-950">
              AI Photoreal Render Slider
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Capture your 3D viewport and transform it into Indian Modern,
              Japandi, or Luxury Minimalist styles with a draggable Before/After
              slider and PNG export.
            </p>
          </div>
        </div>

        {/* Export & Sharing Strip */}
        <div className="mt-10 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white px-6 py-4 shadow-xs">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Box className="h-4.5 w-4.5 text-blue-600" />
            <span>Export &amp; share anywhere:</span>
          </div>
          <div className="flex flex-wrap gap-2 text-xs font-semibold text-slate-700">
            {[
              [FileImage, 'PNG Blueprint'],
              [FileText, 'PDF Sheet'],
              [FileCode2, 'SVG CAD'],
              [Box, '3D OBJ'],
              [FileSpreadsheet, 'BOQ CSV'],
              [FileJson, 'JSON Backup'],
              [Link2, 'Client /view Link'],
            ].map(([Icon, lbl]) => {
              const IconComp = Icon as React.FC<{ className?: string }>;
              return (
                <span
                  key={lbl as string}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1"
                >
                  <IconComp className="h-3.5 w-3.5 text-slate-600" />
                  {lbl as string}
                </span>
              );
            })}
          </div>
        </div>
      </section>

      {/* Final Conversion CTA */}
      <section className="border-t border-slate-200 bg-blue-600 py-14 text-white">
        <div className="mx-auto flex max-w-5xl flex-col items-center px-4 text-center sm:px-6">
          <h2 className="text-3xl font-extrabold tracking-[-0.02em] sm:text-4xl">
            Ready to design a smarter Indian home?
          </h2>
          <p className="mt-2.5 max-w-xl text-sm text-blue-100 sm:text-base">
            Open the studio in seconds, start from a 30×40 demo plan, or let AI
            draft your first layout from a single prompt.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              to={user ? '/dashboard' : '/signup'}
              className="inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3 text-sm font-bold text-blue-700 shadow-md transition hover:bg-blue-50"
            >
              <span>{user ? 'Go to Dashboard' : 'Launch Studio Free'}</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
            <button
              type="button"
              onClick={handleTryDemo}
              className="inline-flex items-center gap-2 rounded-xl border border-blue-300 bg-blue-700 px-6 py-3 text-sm font-bold text-white transition hover:bg-blue-800 cursor-pointer"
            >
              <span>Explore Live Demo</span>
            </button>
          </div>
        </div>
      </section>

      {/* Clean Footer */}
      <footer className="border-t border-slate-200 bg-slate-50 py-8">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 sm:flex-row sm:px-6 lg:px-8">
          <div className="flex items-center gap-2">
            <BrandMark />
            <span className="text-sm font-bold text-slate-900">DraftSpace</span>
          </div>
          <p className="text-xs text-slate-500">
            2D CAD · Real-Time 3D · AI Vastu Guru · NBC India · Live BOQ
          </p>
        </div>
      </footer>
    </div>
  );
};
