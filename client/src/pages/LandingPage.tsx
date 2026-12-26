import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  Box,
  Compass,
  Layers,
  PencilRuler,
  Ruler,
  Shapes,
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

const UNITS: UnitType[] = ['ft', 'cm', 'm', 'in'];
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
    <div className="min-h-screen bg-[#FAF9F6] text-[#0F172A]">
      <Navbar />

      {/* Hero Section with Full-Bleed Studio Desk Backdrop & Light Gradient Scrim */}
      <section className="relative overflow-hidden border-b border-[#0F172A]/[0.08]">
        <img
          src="/hero-bg.png"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-right select-none"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              'linear-gradient(90deg, rgba(250, 249, 246, 0.92) 0%, rgba(250, 249, 246, 0.78) 46%, rgba(250, 249, 246, 0.55) 100%)',
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-24"
          style={{
            background:
              'linear-gradient(180deg, rgba(250, 249, 246, 0) 0%, #FAF9F6 100%)',
          }}
        />

        <div className="relative mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:items-center lg:gap-12 lg:px-8 lg:py-20">
          <div className="lg:col-span-5">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#0F172A]/[0.08] bg-white/90 px-3.5 py-1.5 text-xs font-medium text-[#475569] shadow-2xs backdrop-blur-xs">
              <Compass className="h-3.5 w-3.5 text-[#2563EB]" />
              <span>Multi-unit 2D &amp; 3D Architectural Drafting</span>
            </div>

            <h1 className="mt-6 text-4xl font-extrabold tracking-[-0.025em] text-[#0F172A] sm:text-5xl sm:leading-[1.08]">
              Precision floor plans from plot dimensions to finished rooms.
            </h1>

            <p className="mt-5 max-w-xl text-base leading-relaxed text-[#475569]">
              Set your exact length, breadth, unit (cm, inches, feet, or meters),
              sun-facing orientation, and inward boundary and inner wall widths.
              Watch your scaled footprint update immediately, then draw walls freely
              or place L-shaped, square, and rectangular rooms.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                to={user ? '/dashboard' : '/signup'}
                className="rounded-lg bg-[#2563EB] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
              >
                {user ? 'Open your workspace' : 'Create a floor plan'}
              </Link>
              <button
                type="button"
                disabled={demoLoading}
                onClick={handleTryDemo}
                className="rounded-lg border border-[#0F172A]/[0.12] bg-white/90 px-5 py-3 text-sm font-semibold text-[#0F172A] shadow-2xs backdrop-blur-xs transition hover:border-[#0F172A]/25 hover:bg-white active:scale-[0.99] disabled:opacity-60"
              >
                {demoLoading ? 'Opening demo...' : 'Try live demo account'}
              </button>
            </div>

            <dl className="mt-10 grid grid-cols-3 gap-4 border-t border-[#0F172A]/[0.08] pt-6">
              <div>
                <dt className="text-xs font-medium text-[#475569]">Units</dt>
                <dd className="font-mono-tabular mt-1 text-sm font-semibold text-[#0F172A]">
                  ft / in / cm / m
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-[#475569]">Wall control</dt>
                <dd className="font-mono-tabular mt-1 text-sm font-semibold text-[#0F172A]">
                  Inward boundary
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-[#475569]">Deliverables</dt>
                <dd className="font-mono-tabular mt-1 text-sm font-semibold text-[#0F172A]">
                  2D, 3D &amp; PDF
                </dd>
              </div>
            </dl>
          </div>

          {/* Interactive Live Mini-Canvas styled as Frosted Architectural Vellum */}
          <div className="lg:col-span-7">
            <div className="overflow-hidden rounded-2xl border border-white/90 bg-white/85 ring-1 ring-[#0F172A]/[0.08] shadow-[0_20px_50px_-12px_rgba(15,23,42,0.08)] backdrop-blur-md">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#0F172A]/[0.08] bg-[#FAF9F6]/90 px-4 py-3">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#2563EB]" />
                  <span className="text-xs font-semibold text-[#0F172A]">
                    Interactive Plot Scale Preview
                  </span>
                </div>

                {/* Live toggles right in the hero */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-lg border border-[#0F172A]/[0.08] bg-white p-0.5">
                    {UNITS.map((u) => (
                      <button
                        key={u}
                        type="button"
                        onClick={() => handleUnitSwitch(u)}
                        className={`font-mono-tabular rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                          previewConfig.unit === u
                            ? 'bg-[#2563EB] text-white shadow-2xs'
                            : 'text-[#475569] hover:text-[#0F172A]'
                        }`}
                      >
                        {u}
                      </button>
                    ))}
                  </div>

                  <div className="inline-flex rounded-lg border border-[#0F172A]/[0.08] bg-white p-0.5">
                    {FACINGS.map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => handleFacingSwitch(f)}
                        className={`font-mono-tabular rounded-md px-2 py-1 text-xs font-semibold transition ${
                          previewConfig.facing === f
                            ? 'bg-[#0F172A] text-white shadow-2xs'
                            : 'text-[#475569] hover:text-[#0F172A]'
                        }`}
                      >
                        {f[0].toUpperCase()}
                      </button>
                    ))}
                  </div>

                  <div className="inline-flex rounded-lg border border-[#0F172A]/[0.08] bg-white p-0.5">
                    <button
                      type="button"
                      onClick={() => handleShapeSwitch('rectangle')}
                      className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                        previewConfig.plotShape === 'rectangle'
                          ? 'bg-[#0F172A] text-white shadow-2xs'
                          : 'text-[#475569] hover:text-[#0F172A]'
                      }`}
                    >
                      Rect
                    </button>
                    <button
                      type="button"
                      onClick={() => handleShapeSwitch('l-shape')}
                      className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                        previewConfig.plotShape === 'l-shape'
                          ? 'bg-[#0F172A] text-white shadow-2xs'
                          : 'text-[#475569] hover:text-[#0F172A]'
                      }`}
                    >
                      L-Shape
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 border-b border-[#0F172A]/[0.08] bg-white/95 px-4 py-3 text-xs sm:grid-cols-4">
                <label className="flex flex-col gap-1">
                  <span className="font-medium text-[#475569]">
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
                    className="font-mono-tabular rounded-md border border-[#0F172A]/[0.12] bg-[#FAF9F6] px-2.5 py-1.5 font-medium text-[#0F172A] transition focus:border-[#2563EB] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-medium text-[#475569]">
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
                    className="font-mono-tabular rounded-md border border-[#0F172A]/[0.12] bg-[#FAF9F6] px-2.5 py-1.5 font-medium text-[#0F172A] transition focus:border-[#2563EB] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-medium text-[#475569]">
                    Boundary wall ({previewConfig.unit})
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
                    className="font-mono-tabular rounded-md border border-[#0F172A]/[0.12] bg-[#FAF9F6] px-2.5 py-1.5 font-medium text-[#0F172A] transition focus:border-[#2563EB] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20"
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
                    className="flex items-center justify-center gap-1.5 rounded-md border border-[#D97706]/25 bg-[#FEF3C7]/60 px-2.5 py-1.5 font-semibold text-[#B45309] transition hover:bg-[#FEF3C7] active:scale-[0.99]"
                  >
                    <Sun className="h-3.5 w-3.5 text-[#D97706]" />
                    <span>
                      {previewConfig.orientationMode === 'front-bottom'
                        ? 'Front Bottom'
                        : 'North Top'}
                    </span>
                  </button>
                </div>
              </div>

              <LiveScaledPreview
                config={previewConfig}
                className="h-[370px] rounded-none border-0"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Capabilities — Asymmetric 2x2 Architectural Bento Grid */}
      <section id="features" className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <h2 className="text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
            Built for architectural accuracy from the first wall
          </h2>
          <p className="mt-3 text-base leading-relaxed text-[#475569]">
            Every measurement stays stored at millimeter precision underneath, so
            switching between feet, inches, centimeters, and meters never breaks
            alignment.
          </p>
        </div>

        <div className="mt-10 grid gap-5 lg:grid-cols-12">
          {/* Card 1: Multi-Unit Precision + Architectural Scale Ruler Micro-Graphic */}
          <div className="flex flex-col justify-between rounded-2xl border border-[#0F172A]/[0.08] bg-white p-6 transition hover:-translate-y-0.5 hover:border-[#0F172A]/[0.16] hover:shadow-[0_14px_34px_-14px_rgba(15,23,42,0.08)] lg:col-span-7">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#2563EB]/15 bg-blue-50/70 text-[#2563EB]">
                  <Ruler className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-lg font-semibold text-[#0F172A]">
                  Any unit, zero drift
                </h3>
                <p className="mt-2 max-w-md text-sm leading-relaxed text-[#475569]">
                  Start in cm, inches, feet, or meters and convert your whole floor
                  plan live at any moment.
                </p>
              </div>
              <span className="font-mono-tabular hidden shrink-0 rounded-md border border-[#0F172A]/[0.08] bg-[#FAF9F6] px-2.5 py-1 text-[11px] font-medium text-[#475569] sm:inline-block">
                0.01 mm precision
              </span>
            </div>

            {/* Scale Ruler Architectural Diagram */}
            <div className="mt-6 rounded-xl border border-[#0F172A]/[0.08] bg-[#FAF9F6] p-4">
              <div className="flex items-center justify-between font-mono-tabular text-[11px] font-medium text-[#475569]">
                <span>0 ft</span>
                <span className="text-[#2563EB]">10 ft = 304.8 cm</span>
                <span>20 ft = 6.096 m</span>
              </div>
              <svg
                viewBox="0 0 460 36"
                className="mt-2 w-full"
                aria-hidden="true"
              >
                <line
                  x1="0"
                  y1="26"
                  x2="460"
                  y2="26"
                  stroke="#0F172A"
                  strokeOpacity="0.2"
                  strokeWidth="1"
                />
                {Array.from({ length: 25 }, (_, idx) => {
                  const x = 6 + idx * 18.6;
                  const major = idx % 6 === 0;
                  const med = idx % 3 === 0;
                  const yTop = major ? 6 : med ? 13 : 19;
                  return (
                    <line
                      key={idx}
                      x1={x}
                      y1={yTop}
                      x2={x}
                      y2="26"
                      stroke={major ? '#2563EB' : '#0F172A'}
                      strokeOpacity={major ? 0.85 : 0.25}
                      strokeWidth={major ? 1.5 : 1}
                    />
                  );
                })}
                <line
                  x1="6"
                  y1="8"
                  x2="229.2"
                  y2="8"
                  stroke="#2563EB"
                  strokeWidth="1.5"
                />
                <circle cx="6" cy="8" r="2.5" fill="#2563EB" />
                <circle cx="229.2" cy="8" r="2.5" fill="#2563EB" />
              </svg>
            </div>
          </div>

          {/* Card 2: Facing & Sunlight Path + Compass Solar Arc Graphic */}
          <div className="flex flex-col justify-between rounded-2xl border border-[#0F172A]/[0.08] bg-white p-6 transition hover:-translate-y-0.5 hover:border-[#0F172A]/[0.16] hover:shadow-[0_14px_34px_-14px_rgba(15,23,42,0.08)] lg:col-span-5">
            <div>
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#D97706]/20 bg-[#FEF3C7]/70 text-[#D97706]">
                <Sun className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-lg font-semibold text-[#0F172A]">
                Facing &amp; sunlight path
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#475569]">
                Set North, South, East, or West facing with front road at the
                bottom or rotate to North-up to inspect AM/Noon/PM sunlight.
              </p>
            </div>

            <div className="mt-6 rounded-xl border border-[#0F172A]/[0.08] bg-[#FAF9F6] p-4">
              <svg
                viewBox="0 0 320 96"
                className="w-full"
                aria-hidden="true"
              >
                <path
                  d="M 30 78 A 130 92 0 0 1 290 78"
                  fill="none"
                  stroke="#D97706"
                  strokeOpacity="0.45"
                  strokeWidth="1.5"
                  strokeDasharray="4 4"
                />
                <rect
                  x="118"
                  y="44"
                  width="84"
                  height="38"
                  fill="#FFFFFF"
                  stroke="#0F172A"
                  strokeWidth="1.6"
                />
                <text
                  x="160"
                  y="66"
                  textAnchor="middle"
                  fill="#0F172A"
                  fontSize="9.5"
                  fontFamily="JetBrains Mono, monospace"
                  fontWeight="600"
                >
                  FRONT ROAD
                </text>
                {[
                  { x: 48, y: 54, label: 'AM' },
                  { x: 160, y: 20, label: 'NOON' },
                  { x: 272, y: 54, label: 'PM' },
                ].map((pt) => (
                  <g key={pt.label}>
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r="10"
                      fill="#FEF3C7"
                      stroke="#D97706"
                      strokeOpacity="0.4"
                    />
                    <circle cx={pt.x} cy={pt.y} r="3.5" fill="#D97706" />
                    <text
                      x={pt.x}
                      y={pt.y - 14}
                      textAnchor="middle"
                      fill="#B45309"
                      fontSize="8.5"
                      fontFamily="JetBrains Mono, monospace"
                      fontWeight="600"
                    >
                      {pt.label}
                    </text>
                  </g>
                ))}
              </svg>
            </div>
          </div>

          {/* Card 3: Inward Wall Thickness + Section Cross-Section Diagram */}
          <div className="flex flex-col justify-between rounded-2xl border border-[#0F172A]/[0.08] bg-white p-6 transition hover:-translate-y-0.5 hover:border-[#0F172A]/[0.16] hover:shadow-[0_14px_34px_-14px_rgba(15,23,42,0.08)] lg:col-span-5">
            <div>
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#0F172A]/[0.08] bg-[#FAF9F6] text-[#0F172A]">
                <Layers className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-lg font-semibold text-[#0F172A]">
                Inward wall thickness
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#475569]">
                Outer boundary walls sit strictly inside your plot dimensions,
                with separate control for all interior partition walls.
              </p>
            </div>

            <div className="mt-6 rounded-xl border border-[#0F172A]/[0.08] bg-[#FAF9F6] p-4">
              <svg
                viewBox="0 0 320 92"
                className="w-full"
                aria-hidden="true"
              >
                {/* Plot outer property hairline */}
                <rect
                  x="26"
                  y="14"
                  width="268"
                  height="64"
                  fill="none"
                  stroke="#2563EB"
                  strokeWidth="1.25"
                  strokeDasharray="4 3"
                />
                {/* Boundary wall strictly inside plot */}
                <rect
                  x="26"
                  y="14"
                  width="268"
                  height="64"
                  fill="none"
                  stroke="#0F172A"
                  strokeWidth="10"
                  strokeOpacity="0.88"
                />
                <rect x="31" y="19" width="258" height="54" fill="#FFFFFF" />
                {/* Interior wall */}
                <line
                  x1="154"
                  y1="19"
                  x2="154"
                  y2="73"
                  stroke="#475569"
                  strokeWidth="5"
                />
                <text
                  x="92"
                  y="50"
                  textAnchor="middle"
                  fill="#0F172A"
                  fontSize="9"
                  fontFamily="JetBrains Mono, monospace"
                >
                  230 mm BOUNDARY
                </text>
                <text
                  x="224"
                  y="50"
                  textAnchor="middle"
                  fill="#2563EB"
                  fontSize="9"
                  fontFamily="JetBrains Mono, monospace"
                >
                  115 mm INNER
                </text>
              </svg>
            </div>
          </div>

          {/* Card 4: Free-draw & Shapes + Snap Grid & L-Shape Illustration */}
          <div className="flex flex-col justify-between rounded-2xl border border-[#0F172A]/[0.08] bg-white p-6 transition hover:-translate-y-0.5 hover:border-[#0F172A]/[0.16] hover:shadow-[0_14px_34px_-14px_rgba(15,23,42,0.08)] lg:col-span-7">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#2563EB]/15 bg-blue-50/70 text-[#2563EB]">
                  <PencilRuler className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-lg font-semibold text-[#0F172A]">
                  Free-draw &amp; shapes
                </h3>
                <p className="mt-2 max-w-md text-sm leading-relaxed text-[#475569]">
                  Draw custom walls with live length typing and magnetic
                  snapping, or place Square, Rectangle, and L-shaped enclosures.
                </p>
              </div>
              <span className="font-mono-tabular hidden shrink-0 rounded-md border border-[#0F172A]/[0.08] bg-[#FAF9F6] px-2.5 py-1 text-[11px] font-medium text-[#2563EB] sm:inline-block">
                Magnetic Snap · 45°/90°
              </span>
            </div>

            <div className="bg-cad-grid mt-6 rounded-xl border border-[#0F172A]/[0.08] bg-[#FAF9F6] p-4">
              <svg
                viewBox="0 0 460 92"
                className="w-full"
                aria-hidden="true"
              >
                {/* Rectangle Enclosure */}
                <rect
                  x="22"
                  y="14"
                  width="126"
                  height="64"
                  fill="#FFFFFF"
                  stroke="#0F172A"
                  strokeWidth="2.4"
                />
                {/* L-Shape Enclosure */}
                <path
                  d="M 188 14 H 264 V 44 H 314 V 78 H 188 Z"
                  fill="#FFFFFF"
                  stroke="#0F172A"
                  strokeWidth="2.4"
                />
                {/* Free-draw wall chain + magnetic snap guide */}
                <line
                  x1="348"
                  y1="78"
                  x2="438"
                  y2="78"
                  stroke="#0EA5E9"
                  strokeWidth="1"
                  strokeDasharray="4 3"
                />
                <polyline
                  points="356,64 356,24 428,24"
                  fill="none"
                  stroke="#2563EB"
                  strokeWidth="2.6"
                />
                {[
                  [356, 64],
                  [356, 24],
                  [428, 24],
                ].map(([cx, cy], idx) => (
                  <g key={idx}>
                    <circle
                      cx={cx}
                      cy={cy}
                      r="5"
                      fill="#FFFFFF"
                      stroke="#2563EB"
                      strokeWidth="1.8"
                    />
                  </g>
                ))}
                <rect
                  x="370"
                  y="6"
                  width="54"
                  height="14"
                  rx="3"
                  fill="#FFFFFF"
                  stroke="#0F172A"
                  strokeOpacity="0.16"
                />
                <text
                  x="397"
                  y="15.5"
                  textAnchor="middle"
                  fill="#2563EB"
                  fontSize="8.5"
                  fontFamily="JetBrains Mono, monospace"
                  fontWeight="600"
                >
                  12.5 ft
                </text>
              </svg>
            </div>
          </div>
        </div>
      </section>

      {/* Workflow — Stepped Architectural Timeline Connected by Dashed Drafting Rule */}
      <section
        id="workflow"
        className="border-y border-[#0F172A]/[0.08] bg-white py-20"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
                Four steps from empty plot to furnished 3D plan
              </h2>
              <p className="mt-2.5 text-base text-[#475569]">
                Guided setup locks down accurate site rules before you start
                partitioning rooms.
              </p>
            </div>
            <Link
              to={user ? '/dashboard' : '/signup'}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#2563EB] transition hover:text-blue-700"
            >
              <span>Launch workspace</span>
              <ArrowUpRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="relative mt-12">
            {/* Horizontal dashed drafting connector line behind step badges (desktop) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-5 right-12 left-5 hidden border-t border-dashed border-[#0F172A]/20 md:block"
            />

            <div className="grid gap-6 md:grid-cols-4">
              {[
                {
                  num: '01',
                  title: 'Dimensions & unit',
                  body: 'Pick cm, in, ft, m, or mm and enter your exact plot length and breadth.',
                },
                {
                  num: '02',
                  title: 'Facing & wall widths',
                  body: 'Choose East, West, North, or South facing plus boundary and inner wall widths.',
                },
                {
                  num: '03',
                  title: 'Draw walls & shapes',
                  body: 'Free-draw interior walls anywhere or drop Square, Rectangle, and L-Shape rooms.',
                },
                {
                  num: '04',
                  title: 'Doors, 3D & export',
                  body: 'Snap doors, windows, and scaled furniture, check 3D orbit view, and export PDF/SVG.',
                },
              ].map((step) => (
                <div
                  key={step.num}
                  className="relative flex flex-col rounded-2xl border border-[#0F172A]/[0.08] bg-[#FAF9F6] p-6 transition hover:border-[#0F172A]/[0.16] hover:bg-white"
                >
                  <div className="relative z-10 inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#2563EB]/25 bg-white font-mono-tabular text-xs font-bold text-[#2563EB] shadow-2xs">
                    {step.num}
                  </div>
                  <h3 className="mt-5 text-base font-semibold text-[#0F172A]">
                    {step.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#475569]">
                    {step.body}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Starter Templates with Top Architectural Blueprint / Isometric Preview Cards */}
      <section
        id="templates"
        className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8"
      >
        <div className="max-w-2xl">
          <h2 className="text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
            Ready-to-customize architectural footprints
          </h2>
          <p className="mt-2.5 text-base text-[#475569]">
            Open the demo workspace to inspect pre-built East-facing and
            L-shaped layouts or generate your own plot in seconds.
          </p>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-3">
          {[
            {
              title: 'East-Facing 30 × 40 ft Home',
              desc: 'Morning-sun frontage, 9 in inward boundary walls, 4.5 in interior partitions.',
              icon: Compass,
              meta: '1,200 sq ft · ft',
              preview: (
                <svg
                  viewBox="0 0 280 140"
                  className="h-full w-full"
                  aria-hidden="true"
                >
                  <rect
                    x="56"
                    y="16"
                    width="168"
                    height="108"
                    fill="#FFFFFF"
                    stroke="#0F172A"
                    strokeWidth="4"
                  />
                  <line
                    x1="56"
                    y1="72"
                    x2="224"
                    y2="72"
                    stroke="#475569"
                    strokeWidth="2.5"
                  />
                  <line
                    x1="142"
                    y1="16"
                    x2="142"
                    y2="72"
                    stroke="#475569"
                    strokeWidth="2.5"
                  />
                  <line
                    x1="158"
                    y1="72"
                    x2="158"
                    y2="124"
                    stroke="#475569"
                    strokeWidth="2.5"
                  />
                  {/* Main entry door swing + amber East sun dot */}
                  <path
                    d="M 102 124 A 18 18 0 0 1 120 106"
                    fill="none"
                    stroke="#2563EB"
                    strokeWidth="1.2"
                  />
                  <circle cx="246" cy="70" r="6" fill="#FEF3C7" stroke="#D97706" />
                  <circle cx="246" cy="70" r="2.2" fill="#D97706" />
                </svg>
              ),
            },
            {
              title: 'L-Shaped Courtyard Studio',
              desc: '900 × 1200 cm L-footprint with courtyard setback and 23 cm perimeter walls.',
              icon: Shapes,
              meta: '92.2 sq m · cm',
              preview: (
                <svg
                  viewBox="0 0 280 140"
                  className="h-full w-full"
                  aria-hidden="true"
                >
                  <path
                    d="M 62 18 H 168 V 68 H 218 V 122 H 62 Z"
                    fill="#FFFFFF"
                    stroke="#0F172A"
                    strokeWidth="4"
                  />
                  <line
                    x1="62"
                    y1="68"
                    x2="168"
                    y2="68"
                    stroke="#475569"
                    strokeWidth="2.2"
                  />
                  <line
                    x1="140"
                    y1="68"
                    x2="140"
                    y2="122"
                    stroke="#475569"
                    strokeWidth="2.2"
                  />
                  {/* Open Courtyard setback pocket top-right */}
                  <rect
                    x="173"
                    y="18"
                    width="45"
                    height="45"
                    fill="#FEF3C7"
                    fillOpacity="0.45"
                    stroke="#2563EB"
                    strokeOpacity="0.35"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                  />
                  <text
                    x="195.5"
                    y="43"
                    textAnchor="middle"
                    fill="#2563EB"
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
              desc: 'Extrude walls at true thickness with door/window cutouts and directional sunlight.',
              icon: Box,
              meta: 'Real-time WebGL',
              preview: (
                <svg
                  viewBox="0 0 280 140"
                  className="h-full w-full"
                  aria-hidden="true"
                >
                  {/* Axonometric ground pad */}
                  <polygon
                    points="140,26 226,64 140,104 54,64"
                    fill="#FFFFFF"
                    stroke="#0F172A"
                    strokeOpacity="0.18"
                    strokeWidth="1.2"
                  />
                  {/* Left sunlit wall */}
                  <polygon
                    points="68,62 140,94 140,120 68,88"
                    fill="#E2E8F0"
                    stroke="#0F172A"
                    strokeWidth="1.5"
                  />
                  {/* Back left tall wall */}
                  <polygon
                    points="68,62 140,30 140,62 68,92"
                    fill="#F8FAFC"
                    stroke="#0F172A"
                    strokeWidth="1.5"
                  />
                  {/* Back right wall + cobalt window aperture */}
                  <polygon
                    points="140,30 212,62 212,92 140,62"
                    fill="#CBD5E1"
                    stroke="#0F172A"
                    strokeWidth="1.5"
                  />
                  <polygon
                    points="162,48 188,60 188,74 162,62"
                    fill="#2563EB"
                    fillOpacity="0.28"
                    stroke="#2563EB"
                    strokeWidth="1.3"
                  />
                </svg>
              ),
            },
          ].map((tpl) => {
            const Icon = tpl.icon;
            return (
              <div
                key={tpl.title}
                className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-[#0F172A]/[0.08] bg-white transition duration-200 hover:-translate-y-0.5 hover:border-[#0F172A]/[0.18] hover:shadow-[0_18px_40px_-14px_rgba(15,23,42,0.09)]"
              >
                <div>
                  {/* Dedicated Top Architectural Preview Area */}
                  <div className="bg-cad-grid relative h-44 border-b border-[#0F172A]/[0.08] bg-[#FAF9F6] p-3">
                    {tpl.preview}
                    <div className="absolute top-3 right-3 flex items-center gap-1.5 rounded-full border border-[#0F172A]/[0.08] bg-white/95 px-2.5 py-1 font-mono-tabular text-[11px] font-medium text-[#475569] shadow-2xs">
                      <Icon className="h-3 w-3 text-[#2563EB]" />
                      <span>{tpl.meta}</span>
                    </div>
                  </div>

                  <div className="p-6 pb-4">
                    <h3 className="text-base font-semibold text-[#0F172A]">
                      {tpl.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-[#475569]">
                      {tpl.desc}
                    </p>
                  </div>
                </div>

                <div className="px-6 pb-6 pt-2">
                  <button
                    type="button"
                    onClick={handleTryDemo}
                    className="w-full rounded-lg border border-[#0F172A]/[0.1] bg-[#FAF9F6] py-2.5 text-sm font-semibold text-[#0F172A] transition group-hover:border-[#2563EB]/30 group-hover:bg-[#2563EB] group-hover:text-white active:scale-[0.99]"
                  >
                    Open in Studio
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-[#0F172A]/[0.08] bg-white">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 py-8 text-sm text-[#475569] sm:flex-row sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <BrandMark className="h-6 w-6" />
            <span className="font-semibold text-[#0F172A]">DraftSpace Studio</span>
          </div>
          <p>Precision multi-unit floor planning, CAD walls, and 3D inspection.</p>
        </div>
      </footer>
    </div>
  );
};
