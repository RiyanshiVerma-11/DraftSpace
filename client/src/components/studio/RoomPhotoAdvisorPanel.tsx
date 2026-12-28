import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  Compass,
  ImagePlus,
  Loader2,
  Plus,
  RotateCw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  aiApi,
  type AiProviderMode,
  type AnalyzeRoomPhotoResponse,
  type DetectedPhotoOpening,
  type PhotoWallPosition,
} from '../../api/client.ts';
import { FURNITURE_CATALOG } from '../../core/furnitureCatalog.ts';
import { lerp, wallToPolygon } from '../../core/geometry.ts';
import {
  solveRoomArrangement,
  type ConfirmedPhotoFurniture,
} from '../../core/roomPhotoArranger.ts';
import { fromMm, toMm, UNIT_SHORT } from '../../core/units.ts';
import type { CompassZone8 } from '../../core/vastuRules.ts';
import type {
  FacingDirection,
  FloorPlanProject,
  RoomType,
  UnitType,
} from '../../types/floorplan.ts';

interface RoomPhotoAdvisorPanelProps {
  provider: AiProviderMode;
  hasCloudKey: boolean;
  defaultUnit?: UnitType;
  defaultPlotFacing?: FacingDirection;
  onApplyToStudio?: (project: FloorPlanProject) => void;
  onOpenAsNewProject?: (project: FloorPlanProject) => Promise<void>;
}

const ROOM_TYPES: Array<{ value: RoomType; label: string }> = [
  { value: 'bedroom', label: 'Bedroom' },
  { value: 'living', label: 'Living Room' },
  { value: 'study', label: 'Study / Office' },
  { value: 'dining', label: 'Dining Room' },
  { value: 'kitchen', label: 'Kitchen' },
  { value: 'bathroom', label: 'Bathroom' },
  { value: 'custom', label: 'Other / Studio' },
];

const DIRECTIONS: Array<{ value: FacingDirection; label: string }> = [
  { value: 'north', label: 'North' },
  { value: 'east', label: 'East' },
  { value: 'south', label: 'South' },
  { value: 'west', label: 'West' },
];

const HOUSE_ZONES: Array<CompassZone8 | 'Unknown'> = [
  'Unknown',
  'North-East',
  'East',
  'South-East',
  'South',
  'South-West',
  'West',
  'North-West',
  'North',
  'Center',
];

const PHOTO_WALLS: Array<{ value: PhotoWallPosition; label: string }> = [
  { value: 'ahead', label: 'Ahead wall' },
  { value: 'left', label: 'Left wall' },
  { value: 'right', label: 'Right wall' },
  { value: 'foreground', label: 'Behind camera' },
  { value: 'center', label: 'Center floor' },
];

const QUICK_ADD_CATALOG_IDS = [
  'bed-queen',
  'bed-king',
  'bed-single',
  'wardrobe',
  'study-desk',
  'sofa-3seat',
  'sofa-l',
  'armchair',
  'coffee-table',
  'tv-console',
  'dining-4',
  'dining-6',
  'puja-temple-compact',
  'fridge',
];

async function compressPhotoToDataUrl(
  file: File,
  maxEdgePx = 1024,
  quality = 0.82
): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.readAsDataURL(file);
  });

  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      const scale = Math.min(1, maxEdgePx / Math.max(w, h));
      const tw = Math.max(1, Math.round(w * scale));
      const th = Math.max(1, Math.round(h * scale));
      const canvas = document.createElement('canvas');
      canvas.width = tw;
      canvas.height = th;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, tw, th);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

const MiniRoomSvg: React.FC<{
  title: string;
  badge: string;
  project: FloorPlanProject;
  compassEdges: {
    top: FacingDirection;
    right: FacingDirection;
    bottom: FacingDirection;
    left: FacingDirection;
  };
  newItemIds?: Set<string>;
}> = ({ title, badge, project, compassEdges, newItemIds }) => {
  const W = project.config.breadthMm;
  const L = project.config.lengthMm;
  const pad = Math.max(W, L) * 0.16;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-bold text-slate-900">{title}</span>
        <span className="font-mono-tabular rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
          {badge}
        </span>
      </div>
      <svg
        viewBox={`${-pad} ${-pad} ${W + pad * 2} ${L + pad * 2}`}
        className="h-52 w-full rounded-lg border border-slate-100 bg-slate-50"
        preserveAspectRatio="xMidYMid meet"
      >
        {/* Room floor fill */}
        <rect
          x={0}
          y={0}
          width={W}
          height={L}
          fill="#F8FAFC"
          stroke="#CBD5E1"
          strokeWidth={16}
        />

        {/* Compass labels on 4 walls */}
        <text
          x={W / 2}
          y={-pad * 0.35}
          textAnchor="middle"
          fontSize={Math.max(180, W * 0.05)}
          fontWeight="700"
          fill={compassEdges.top === 'north' ? '#DC2626' : '#475569'}
        >
          {compassEdges.top.toUpperCase()} (Ahead)
        </text>
        <text
          x={W / 2}
          y={L + pad * 0.65}
          textAnchor="middle"
          fontSize={Math.max(180, W * 0.05)}
          fontWeight="700"
          fill={compassEdges.bottom === 'north' ? '#DC2626' : '#475569'}
        >
          {compassEdges.bottom.toUpperCase()} (Camera)
        </text>
        <text
          x={-pad * 0.45}
          y={L / 2}
          textAnchor="middle"
          fontSize={Math.max(170, W * 0.045)}
          fontWeight="700"
          fill={compassEdges.left === 'north' ? '#DC2626' : '#64748B'}
          transform={`rotate(-90 ${-pad * 0.45} ${L / 2})`}
        >
          {compassEdges.left.toUpperCase()}
        </text>
        <text
          x={W + pad * 0.45}
          y={L / 2}
          textAnchor="middle"
          fontSize={Math.max(170, W * 0.045)}
          fontWeight="700"
          fill={compassEdges.right === 'north' ? '#DC2626' : '#64748B'}
          transform={`rotate(90 ${W + pad * 0.45} ${L / 2})`}
        >
          {compassEdges.right.toUpperCase()}
        </text>

        {/* Walls */}
        {project.walls.map((w) => {
          const pts = wallToPolygon(w)
            .map((p) => `${p.x},${p.y}`)
            .join(' ');
          return <polygon key={w.id} points={pts} fill="#1E293B" />;
        })}

        {/* Openings */}
        {project.openings.map((op) => {
          const host = project.walls.find((w) => w.id === op.wallId);
          if (!host) return null;
          const pt = lerp(host.start, host.end, op.offsetRatio);
          const isWin = op.type.startsWith('window');
          return (
            <circle
              key={op.id}
              cx={pt.x}
              cy={pt.y}
              r={Math.max(130, op.widthMm * 0.24)}
              fill={isWin ? '#38BDF8' : '#F59E0B'}
              stroke="#FFFFFF"
              strokeWidth={35}
            />
          );
        })}

        {/* Furniture */}
        {project.furniture.map((item) => {
          const isNew = newItemIds?.has(item.id) ?? false;
          return (
            <g
              key={item.id}
              transform={`translate(${item.x}, ${item.y}) rotate(${item.rotationDeg})`}
            >
              <rect
                x={-item.widthMm / 2}
                y={-item.depthMm / 2}
                width={item.widthMm}
                height={item.depthMm}
                rx={45}
                fill={isNew ? '#D1FAE5' : '#DBEAFE'}
                stroke={isNew ? '#059669' : '#2563EB'}
                strokeDasharray={isNew ? '90 50' : undefined}
                strokeWidth={45}
              />
              {/* Back-wall indicator stripe */}
              <line
                x1={-item.widthMm * 0.36}
                y1={-item.depthMm / 2 + 55}
                x2={item.widthMm * 0.36}
                y2={-item.depthMm / 2 + 55}
                stroke={isNew ? '#047857' : '#1D4ED8'}
                strokeWidth={55}
              />
              <text
                x={0}
                y={40}
                textAnchor="middle"
                fontSize={Math.max(135, Math.min(220, item.widthMm * 0.16))}
                fontWeight="700"
                fill={isNew ? '#065F46' : '#1E3A8A'}
              >
                {item.name.slice(0, 14)}
              </text>
            </g>
          );
        })}
      </svg>
      <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[10px] text-slate-500">
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> Door
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-sky-400" /> Window
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-xs border border-blue-600 bg-blue-100" />{' '}
          Existing
        </span>
        {newItemIds && newItemIds.size > 0 && (
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-xs border border-dashed border-emerald-600 bg-emerald-100" />{' '}
            Suggested Vastu Addition
          </span>
        )}
      </div>
    </div>
  );
};

export const RoomPhotoAdvisorPanel: React.FC<RoomPhotoAdvisorPanelProps> = ({
  provider,
  hasCloudKey,
  defaultUnit = 'ft',
  defaultPlotFacing = 'east',
  onApplyToStudio,
  onOpenAsNewProject,
}) => {
  const [unit, setUnit] = useState<UnitType>(
    defaultUnit === 'mm' ? 'ft' : defaultUnit
  );
  const [roomType, setRoomType] = useState<RoomType>('bedroom');
  const [breadthVal, setBreadthVal] = useState<number>(() =>
    Number(fromMm(3657.6, defaultUnit === 'mm' ? 'ft' : defaultUnit).toFixed(1))
  );
  const [lengthVal, setLengthVal] = useState<number>(() =>
    Number(fromMm(4267.2, defaultUnit === 'mm' ? 'ft' : defaultUnit).toFixed(1))
  );
  const [plotFacing, setPlotFacing] =
    useState<FacingDirection>(defaultPlotFacing);
  const [aheadWallCompass, setAheadWallCompass] =
    useState<FacingDirection>('north');
  const [houseZone, setHouseZone] = useState<CompassZone8 | 'Unknown'>(
    'Unknown'
  );
  const [behindCameraDoor, setBehindCameraDoor] = useState(true);
  const [alignVastu, setAlignVastu] = useState(true);
  const [suggestNewItems, setSuggestNewItems] = useState(false);
  const [goalNotes, setGoalNotes] = useState('');

  const [primaryImg, setPrimaryImg] = useState<string | null>(null);
  const [secondaryImg, setSecondaryImg] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [savingProj, setSavingProj] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [analysis, setAnalysis] = useState<AnalyzeRoomPhotoResponse | null>(
    null
  );
  const [confirmedItems, setConfirmedItems] = useState<
    ConfirmedPhotoFurniture[]
  >([]);
  const [detectedOpenings, setDetectedOpenings] = useState<
    DetectedPhotoOpening[]
  >([]);
  const [manualMode, setManualMode] = useState(false);
  const [addCatalogId, setAddCatalogId] = useState<string>('bed-queen');

  const handlePhotoUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    slot: 'primary' | 'secondary'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const compressed = await compressPhotoToDataUrl(file);
      if (slot === 'primary') {
        setPrimaryImg(compressed);
        setAnalysis(null);
      } else {
        setSecondaryImg(compressed);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to process uploaded image.'
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleAnalyzePhoto = async () => {
    if (!primaryImg) {
      setError('Upload a room photo first, or switch to manual item entry.');
      return;
    }
    setAnalyzing(true);
    setError(null);
    try {
      const res = await aiApi.analyzeRoomPhoto({
        imageDataUrl: primaryImg,
        secondaryImageDataUrl: secondaryImg ?? undefined,
        roomType,
        dimensionsLabel: `${breadthVal} ${UNIT_SHORT[unit]} wide x ${lengthVal} ${UNIT_SHORT[unit]} deep`,
        plotFacing,
        aheadWallCompass,
        houseZone: houseZone === 'Unknown' ? undefined : houseZone,
        behindCameraDoor,
        suggestNewItems,
        goalNotes: goalNotes.trim() || undefined,
        provider: provider === 'local' ? 'auto' : provider,
      });

      setAnalysis(res);
      setManualMode(false);
      if (
        res.detectedRoomType &&
        ROOM_TYPES.some((rt) => rt.value === res.detectedRoomType)
      ) {
        setRoomType(res.detectedRoomType as RoomType);
      }
      setConfirmedItems(
        res.existingFurniture.map((f, idx) => ({
          ...f,
          id: `photo-item-${idx + 1}`,
          included: true,
        }))
      );
      setDetectedOpenings(res.openings);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Room analysis failed. Check API key or try manual item entry.'
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleStartManual = () => {
    setManualMode(true);
    setError(null);
    if (confirmedItems.length === 0) {
      const defaults: ConfirmedPhotoFurniture[] =
        roomType === 'living'
          ? [
              {
                id: 'm-1',
                label: '3-Seat Sofa',
                catalogId: 'sofa-3seat',
                photoWall: 'ahead',
                currentOrientationNote: 'Ahead wall',
                approxSizeNote: 'standard',
                included: true,
              },
              {
                id: 'm-2',
                label: 'TV Console',
                catalogId: 'tv-console',
                photoWall: 'left',
                currentOrientationNote: 'Left wall',
                approxSizeNote: 'standard',
                included: true,
              },
            ]
          : [
              {
                id: 'm-1',
                label: 'Queen Bed',
                catalogId: 'bed-queen',
                photoWall: 'ahead',
                currentOrientationNote: 'Ahead wall',
                approxSizeNote: 'queen',
                included: true,
              },
              {
                id: 'm-2',
                label: 'Wardrobe',
                catalogId: 'wardrobe',
                photoWall: 'right',
                currentOrientationNote: 'Right wall',
                approxSizeNote: 'standard',
                included: true,
              },
            ];
      setConfirmedItems(defaults);
    }
  };

  const handleAddConfirmedItem = () => {
    const cat = FURNITURE_CATALOG.find((c) => c.catalogId === addCatalogId);
    if (!cat) return;
    setConfirmedItems((prev) => [
      ...prev,
      {
        id: `manual-${Date.now()}-${prev.length}`,
        label: cat.name,
        catalogId: cat.catalogId,
        photoWall: 'ahead',
        currentOrientationNote: 'Added manually',
        approxSizeNote: 'standard',
        included: true,
      },
    ]);
  };

  const arrangement = useMemo(() => {
    if (!analysis && !manualMode) return null;
    const breadthMm = Math.max(1800, toMm(Number(breadthVal) || 10, unit));
    const lengthMm = Math.max(1800, toMm(Number(lengthVal) || 12, unit));

    return solveRoomArrangement({
      roomType,
      breadthMm,
      lengthMm,
      plotFacing,
      aheadWallCompass,
      houseZone,
      behindCameraDoor,
      alignVastu,
      suggestNewItems,
      confirmedItems,
      detectedOpenings,
      optionalNewItems: suggestNewItems
        ? analysis?.optionalNewItems ?? []
        : [],
    });
  }, [
    analysis,
    manualMode,
    roomType,
    breadthVal,
    lengthVal,
    unit,
    plotFacing,
    aheadWallCompass,
    houseZone,
    behindCameraDoor,
    alignVastu,
    suggestNewItems,
    confirmedItems,
    detectedOpenings,
  ]);

  const newItemIdSet = useMemo(
    () => new Set(arrangement?.addedItems.map((a) => a.itemId) ?? []),
    [arrangement]
  );

  const handleCreateProject = async () => {
    if (!arrangement || !onOpenAsNewProject) return;
    setSavingProj(true);
    setError(null);
    try {
      await onOpenAsNewProject({
        ...arrangement.arrangedProject,
        config: { ...arrangement.arrangedProject.config, unit },
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not open room in Studio.'
      );
    } finally {
      setSavingProj(false);
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {/* Step 1: Room Photo & Exact Orientation Inputs */}
      <div className="grid gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2">
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-900">
              1. Upload Room Photo
            </span>
            <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
              Groq Vision Priority
            </span>
          </div>

          <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-white p-4 text-center transition hover:border-indigo-400">
            {primaryImg ? (
              <img
                src={primaryImg}
                alt="Uploaded room"
                className="max-h-36 rounded-lg object-contain"
              />
            ) : (
              <>
                <Camera className="h-7 w-7 text-indigo-500" />
                <span className="mt-1.5 font-semibold text-slate-800">
                  Choose Room Photo (JPG / PNG / WebP)
                </span>
                <span className="mt-0.5 text-[10px] text-slate-500">
                  Auto-compressed locally to save API tokens
                </span>
              </>
            )}
            <input
              type="file"
              accept="image/*"
              onChange={(e) => void handlePhotoUpload(e, 'primary')}
              className="hidden"
            />
          </label>

          <div className="flex items-center justify-between gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100">
              <ImagePlus className="h-3.5 w-3.5 text-indigo-600" />
              <span>
                {secondaryImg ? '2nd Angle Added ✓' : '+ 2nd Angle (Optional)'}
              </span>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => void handlePhotoUpload(e, 'secondary')}
                className="hidden"
              />
            </label>
            <button
              type="button"
              onClick={handleStartManual}
              className="text-[11px] font-semibold text-indigo-700 underline hover:text-indigo-900"
            >
              Skip photo / enter manually
            </button>
          </div>
        </div>

        <div className="space-y-2.5">
          <span className="block font-bold text-slate-900">
            2. Dimensions &amp; Vastu Orientation
          </span>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-0.5 block text-[10px] font-semibold text-slate-600">
                Room Type
              </label>
              <select
                value={roomType}
                onChange={(e) => setRoomType(e.target.value as RoomType)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-medium text-slate-900"
              >
                {ROOM_TYPES.map((rt) => (
                  <option key={rt.value} value={rt.value}>
                    {rt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-0.5 block text-[10px] font-semibold text-slate-600">
                Unit
              </label>
              <select
                value={unit}
                onChange={(e) => {
                  const nextU = e.target.value as UnitType;
                  const bMm = toMm(Number(breadthVal) || 12, unit);
                  const lMm = toMm(Number(lengthVal) || 14, unit);
                  setUnit(nextU);
                  setBreadthVal(Number(fromMm(bMm, nextU).toFixed(1)));
                  setLengthVal(Number(fromMm(lMm, nextU).toFixed(1)));
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-medium text-slate-900"
              >
                {(['ft', 'm', 'cm', 'in'] as UnitType[]).map((u) => (
                  <option key={u} value={u}>
                    {UNIT_SHORT[u]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-0.5 block text-[10px] font-semibold text-slate-600">
                Width Left–Right ({UNIT_SHORT[unit]})
              </label>
              <input
                type="number"
                step="0.5"
                min="4"
                value={breadthVal}
                onChange={(e) => setBreadthVal(Number(e.target.value))}
                className="font-mono-tabular w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>
            <div>
              <label className="mb-0.5 block text-[10px] font-semibold text-slate-600">
                Depth Front–Back ({UNIT_SHORT[unit]})
              </label>
              <input
                type="number"
                step="0.5"
                min="4"
                value={lengthVal}
                onChange={(e) => setLengthVal(Number(e.target.value))}
                className="font-mono-tabular w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-0.5 block text-[10px] font-semibold text-slate-600">
                House / Plot Facing
              </label>
              <select
                value={plotFacing}
                onChange={(e) =>
                  setPlotFacing(e.target.value as FacingDirection)
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-medium text-slate-900"
              >
                {DIRECTIONS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}-Facing Plot
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-0.5 block text-[10px] font-semibold text-slate-600">
                Wall Ahead in Photo Is:
              </label>
              <select
                value={aheadWallCompass}
                onChange={(e) =>
                  setAheadWallCompass(e.target.value as FacingDirection)
                }
                className="w-full rounded-lg border border-indigo-300 bg-indigo-50/70 px-2 py-1.5 text-xs font-bold text-indigo-950"
              >
                {DIRECTIONS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label} Wall
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-0.5 block text-[10px] font-semibold text-slate-600">
                Room Zone in House (Optional)
              </label>
              <select
                value={houseZone}
                onChange={(e) =>
                  setHouseZone(e.target.value as CompassZone8 | 'Unknown')
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900"
              >
                {HOUSE_ZONES.map((z) => (
                  <option key={z} value={z}>
                    {z}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-end pb-1">
              <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={behindCameraDoor}
                  onChange={(e) => setBehindCameraDoor(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>Door behind camera</span>
              </label>
            </div>
          </div>
        </div>

        {/* Options bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3 sm:col-span-2">
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex cursor-pointer items-center gap-1.5 font-semibold text-slate-800">
              <input
                type="checkbox"
                checked={alignVastu}
                onChange={(e) => setAlignVastu(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              <Compass className="h-3.5 w-3.5 text-amber-600" />
              <span>Align with Vastu</span>
            </label>

            <label className="flex cursor-pointer items-center gap-1.5 font-semibold text-slate-800">
              <input
                type="checkbox"
                checked={suggestNewItems}
                onChange={(e) => setSuggestNewItems(e.target.checked)}
                className="rounded border-slate-300 text-emerald-600"
              />
              <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
              <span>Suggest new items according to Vastu</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={goalNotes}
              onChange={(e) => setGoalNotes(e.target.value)}
              placeholder="Optional goal (e.g. open walkway, WFH desk)"
              className="w-56 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
            />
            <button
              type="button"
              disabled={analyzing || !primaryImg}
              onClick={() => void handleAnalyzePhoto()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 font-bold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50"
            >
              {analyzing ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Analyzing...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Analyze &amp; Arrange</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {!hasCloudKey && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
          No Groq/Gemini key configured yet — add a key in <b>API Keys</b> above
          for photo scanning, or click <b>Skip photo / enter manually</b> to run
          the offline Vastu &amp; CAD arranger with zero API calls.
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
          {error}
        </div>
      )}

      {/* Step 2: Confirmed Existing Inventory (Zero-API Live Adjustment) */}
      {(analysis || manualMode) && (
        <div className="space-y-4">
          {analysis?.summary && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 text-indigo-950">
              <div className="mb-1 flex items-center justify-between text-[11px] font-bold text-indigo-800">
                <span>Room Analysis ({analysis.usedProvider.toUpperCase()})</span>
                <span>{analysis.model}</span>
              </div>
              <p>{analysis.summary}</p>
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-bold text-slate-900">
                  Existing Furniture Inventory{' '}
                  {!suggestNewItems && (
                    <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                      Locked to Existing Items Only
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-slate-500">
                  Adjust detected items or their wall in the photo — layout
                  recalculates locally with zero extra API calls.
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <select
                  value={addCatalogId}
                  onChange={(e) => setAddCatalogId(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-800"
                >
                  {QUICK_ADD_CATALOG_IDS.map((cid) => {
                    const entry = FURNITURE_CATALOG.find(
                      (c) => c.catalogId === cid
                    );
                    return entry ? (
                      <option key={cid} value={cid}>
                        {entry.name}
                      </option>
                    ) : null;
                  })}
                </select>
                <button
                  type="button"
                  onClick={handleAddConfirmedItem}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-100"
                >
                  <Plus className="h-3 w-3" /> Add Item
                </button>
              </div>
            </div>

            {confirmedItems.length === 0 ? (
              <p className="py-2 text-slate-500">
                No furniture items listed yet. Add items above to compute a
                layout.
              </p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {confirmedItems.map((item) => (
                  <div
                    key={item.id}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 ${
                      item.included
                        ? 'border-slate-200 bg-slate-50/70'
                        : 'border-slate-100 bg-slate-50/30 opacity-60'
                    }`}
                  >
                    <label className="flex min-w-0 cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={item.included}
                        onChange={(e) =>
                          setConfirmedItems((prev) =>
                            prev.map((x) =>
                              x.id === item.id
                                ? { ...x, included: e.target.checked }
                                : x
                            )
                          )
                        }
                        className="rounded border-slate-300 text-indigo-600"
                      />
                      <span className="truncate font-semibold text-slate-800">
                        {item.label}
                      </span>
                    </label>
                    <div className="flex shrink-0 items-center gap-1">
                      <select
                        value={item.photoWall}
                        onChange={(e) =>
                          setConfirmedItems((prev) =>
                            prev.map((x) =>
                              x.id === item.id
                                ? {
                                    ...x,
                                    photoWall: e.target
                                      .value as PhotoWallPosition,
                                  }
                                : x
                            )
                          )
                        }
                        className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-700"
                      >
                        {PHOTO_WALLS.map((pw) => (
                          <option key={pw.value} value={pw.value}>
                            {pw.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmedItems((prev) =>
                            prev.filter((x) => x.id !== item.id)
                          )
                        }
                        title="Remove item"
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Step 3: Before / After 2D Plan Preview + Move Plan */}
          {arrangement && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <MiniRoomSvg
                  title="Current Room (From Photo)"
                  badge={`Vastu ${arrangement.beforeVastuScore} · Flow ${arrangement.beforeErgoScore}`}
                  project={arrangement.beforeProject}
                  compassEdges={arrangement.roomCompassEdges}
                />
                <MiniRoomSvg
                  title="Suggested Arrangement"
                  badge={`Vastu ${arrangement.afterVastuScore} · Flow ${arrangement.afterErgoScore}`}
                  project={arrangement.arrangedProject}
                  compassEdges={arrangement.roomCompassEdges}
                  newItemIds={newItemIdSet}
                />
              </div>

              {arrangement.houseZoneAdvice && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-950">
                  <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                  <span>{arrangement.houseZoneAdvice}</span>
                </div>
              )}

              <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                <div className="mb-2 font-bold text-slate-900">
                  Step-by-Step Rearrangement Plan (Existing Furniture)
                </div>
                <div className="space-y-2">
                  {arrangement.moves.map((m) => (
                    <div
                      key={m.itemId}
                      className="rounded-lg border border-slate-200 bg-slate-50/60 p-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-slate-900">
                          {m.label}
                        </span>
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                          <span className="text-slate-600">
                            {m.fromWallLabel}
                          </span>
                          <ArrowRight className="h-3 w-3 text-indigo-600" />
                          <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-indigo-900">
                            {m.toWallLabel}
                          </span>
                          <span className="font-mono-tabular inline-flex items-center gap-0.5 rounded bg-slate-200 px-1.5 py-0.5 text-[10px] text-slate-800">
                            <RotateCw className="h-2.5 w-2.5" /> {m.rotationDeg}°
                          </span>
                        </div>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-600">
                        {m.reason}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Aesthetic & Lighting Tips */}
              {analysis &&
                (analysis.aestheticTips.length > 0 ||
                  analysis.lightingIssues.length > 0 ||
                  analysis.clutterNotes.length > 0) && (
                  <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                    <div className="mb-2 font-bold text-slate-900">
                      Lighting, Clutter &amp; Visual Balance Notes
                    </div>
                    <ul className="space-y-1 text-[11px] text-slate-700">
                      {[
                        ...analysis.lightingIssues,
                        ...analysis.clutterNotes,
                        ...analysis.aestheticTips,
                      ].map((tip, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                          <span>{tip}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

              {/* Optional Suggested Additions (Strictly ONLY when opted-in) */}
              {suggestNewItems &&
                (arrangement.addedItems.length > 0 ||
                  (analysis?.optionalNewItems.length ?? 0) > 0 ||
                  (analysis?.upayTips.length ?? 0) > 0) && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5">
                    <div className="mb-2 font-bold text-emerald-950">
                      Optional Vastu Additions &amp; Remedies (Opted In)
                    </div>
                    <div className="space-y-1.5 text-[11px] text-emerald-900">
                      {arrangement.addedItems.map((add) => (
                        <div
                          key={add.itemId}
                          className="rounded-lg border border-emerald-200 bg-white px-2.5 py-2"
                        >
                          <div className="font-bold">
                            + {add.label} → {add.toWallLabel}
                          </div>
                          <div className="text-slate-600">{add.reason}</div>
                        </div>
                      ))}
                      {(analysis?.optionalNewItems ?? [])
                        .filter(
                          (o) =>
                            !arrangement.addedItems.some(
                              (a) => a.label === o.label
                            )
                        )
                        .map((o, idx) => (
                          <div
                            key={idx}
                            className="rounded-lg border border-emerald-200 bg-white px-2.5 py-2"
                          >
                            <div className="font-bold">
                              + {o.label} ({o.targetWallNote})
                            </div>
                            <div className="text-slate-600">{o.reason}</div>
                          </div>
                        ))}
                      {(analysis?.upayTips ?? []).map((u, idx) => (
                        <div key={`upay-${idx}`}>• Upay: {u}</div>
                      ))}
                    </div>
                  </div>
                )}

              {/* Action Footer */}
              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-3">
                {onApplyToStudio && (
                  <button
                    type="button"
                    onClick={() => onApplyToStudio(arrangement.arrangedProject)}
                    className="rounded-lg border border-indigo-300 bg-indigo-50 px-3.5 py-2 font-bold text-indigo-800 hover:bg-indigo-100"
                  >
                    Apply Room to Active Canvas
                  </button>
                )}
                {onOpenAsNewProject && (
                  <button
                    type="button"
                    disabled={savingProj}
                    onClick={() => void handleCreateProject()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 font-bold text-white hover:bg-slate-800 disabled:opacity-60"
                  >
                    {savingProj ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    <span>Open Room in 2D / 3D Studio</span>
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
