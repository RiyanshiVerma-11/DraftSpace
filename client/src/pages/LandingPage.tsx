import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  Camera,
  CheckCircle2,
  Compass,
  DoorOpen,
  FileSpreadsheet,
  FileText,
  Footprints,
  Home,
  IndianRupee,
  Link2,
  MessageCircle,
  Play,
  Ruler,
  ShieldCheck,
  Sparkles,
  Sun,
  Users,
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

const MINI_TIERS = [
  {
    id: 'eco',
    label: 'Budget Build',
    budget: '₹15.0 Lakh',
    rate: '₹1,250 / sq ft',
    floor: 'Smooth Concrete / Vitrified wet rooms',
    wall: 'Crisp White Wall Paint',
    furniture: 'Smart Laminate Finish',
    save: 'Save ₹20.4 Lakh vs Luxury',
  },
  {
    id: 'std',
    label: 'Standard Home',
    budget: '₹19.8 Lakh',
    rate: '₹1,650 / sq ft',
    floor: 'Porcelain Tiles & Terrazzo Hall',
    wall: 'Warm Cream Finish',
    furniture: 'Natural Oak Wood Finish',
    save: 'Save ₹15.6 Lakh vs Luxury',
  },
  {
    id: 'pre',
    label: 'Premium Look',
    budget: '₹26.4 Lakh',
    rate: '₹2,200 / sq ft',
    floor: 'Wooden Bedrooms & Marble Hall',
    wall: 'Designer Sage Plaster',
    furniture: 'Rich Walnut Finish',
    save: 'Save ₹9.0 Lakh vs Luxury',
  },
  {
    id: 'lux',
    label: 'Luxury',
    budget: '₹35.4 Lakh',
    rate: '₹2,950 / sq ft',
    floor: 'Italian Marble & Walnut Flooring',
    wall: 'Exposed Brick Accent Walls',
    furniture: 'Teak & Velvet Designer Pieces',
    save: 'Top-of-the-line Finishes',
  },
];

const VASTU_SAMPLE_QA = [
  {
    id: 'bed',
    questionEn: 'Where should bed & wardrobe go in Master Bedroom?',
    questionHinglish: 'Master Bedroom mein bed aur almira kahan rakhein?',
    goodEn: {
      title: 'Room Zone',
      badge: 'South-West ✓',
      text: 'Rear South-West corner gives stability & privacy.',
    },
    goodHinglish: {
      title: 'Room ki Jagah',
      badge: 'South-West ✓',
      text: 'Peeche South-West corner stability aur privacy deta hai.',
    },
    fixEn: {
      title: 'Bed & Wardrobe',
      badge: 'Head: North → South',
      text: 'Keep pillow toward South or West, and heavy wardrobe on West/South wall.',
    },
    fixHinglish: {
      title: 'Bed & Almira',
      badge: 'Sir: North → South',
      text: 'Bed ka sir South ya West mein rakhein, aur heavy almira South/West deewar par.',
    },
  },
  {
    id: 'wc',
    questionEn: 'Which way should I face while sitting in the washroom?',
    questionHinglish: 'Washroom mein baithte waqt kis taraf face hona chahiye?',
    goodEn: {
      title: 'Washroom Zone',
      badge: 'North-West ✓',
      text: 'North-West is clean and keeps drainage away from North-East.',
    },
    goodHinglish: {
      title: 'Washroom Zone',
      badge: 'North-West ✓',
      text: 'North-West washroom ke liye sahi jagah maani jaati hai.',
    },
    fixEn: {
      title: 'WC Seat Direction',
      badge: 'Face North or South',
      text: 'Rotate toilet seat so you face North or South while seated (avoid East).',
    },
    fixHinglish: {
      title: 'WC Seat ki Disha',
      badge: 'North ya South face',
      text: 'Seat aisi rakhein ki baithte waqt chehra North ya South ho (East avoid karein).',
    },
  },
  {
    id: 'mandir',
    questionEn: 'Where should the Pooja Mandir & stairs be placed?',
    questionHinglish: 'Pooja Mandir aur seedhi (stairs) kahan honi chahiye?',
    goodEn: {
      title: 'Pooja Mandir',
      badge: 'North-East · Face East ✓',
      text: 'Keep Mandir in Ishanya corner so you face East or North while praying.',
    },
    goodHinglish: {
      title: 'Pooja Mandir',
      badge: 'North-East · Mukh East ✓',
      text: 'Mandir North-East mein rakhein taaki pooja karte waqt East ya North mukh ho.',
    },
    fixEn: {
      title: 'Staircase',
      badge: 'South / West · Clockwise',
      text: 'Place stairs in South or West climbing clockwise — never put Mandir or WC underneath.',
    },
    fixHinglish: {
      title: 'Seedhi (Stairs)',
      badge: 'South / West · Clockwise',
      text: 'Stairs South ya West mein clockwise upar rakhein — neeche Mandir ya WC na banayein.',
    },
  },
];

export const LandingPage: React.FC = () => {
  const { user, loginDemo } = useAuthStore();
  const navigate = useNavigate();

  const [previewConfig, setPreviewConfig] = useState<ProjectConfig>(() =>
    getDefaultConfigForUnit('ft')
  );
  const [demoLoading, setDemoLoading] = useState(false);
  const [qaIndex, setQaIndex] = useState(0);
  const [qaLang, setQaLang] = useState<'hinglish' | 'en'>('hinglish');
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

  const applyPreset = (
    b: number,
    l: number,
    u: UnitType,
    f: FacingDirection,
    shape: PlotShapeType
  ) => {
    setPreviewConfig((prev) => ({
      ...prev,
      unit: u,
      breadthMm: toMm(b, u),
      lengthMm: toMm(l, u),
      facing: f,
      plotShape: shape,
    }));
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
  const activeQa = VASTU_SAMPLE_QA[qaIndex];

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <Navbar />

      {/* HERO — Plain-English Promise + Live Interactive Plot Tester */}
      <section className="relative overflow-hidden border-b border-slate-200 bg-gradient-to-b from-slate-50 via-white to-white">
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
            {/* Left Consumer-Friendly Hero Stack */}
            <div className="lg:col-span-5">
              <div className="inline-flex items-center gap-2 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-bold text-amber-900">
                <Sparkles className="h-3.5 w-3.5 text-amber-600" />
                <span>Made for Indian families · No design skills needed</span>
              </div>

              <h1 className="mt-4 text-[clamp(2.2rem,3.8vw,3.4rem)] font-extrabold leading-[1.07] tracking-[-0.03em] text-slate-950">
                See your dream home in 3D before you lay a single brick.
              </h1>

              <p className="mt-4 text-[15.5px] leading-relaxed text-slate-700">
                Enter your plot size, arrange rooms and a Pooja Mandir, ask our
                Vastu Guru in plain English or Hinglish, check room costs in ₹
                Lakhs, and walk inside your home on any screen.
              </p>

              {/* Big Clear CTAs */}
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Link
                  to={user ? '/dashboard' : '/signup'}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-6 py-3.5 text-sm font-bold text-white shadow-md transition hover:bg-blue-700 active:scale-[0.99]"
                >
                  <span>{user ? 'Open My Home Plans' : 'Design Your Home Free'}</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <button
                  type="button"
                  disabled={demoLoading}
                  onClick={handleTryDemo}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3.5 text-sm font-bold text-slate-900 shadow-xs transition hover:border-blue-400 hover:bg-slate-50 active:scale-[0.99] disabled:opacity-60 cursor-pointer"
                >
                  <span>
                    {demoLoading ? 'Opening demo...' : 'Try a Ready 30×40 Home'}
                  </span>
                </button>
              </div>

              {/* Trust / Outcome Badges */}
              <div className="mt-7 grid grid-cols-3 gap-3 border-t border-slate-200 pt-5">
                <div>
                  <div className="text-sm font-extrabold text-slate-950">
                    Vastu Check
                  </div>
                  <div className="text-xs font-medium text-slate-600">
                    Bed, WC &amp; Mandir tips
                  </div>
                </div>
                <div>
                  <div className="text-sm font-extrabold text-slate-950">
                    ₹ Cost Control
                  </div>
                  <div className="text-xs font-medium text-slate-600">
                    Slide budget in Lakhs
                  </div>
                </div>
                <div>
                  <div className="text-sm font-extrabold text-slate-950">
                    Walk in 3D
                  </div>
                  <div className="text-xs font-medium text-slate-600">
                    Test space with people
                  </div>
                </div>
              </div>
            </div>

            {/* Right Interactive Live Plot Preview with Quick Home Presets */}
            <div className="lg:col-span-7">
              <div className="overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-[0_24px_60px_-20px_rgba(15,23,42,0.18)]">
                {/* 1-Click Popular Indian Plot Presets */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
                  <span className="text-xs font-bold text-slate-900">
                    Try your own plot size:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => applyPreset(30, 40, 'ft', 'east', 'rectangle')}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-800 hover:border-blue-500 hover:text-blue-700 cursor-pointer"
                    >
                      30×40 ft (East)
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPreset(20, 50, 'ft', 'west', 'rectangle')}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-800 hover:border-blue-500 hover:text-blue-700 cursor-pointer"
                    >
                      20×50 ft (West)
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPreset(40, 40, 'ft', 'north', 'l-shape')}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-800 hover:border-blue-500 hover:text-blue-700 cursor-pointer"
                    >
                      40×40 L-Shape
                    </button>
                  </div>
                </div>

                {/* Friendly Controls Strip */}
                <div className="grid grid-cols-2 gap-2.5 border-b border-slate-200 bg-white px-4 py-2.5 text-xs sm:grid-cols-5">
                  <label className="flex flex-col gap-1">
                    <span className="text-[10.5px] font-bold text-slate-600">
                      Width ({previewConfig.unit})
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
                      className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 font-bold text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="text-[10.5px] font-bold text-slate-600">
                      Depth ({previewConfig.unit})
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
                      className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 font-bold text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none"
                    />
                  </label>

                  <div className="flex flex-col gap-1">
                    <span className="text-[10.5px] font-bold text-slate-600">
                      Unit
                    </span>
                    <select
                      value={previewConfig.unit}
                      onChange={(e) =>
                        setPreviewConfig((prev) => ({
                          ...prev,
                          unit: e.target.value as UnitType,
                        }))
                      }
                      className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-1 font-bold text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none"
                    >
                      {UNITS.map((u) => (
                        <option key={u} value={u}>
                          {u === 'ft'
                            ? 'Feet (ft)'
                            : u === 'm'
                              ? 'Meters (m)'
                              : u}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-col gap-1">
                    <span className="text-[10.5px] font-bold text-slate-600">
                      Road Facing
                    </span>
                    <div className="inline-flex rounded-lg border border-slate-300 bg-slate-50 p-0.5">
                      {FACINGS.map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() =>
                            setPreviewConfig((prev) => ({ ...prev, facing: f }))
                          }
                          className={`flex-1 rounded-md py-1 text-[10.5px] font-bold transition cursor-pointer ${
                            previewConfig.facing === f
                              ? 'bg-amber-600 text-white'
                              : 'text-slate-700 hover:bg-white'
                          }`}
                        >
                          {f[0].toUpperCase()}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="col-span-2 flex flex-col justify-end sm:col-span-1">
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
                      className="flex items-center justify-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1.5 text-[11px] font-bold text-amber-950 hover:bg-amber-100 cursor-pointer"
                    >
                      <Sun className="h-3.5 w-3.5 text-amber-600" />
                      <span>
                        {previewConfig.orientationMode === 'front-bottom'
                          ? 'Road Bottom'
                          : 'North Top'}
                      </span>
                    </button>
                  </div>
                </div>

                <LiveScaledPreview
                  config={previewConfig}
                  className="h-[325px] border-0 lg:h-[355px]"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 1 — How It Works in 3 Simple Steps */}
      <section
        id="how-it-works"
        className="border-b border-slate-200 bg-slate-50 py-14"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-3xl font-extrabold tracking-[-0.02em] text-slate-950">
              How it works in 3 easy steps
            </h2>
            <p className="mt-2 text-sm text-slate-600 sm:text-base">
              Whether you are planning your own house or discussing changes with
              an architect, everything stays crystal clear.
            </p>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {[
              {
                step: '1',
                icon: Ruler,
                color: 'bg-blue-600 text-white',
                title: 'Enter your plot or describe your rooms',
                desc: 'Pick width, length, and road facing (East, West, North, South) — or just type "30x40 2BHK with Puja room" and let AI draft it.',
              },
              {
                step: '2',
                icon: Compass,
                color: 'bg-amber-600 text-white',
                title: 'Check Vastu, space & cost automatically',
                desc: 'Tap any room to see Vastu advice in plain English or Hinglish, check room sizes, and drag your budget slider to pick finishes.',
              },
              {
                step: '3',
                icon: Footprints,
                color: 'bg-emerald-700 text-white',
                title: 'Walk inside in 3D & share with family',
                desc: 'See how bright your hall looks at 9 AM sun, place human figures to feel real space, and send a 3D tour link on WhatsApp.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.step}
                  className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
                >
                  <div className="flex items-center justify-between">
                    <div
                      className={`flex h-10 w-10 items-center justify-center rounded-xl ${item.color}`}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <span className="text-xs font-extrabold text-slate-400">
                      STEP {item.step}
                    </span>
                  </div>
                  <h3 className="mt-4 text-lg font-bold text-slate-950">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    {item.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* SECTION 2 — Interactive Playgrounds: Ask Vastu Guru + Live Budget Slider */}
      <section id="vastu-budget" className="bg-slate-950 py-16 text-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h2 className="text-3xl font-extrabold tracking-[-0.02em] sm:text-4xl">
              Try our smartest Indian-home features right here.
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-300 sm:text-base">
              Ask real Vastu questions families worry about, see how a safe copy
              protects your drawing, and slide your budget to preview finishes.
            </p>
          </div>

          <div className="mt-10 grid gap-8 lg:grid-cols-2">
            {/* Interactive Vastu Chatbot Simulator */}
            <div className="flex flex-col justify-between rounded-2xl border border-slate-700 bg-white p-5 text-slate-900 shadow-2xl">
              <div>
                <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3">
                  <div className="flex items-center gap-2">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-orange-700 text-white">
                      <MessageCircle className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="text-sm font-extrabold text-slate-950">
                        Ask Vastu Guru (Click a Question)
                      </div>
                      <div className="text-xs font-medium text-slate-600">
                        Understands your exact rooms, beds, WC &amp; Mandir
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setQaLang((l) => (l === 'hinglish' ? 'en' : 'hinglish'))
                    }
                    className="rounded-lg border border-slate-400 bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-900 hover:bg-slate-200 cursor-pointer"
                  >
                    {qaLang === 'hinglish' ? 'Switch to English' : 'Hinglish'}
                  </button>
                </div>

                {/* Clickable Homeowner Questions */}
                <div className="mt-3 flex flex-col gap-1.5">
                  {VASTU_SAMPLE_QA.map((q, idx) => (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => setQaIndex(idx)}
                      className={`rounded-xl border px-3 py-2 text-left text-xs font-bold transition cursor-pointer ${
                        qaIndex === idx
                          ? 'border-orange-600 bg-orange-700 text-white'
                          : 'border-slate-300 bg-slate-50 text-slate-800 hover:border-orange-400'
                      }`}
                    >
                      {qaLang === 'hinglish' ? q.questionHinglish : q.questionEn}
                    </button>
                  ))}
                </div>

                {/* Clear Structured Answer */}
                <div className="mt-4 space-y-2 text-xs">
                  {(() => {
                    const g =
                      qaLang === 'hinglish' ? activeQa.goodHinglish : activeQa.goodEn;
                    const f =
                      qaLang === 'hinglish' ? activeQa.fixHinglish : activeQa.fixEn;
                    return (
                      <>
                        <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3">
                          <div className="flex flex-wrap items-center gap-1.5 font-bold text-emerald-950">
                            <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                            <span>{g.title}</span>
                            <span className="rounded bg-emerald-200 px-1.5 py-0.5 text-[10.5px]">
                              {g.badge}
                            </span>
                          </div>
                          <p className="mt-1 font-medium text-slate-800">
                            {g.text}
                          </p>
                        </div>

                        <div className="rounded-xl border border-rose-300 bg-rose-50 p-3">
                          <div className="flex flex-wrap items-center gap-1.5 font-bold text-rose-950">
                            <AlertTriangle className="h-4 w-4 text-rose-700" />
                            <span>{f.title}</span>
                            <span className="rounded bg-amber-200 px-1.5 py-0.5 text-[10.5px] text-amber-950">
                              {f.badge}
                            </span>
                          </div>
                          <p className="mt-1 font-medium text-slate-900">
                            {f.text}
                          </p>
                        </div>
                      </>
                    );
                  })()}
                </div>
              </div>

              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700">
                Safe Compare: Applying fixes creates a <strong>separate copy</strong> side-by-side — your original drawing is never touched!
              </div>
            </div>

            {/* Interactive Budget Slider + Finish Comparison */}
            <div className="flex flex-col justify-between rounded-2xl border border-slate-700 bg-white p-5 text-slate-900 shadow-2xl">
              <div>
                <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-700 text-white">
                    <IndianRupee className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-sm font-extrabold text-slate-950">
                      Live Budget Control (Drag the Slider)
                    </div>
                    <div className="text-xs font-medium text-slate-600">
                      See what finishes fit your wallet for a 1,200 sq ft home
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex items-baseline justify-between">
                  <span className="text-3xl font-extrabold text-emerald-800">
                    {activeTier.budget}
                  </span>
                  <span className="rounded-full border border-emerald-400 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-900">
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
                  aria-label="Preview construction budget tier"
                />

                <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {MINI_TIERS.map((t, idx) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setDemoTierIdx(idx)}
                      className={`rounded-xl border py-1.5 text-xs font-bold transition cursor-pointer ${
                        demoTierIdx === idx
                          ? 'border-emerald-700 bg-emerald-700 text-white'
                          : 'border-slate-300 bg-slate-50 text-slate-800 hover:bg-slate-200'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                <div className="mt-4 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="font-bold text-slate-600">Flooring:</span>
                    <span className="font-bold text-slate-950 text-right">
                      {activeTier.floor}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="font-bold text-slate-600">Walls:</span>
                    <span className="font-bold text-slate-950 text-right">
                      {activeTier.wall}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="font-bold text-slate-600">Woodwork:</span>
                    <span className="font-bold text-slate-950 text-right">
                      {activeTier.furniture}
                    </span>
                  </div>
                  <div className="border-t border-slate-200 pt-2 font-extrabold text-emerald-800">
                    {activeTier.save}
                  </div>
                </div>
              </div>

              <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-950">
                Inside the studio, dragging this slider swaps floors, walls &amp;
                furniture live across your entire 3D walkthrough!
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 3 — Everyday Homeowner Tools (Zero Technical Jargon) */}
      <section id="features" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <h2 className="text-3xl font-extrabold tracking-[-0.02em] text-slate-950">
            Every smart check a family needs before building.
          </h2>
          <p className="mt-2 text-sm text-slate-600 sm:text-base">
            Simple tools designed so you can spot cramped rooms, hot walls, and
            awkward furniture long before construction starts.
          </p>
        </div>

        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[
            {
              icon: Home,
              badgeBg: 'bg-amber-100 text-amber-800',
              title: '3D Puja Mandir & Real Size Edit',
              desc: 'Place a detailed Indian Puja Temple with custom width, depth, and height — see the exact Shikhara & bells inside 3D walk mode.',
            },
            {
              icon: Users,
              badgeBg: 'bg-blue-100 text-blue-700',
              title: 'Add People to Test Walking Space',
              desc: 'Drop standing, walking, seated, or child figures into any room so you immediately know if a passage or bedroom feels tight.',
            },
            {
              icon: ArrowLeftRight,
              badgeBg: 'bg-indigo-100 text-indigo-700',
              title: 'Hold & Drag to Swap Rooms',
              desc: 'Want to switch Bedroom 3 with Room 5? Just hold and drag — furniture, kitchen counters, and switches move along automatically.',
            },
            {
              icon: DoorOpen,
              badgeBg: 'bg-emerald-100 text-emerald-700',
              title: 'Move Any Door Across Walls',
              desc: 'Changed your mind about an entry? Drag any door or window from one wall onto another without redrawing the room.',
            },
            {
              icon: ShieldCheck,
              badgeBg: 'bg-rose-100 text-rose-700',
              title: 'Govt Size & Summer Heat Check',
              desc: 'Instantly spot bedrooms or kitchens that are too small by Indian standards, plus which West-facing rooms need extra shading.',
            },
            {
              icon: Play,
              badgeBg: 'bg-violet-100 text-violet-700',
              title: 'Voice-Guided Tour & AI Room Photo',
              desc: 'Let DraftSpace walk your family room-by-room with spoken voiceover, or turn a 3D angle into a realistic Indian-style photo.',
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.title}
                className="rounded-2xl border border-slate-200 bg-slate-50 p-6 transition hover:border-blue-300 hover:bg-white hover:shadow-md"
              >
                <div
                  className={`flex h-10 w-10 items-center justify-center rounded-xl ${card.badgeBg}`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-base font-extrabold text-slate-950">
                  {card.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                  {card.desc}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* SECTION 4 — Share with Family & Hand Off to Contractor */}
      <section
        id="share"
        className="border-t border-slate-200 bg-slate-50 py-14"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid items-center gap-8 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <h2 className="text-2xl font-extrabold tracking-[-0.02em] text-slate-950 sm:text-3xl">
                Ready for your family, architect &amp; contractor.
              </h2>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
                Download printable sheets for site work, cost tables to compare
                builder quotes, or send one link on WhatsApp so parents can
                explore in 3D from home.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:col-span-7">
              {[
                {
                  icon: FileText,
                  title: 'Printable Blueprint (PDF & Photo)',
                  sub: 'Clear room sizes for site contractors',
                },
                {
                  icon: FileSpreadsheet,
                  title: 'Cost & Material Sheet (Excel CSV)',
                  sub: 'Brickwork, paint, tiles & fittings estimate',
                },
                {
                  icon: Link2,
                  title: '1-Click Family 3D View Link',
                  sub: 'Anyone can view on phone — no login needed',
                },
                {
                  icon: Camera,
                  title: 'Interior Photo Previews (PNG)',
                  sub: 'Before/After AI renders & sun lighting',
                },
              ].map((ex) => {
                const Icon = ex.icon;
                return (
                  <div
                    key={ex.title}
                    className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                      <Icon className="h-4.5 w-4.5" />
                    </div>
                    <div>
                      <div className="text-sm font-bold text-slate-950">
                        {ex.title}
                      </div>
                      <div className="text-xs font-medium text-slate-600">
                        {ex.sub}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* FINAL CONVERSION BANNER */}
      <section className="bg-blue-600 py-14 text-white">
        <div className="mx-auto flex max-w-4xl flex-col items-center px-4 text-center sm:px-6">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-blue-700 px-3 py-1 text-xs font-bold text-blue-100">
            <Wind className="h-3.5 w-3.5" />
            <span>Takes under 2 minutes to start</span>
          </div>
          <h2 className="mt-3 text-3xl font-extrabold tracking-[-0.02em] sm:text-4xl">
            Build with confidence, zero guesswork.
          </h2>
          <p className="mt-2.5 max-w-xl text-sm text-blue-100 sm:text-base">
            Open the ready 30×40 demo home right now or draw your own plot from
            scratch — free in your browser.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              to={user ? '/dashboard' : '/signup'}
              className="inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3.5 text-sm font-bold text-blue-700 shadow-md transition hover:bg-blue-50"
            >
              <span>{user ? 'Open Workspace' : 'Start Free Studio'}</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
            <button
              type="button"
              onClick={handleTryDemo}
              className="inline-flex items-center gap-2 rounded-xl border border-blue-300 bg-blue-700 px-6 py-3.5 text-sm font-bold text-white transition hover:bg-blue-800 cursor-pointer"
            >
              <span>Explore 30×40 Demo Plan</span>
            </button>
          </div>
        </div>
      </section>

      {/* CLEAN FOOTER */}
      <footer className="border-t border-slate-200 bg-white py-8">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 sm:flex-row sm:px-6 lg:px-8">
          <div className="flex items-center gap-2">
            <BrandMark className="h-7 w-7" />
            <span className="text-sm font-extrabold text-slate-900">
              DraftSpace
            </span>
          </div>
          <p className="text-xs font-medium text-slate-600">
            Floor Plans · Live 3D Walkthrough · Vastu Guru · Budget Optimizer · NBC Checks
          </p>
        </div>
      </footer>
    </div>
  );
};
