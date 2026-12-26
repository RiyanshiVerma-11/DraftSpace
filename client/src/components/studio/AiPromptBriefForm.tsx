import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Compass,
  Loader2,
  MessageSquarePlus,
  Minus,
  Plus,
  Sparkles,
  Wand2,
} from 'lucide-react';
import {
  briefFromPrompt,
  buildDetailedAiPrompt,
  createDefaultAiBrief,
  type AiFloorPlanBrief,
} from '../../core/aiFloorPlanGenerator.ts';
import type {
  FacingDirection,
  ProjectConfig,
  UnitType,
} from '../../types/floorplan.ts';

interface AiPromptBriefFormProps {
  baseConfig?: Partial<ProjectConfig>;
  submitting?: boolean;
  submitLabel?: string;
  onCancel?: () => void;
  onSubmit: (enrichedPrompt: string, brief: AiFloorPlanBrief) => void;
}

const SAMPLE_PROMPTS = [
  '30x50 ft West-facing plot, 2BHK with open kitchen and car parking',
  '40x60 ft East-facing plot, 3BHK with study',
  '25x40 ft North-facing plot, 1BHK with open kitchen',
];

const FACINGS: Array<{ id: FacingDirection; label: string }> = [
  { id: 'east', label: 'East' },
  { id: 'west', label: 'West' },
  { id: 'north', label: 'North' },
  { id: 'south', label: 'South' },
];

const UNITS: UnitType[] = ['ft', 'm', 'cm', 'mm', 'in'];

export const AiPromptBriefForm: React.FC<AiPromptBriefFormProps> = ({
  baseConfig,
  submitting = false,
  submitLabel = 'Generate 2D + 3D Plan',
  onCancel,
  onSubmit,
}) => {
  const [brief, setBrief] = useState<AiFloorPlanBrief>(() =>
    createDefaultAiBrief(baseConfig)
  );
  const [showPreview, setShowPreview] = useState(false);

  const liveArea = useMemo(() => {
    const val = (Number(brief.breadthVal) || 0) * (Number(brief.lengthVal) || 0);
    return `${val.toLocaleString(undefined, { maximumFractionDigits: 1 })} sq ${brief.unit}`;
  }, [brief.breadthVal, brief.lengthVal, brief.unit]);

  const synthesizedPrompt = useMemo(() => buildDetailedAiPrompt(brief), [brief]);

  const adjustCount = (
    field: 'bedrooms' | 'bathrooms' | 'livingRooms' | 'kitchens',
    delta: number,
    min: number,
    max: number
  ) => {
    setBrief((prev) => ({
      ...prev,
      [field]: Math.max(min, Math.min(max, prev[field] + delta)),
    }));
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (brief.breadthVal <= 0 || brief.lengthVal <= 0) return;
    onSubmit(synthesizedPrompt, brief);
  };

  return (
    <form onSubmit={handleFormSubmit} className="space-y-4 text-xs">
      {/* Contextual Invitation Banner */}
      <div className="flex items-start gap-2.5 rounded-xl border border-indigo-200 bg-indigo-50/80 p-3 text-indigo-950">
        <MessageSquarePlus className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
        <div>
          <div className="font-bold text-indigo-900">
            To make your plan better and more realistic, do provide more details
          </div>
          <p className="mt-0.5 text-[11px] leading-relaxed text-indigo-800/80">
            Confirm plot area, facing, room counts (bedrooms, kitchen, drawing
            room, baths), and extras below. More context lets the AI produce
            practical partitions and furniture placement.
          </p>
        </div>
      </div>

      {/* Quick Presets (populate every structured question automatically) */}
      <div>
        <span className="mb-1.5 block text-[10.5px] font-bold tracking-wider text-slate-500 uppercase">
          Quick Templates (auto-fills answers below)
        </span>
        <div className="flex flex-wrap gap-1.5">
          {SAMPLE_PROMPTS.map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => setBrief(briefFromPrompt(ex, baseConfig))}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-left text-[11px] font-medium text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50/70"
            >
              {ex}
            </button>
          ))}
        </div>
      </div>

      {/* Question 1 & 2: Area + Facing */}
      <div className="grid gap-3 sm:grid-cols-2">
        {/* 1. Plot Area */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-bold text-slate-900">
              1. Area (Breadth × Length)
            </span>
            <span className="font-mono-tabular rounded bg-white px-2 py-0.5 text-[10.5px] font-semibold text-indigo-700 shadow-2xs">
              {liveArea}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <label className="block">
              <span className="text-[10px] font-medium text-slate-500">
                Breadth
              </span>
              <input
                type="number"
                min={1}
                step="any"
                required
                value={brief.breadthVal}
                onChange={(e) =>
                  setBrief((p) => ({ ...p, breadthVal: Number(e.target.value) }))
                }
                className="font-mono-tabular mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="text-[10px] font-medium text-slate-500">
                Length
              </span>
              <input
                type="number"
                min={1}
                step="any"
                required
                value={brief.lengthVal}
                onChange={(e) =>
                  setBrief((p) => ({ ...p, lengthVal: Number(e.target.value) }))
                }
                className="font-mono-tabular mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="text-[10px] font-medium text-slate-500">
                Unit
              </span>
              <select
                value={brief.unit}
                onChange={(e) =>
                  setBrief((p) => ({ ...p, unit: e.target.value as UnitType }))
                }
                className="font-mono-tabular mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none"
              >
                {UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {/* 2. Facing Direction */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-3">
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="flex items-center gap-1.5 font-bold text-slate-900">
                <Compass className="h-3.5 w-3.5 text-indigo-600" />
                <span>2. Plot Road Facing</span>
              </span>
              <label className="flex cursor-pointer items-center gap-1.5 text-[10.5px] font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={brief.vastuPriority}
                  onChange={(e) =>
                    setBrief((p) => ({ ...p, vastuPriority: e.target.checked }))
                  }
                  className="accent-indigo-600"
                />
                <span>Vastu Compliant</span>
              </label>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {FACINGS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setBrief((p) => ({ ...p, facing: f.id }))}
                  className={`rounded-lg border py-2 text-center font-semibold transition ${
                    brief.facing === f.id
                      ? 'border-indigo-600 bg-indigo-600 text-white shadow-2xs'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
          <p className="mt-2 text-[10.5px] text-slate-500">
            Determines main entrance road side &amp; AM/Noon/PM sunlight orientation.
          </p>
        </div>
      </div>

      {/* Question 3: Room Counts (Bedroom, Drawing/Living Room, Kitchen, Bathrooms) */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
        <div className="mb-2 font-bold text-slate-900">
          3. Number of Rooms
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {(
            [
              { key: 'bedrooms', label: 'Bedrooms', min: 1, max: 5 },
              { key: 'livingRooms', label: 'Drawing / Living', min: 1, max: 2 },
              { key: 'kitchens', label: 'Kitchen', min: 0, max: 2 },
              { key: 'bathrooms', label: 'Bathrooms', min: 1, max: 4 },
            ] as const
          ).map((item) => (
            <div
              key={item.key}
              className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-2"
            >
              <span className="text-[11px] font-semibold text-slate-700">
                {item.label}
              </span>
              <div className="mt-1.5 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() =>
                    adjustCount(item.key, -1, item.min, item.max)
                  }
                  disabled={brief[item.key] <= item.min}
                  className="flex h-6 w-6 items-center justify-center rounded border border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-35"
                >
                  <Minus className="h-3 w-3" />
                </button>
                <span className="font-mono-tabular text-sm font-bold text-slate-900">
                  {brief[item.key]}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    adjustCount(item.key, 1, item.min, item.max)
                  }
                  disabled={brief[item.key] >= item.max}
                  className="flex h-6 w-6 items-center justify-center rounded border border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-35"
                >
                  <Plus className="h-3 w-3" />
                </button>
              </div>
              {item.key === 'kitchens' && brief.kitchens > 0 && (
                <div className="mt-1.5 grid grid-cols-2 gap-1 border-t border-slate-100 pt-1.5 text-[10px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setBrief((p) => ({ ...p, openKitchen: true }))}
                    className={`rounded py-0.5 transition ${
                      brief.openKitchen
                        ? 'bg-teal-600 text-white'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    Open
                  </button>
                  <button
                    type="button"
                    onClick={() => setBrief((p) => ({ ...p, openKitchen: false }))}
                    className={`rounded py-0.5 transition ${
                      !brief.openKitchen
                        ? 'bg-slate-800 text-white'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    Closed
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Question 4: Extras, Parking & Notes */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
        <div className="font-bold text-slate-900">
          4. Additional Zones &amp; Preferences (Parking, Puja, Study, etc.)
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['openCenterHall', 'Open Center Hall (Spacious Middle)'],
              ['autoExtendLength', 'Auto-Extend Length if Tight'],
              ['carParking', 'Car Parking'],
              ['diningArea', 'Dining Area'],
              ['studyRoom', 'Study / Office'],
              ['pujaRoom', 'Puja Room'],
              ['balcony', 'Balcony / Sit-out'],
              ['staircase', 'Staircase (Duplex)'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setBrief((p) => ({ ...p, [key]: !p[key] }))}
              className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                brief[key]
                  ? 'border-indigo-600 bg-indigo-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              {brief[key] ? `✓ ${label}` : `+ ${label}`}
            </button>
          ))}
        </div>

        <textarea
          rows={2}
          value={brief.notes}
          onChange={(e) => setBrief((p) => ({ ...p, notes: e.target.value }))}
          placeholder="Optional extra instructions (e.g., master bedroom with attached toilet in SW, large front drawing room, utility balcony next to kitchen...)"
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
        />

        <div>
          <button
            type="button"
            onClick={() => setShowPreview((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-700 hover:text-indigo-800"
          >
            <Sparkles className="h-3 w-3" />
            <span>
              {showPreview ? 'Hide AI Context Brief' : 'View AI Context Sent'}
            </span>
            {showPreview ? (
              <ChevronUp className="h-3 w-3" />
            ) : (
              <ChevronDown className="h-3 w-3" />
            )}
          </button>
          {showPreview && (
            <div className="mt-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-tabular text-[11px] text-slate-700">
              {synthesizedPrompt}
            </div>
          )}
        </div>
      </div>

      {/* Footer Actions */}
      <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={submitting}
          className="flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"
        >
          {submitting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Wand2 className="h-4 w-4" />
          )}
          <span>{submitting ? 'Designing Floor Plan...' : submitLabel}</span>
        </button>
      </div>
    </form>
  );
};
