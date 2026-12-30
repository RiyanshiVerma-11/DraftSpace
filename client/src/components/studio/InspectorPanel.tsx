import React, { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  Calculator,
  Compass,
  Copy,
  FlipHorizontal2,
  FlipVertical2,
  Link2,
  Lock,
  RotateCw,
  Scissors,
  Sparkles,
  Sun,
  Trash2,
  Unlink2,
  Unlock,
  X,
} from 'lucide-react';
import {
  FLOOR_MATERIALS,
  FURNITURE_MATERIALS,
  WALL_MATERIALS,
} from '../../canvas/materials3d.ts';
import { angleDeg, dist } from '../../core/geometry.ts';
import { analyzeProjectInsights } from '../../core/insights.ts';
import { VastuInfoPanel } from './VastuInfoPanel.tsx';
import { computePlotMetrics } from '../../core/plotGenerator.ts';
import { getRoomResizeCapability } from '../../core/roomResize.ts';
import {
  clampStairFlightWidth,
  findAdjacentStairMatch,
  isStairItem,
} from '../../core/stairs.ts';
import {
  buildKitchenCabinetSpec,
  clampCabinetCounterDepth,
  clampCabinetWingLength,
  flipKitchenCabinetH,
  flipKitchenCabinetV,
  getDefaultRaisedLedge,
  getDefaultStoolCount,
  getMinDimensionsForCabinet,
  isKitchenCabinetItem,
  type KitchenSinkSide,
  type KitchenSinkType,
} from '../../core/kitchenCabinets.ts';
import {
  UNIT_SHORT,
  formatArea,
  formatLength,
  fromMm,
  roundForUnit,
  toMm,
} from '../../core/units.ts';
import { useStudioStore } from '../../store/studioStore.ts';
import type {
  FacingDirection,
  FloorMaterialId,
  FurnitureMaterialId,
  RoomType,
  WallMaterialId,
} from '../../types/floorplan.ts';
import { UnitNumberInput } from '../common/UnitNumberInput.tsx';

const FACINGS: FacingDirection[] = ['north', 'east', 'south', 'west'];
const ROOM_TYPES: RoomType[] = [
  'living',
  'bedroom',
  'kitchen',
  'bathroom',
  'dining',
  'study',
  'balcony',
  'hallway',
  'garage',
  'custom',
];

export const InspectorPanel: React.FC<{
  onOpenPlotWizard: () => void;
  onOpenBoq?: (tab?: 'boq' | 'insights') => void;
  className?: string;
  onCloseMobile?: () => void;
}> = ({ onOpenPlotWizard, onOpenBoq, className, onCloseMobile }) => {
  const {
    project,
    selectedWallId,
    selectedOpeningId,
    selectedFurnitureId,
    selectedRoomId,
    selectedPillarId,
    selectedMepId,
    selectedMepRunId,
    swapPickSourceRoomId,
    selectRoom,
    setTool,
    setSwapPickSourceRoomId,
    swapRooms,
    transformRoomContents,
    updateConfig,
    updateWall,
    splitWallAtMidpoint,
    deleteWall,
    updateOpening,
    deleteOpening,
    updateFurniture,
    duplicateFurniture,
    deleteFurniture,
    joinStaircases,
    mergeStaircases,
    splitStaircase,
    autoFurnishRoom,
    clearRoomFurniture,
    updatePillar,
    deletePillar,
    updateMepItem,
    deleteMepItem,
    deleteMepRun,
    updateRoom,
    resizeRoomDimensions,
  } = useStudioStore();

  const [roomWText, setRoomWText] = useState('');
  const [roomHText, setRoomHText] = useState('');
  const [swapTargetId, setSwapTargetId] = useState('');

  const selectedWall = selectedWallId
    ? project?.walls.find((w) => w.id === selectedWallId) ?? null
    : null;
  const selectedOpening = selectedOpeningId
    ? project?.openings.find((o) => o.id === selectedOpeningId) ?? null
    : null;
  const selectedFurniture = selectedFurnitureId
    ? project?.furniture.find((f) => f.id === selectedFurnitureId) ?? null
    : null;
  const selectedRoom = selectedRoomId
    ? project?.rooms.find((r) => r.id === selectedRoomId) ?? null
    : null;

  const syncedUnit = project?.config.unit ?? 'ft';
  useEffect(() => {
    if (!selectedRoom) return;
    setRoomWText(
      String(roundForUnit(fromMm(selectedRoom.widthMm, syncedUnit), syncedUnit))
    );
    setRoomHText(
      String(roundForUnit(fromMm(selectedRoom.heightMm, syncedUnit), syncedUnit))
    );
    const otherRooms = (project?.rooms ?? []).filter(
      (r) => r.id !== selectedRoom.id
    );
    if (otherRooms.length > 0) {
      setSwapTargetId((prev) =>
        otherRooms.some((r) => r.id === prev) ? prev : otherRooms[0].id
      );
    } else {
      setSwapTargetId('');
    }
  }, [
    selectedRoom?.id,
    selectedRoom?.widthMm,
    selectedRoom?.heightMm,
    syncedUnit,
    project?.rooms,
  ]);

  if (!project) return null;
  const { config } = project;
  const unit = config.unit;
  const unitShort = UNIT_SHORT[unit];
  const selectedPillar = selectedPillarId
    ? (project.pillars ?? []).find((p) => p.id === selectedPillarId)
    : null;
  const selectedMep = selectedMepId
    ? (project.mepItems ?? []).find((m) => m.id === selectedMepId)
    : null;
  const selectedMepRun = selectedMepRunId
    ? (project.mepRuns ?? []).find((r) => r.id === selectedMepRunId)
    : null;

  const metrics = computePlotMetrics(config);

  return (
    <aside
      className={
        className ??
        'w-72 shrink-0 overflow-y-auto border-l border-slate-200 bg-white p-4 text-xs'
      }
    >
      {onCloseMobile && (
        <div className="mb-3 flex items-center justify-between border-b border-slate-200 pb-2 lg:hidden">
          <span className="text-xs font-extrabold text-slate-900">
            Properties &amp; Vastu
          </span>
          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded-lg p-1 text-slate-600 hover:bg-slate-100"
            aria-label="Close Inspector"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {/* WALL INSPECTOR */}
      {selectedWall && (
        <div className="space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
            <h3 className="text-sm font-bold text-slate-900">Selected Wall</h3>
            <button
              type="button"
              onClick={() =>
                updateWall(selectedWall.id, { locked: !selectedWall.locked })
              }
              title={selectedWall.locked ? 'Unlock wall' : 'Lock wall'}
              className="rounded p-1 text-slate-500 hover:bg-slate-100"
            >
              {selectedWall.locked ? (
                <Lock className="h-4 w-4 text-amber-600" />
              ) : (
                <Unlock className="h-4 w-4" />
              )}
            </button>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              Length ({unitShort})
            </label>
            <UnitNumberInput
              valueMm={dist(selectedWall.start, selectedWall.end)}
              unit={unit}
              minMm={50}
              onChangeMm={(mm) =>
                updateWall(selectedWall.id, { newLengthMm: mm })
              }
              className="font-mono-tabular w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-900"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="font-semibold text-slate-700">
                Wall Width ({unitShort})
              </label>
              {selectedWall.customThickness && (
                <button
                  type="button"
                  onClick={() =>
                    updateWall(selectedWall.id, {
                      customThickness: false,
                      thicknessMm:
                        selectedWall.role === 'boundary'
                          ? config.boundaryWallWidthMm
                          : config.innerWallWidthMm,
                    })
                  }
                  className="text-[11px] font-medium text-blue-600 hover:underline"
                >
                  Sync default
                </button>
              )}
            </div>
            <UnitNumberInput
              valueMm={selectedWall.thicknessMm}
              unit={unit}
              minMm={20}
              maxMm={1500}
              onChangeMm={(mm) =>
                updateWall(selectedWall.id, {
                  thicknessMm: mm,
                  customThickness: true,
                })
              }
              className="font-mono-tabular w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="font-semibold text-slate-700">
                Wall Height ({unitShort})
              </label>
              {selectedWall.customHeight && (
                <button
                  type="button"
                  onClick={() =>
                    updateWall(selectedWall.id, {
                      customHeight: false,
                      heightMm: config.defaultWallHeightMm,
                    })
                  }
                  className="text-[11px] font-medium text-blue-600 hover:underline"
                >
                  Sync default
                </button>
              )}
            </div>
            <UnitNumberInput
              valueMm={selectedWall.heightMm}
              unit={unit}
              minMm={300}
              maxMm={8000}
              onChangeMm={(mm) =>
                updateWall(selectedWall.id, {
                  heightMm: mm,
                  customHeight: true,
                })
              }
              className="font-mono-tabular w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900"
            />
          </div>

          <div>
            <span className="mb-1 block font-semibold text-slate-700">
              Wall Role
            </span>
            <div className="grid grid-cols-3 gap-1">
              {(['interior', 'boundary', 'divider'] as const).map((role) => (
                <button
                  key={role}
                  type="button"
                  onClick={() =>
                    updateWall(selectedWall.id, {
                      role,
                      customThickness: false,
                      thicknessMm:
                        role === 'divider'
                          ? 24
                          : role === 'boundary'
                            ? config.boundaryWallWidthMm
                            : config.innerWallWidthMm,
                    })
                  }
                  className={`rounded-lg border py-1.5 text-[11px] font-semibold capitalize ${
                    selectedWall.role === role
                      ? 'border-blue-600 bg-blue-50 text-blue-700'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  {role}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-slate-600">
            <span>Wall Angle</span>
            <span className="font-mono-tabular font-semibold text-slate-900">
              {Math.round(angleDeg(selectedWall.start, selectedWall.end))}°
            </span>
          </div>

          <div>
            <span className="mb-1.5 block font-semibold text-slate-700">
              3D Wall Surface Finish
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {WALL_MATERIALS.map((mat) => {
                const active =
                  (selectedWall.materialId ?? 'default') === mat.id;
                return (
                  <button
                    key={mat.id}
                    type="button"
                    onClick={() =>
                      updateWall(selectedWall.id, {
                        materialId: mat.id as WallMaterialId,
                      })
                    }
                    className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition ${
                      active
                        ? 'border-blue-600 bg-blue-50 text-blue-800'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className="h-3 w-3 shrink-0 rounded-full border border-slate-300"
                      style={{ backgroundColor: mat.swatchHex }}
                    />
                    <span className="truncate">{mat.label.split(' ')[0]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-2">
            <button
              type="button"
              onClick={() => splitWallAtMidpoint(selectedWall.id)}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 py-2 font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Scissors className="h-3.5 w-3.5" />
              <span>Split</span>
            </button>
            <button
              type="button"
              onClick={() => deleteWall(selectedWall.id)}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50 py-2 font-semibold text-red-700 hover:bg-red-100"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Delete</span>
            </button>
          </div>
        </div>
      )}

      {/* OPENING INSPECTOR */}
      {selectedOpening && (
        <div className="space-y-4">
          <div className="border-b border-slate-200 pb-2.5">
            <h3 className="text-sm font-bold text-slate-900">
              Door / Window
            </h3>
            <p className="text-[11px] capitalize text-slate-500">
              {selectedOpening.type.replace('-', ' ')}
            </p>
          </div>

          {(() => {
            const host = project.walls.find(
              (w) => w.id === selectedOpening.wallId
            );
            if (!host) return null;
            const len = dist(host.start, host.end);
            const halfRatio = Math.min(
              0.48,
              (selectedOpening.widthMm / 2 + 40) / Math.max(1, len)
            );
            const minR = halfRatio;
            const maxR = 1 - halfRatio;
            return (
              <div className="space-y-2 rounded-lg border border-blue-200/80 bg-blue-50/40 p-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-700">
                    Position on Host Wall
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      updateOpening(selectedOpening.id, { offsetRatio: 0.5 })
                    }
                    className="text-[10.5px] font-semibold text-blue-600 hover:underline"
                  >
                    Center
                  </button>
                </div>
                <input
                  type="range"
                  min={minR}
                  max={maxR}
                  step={0.005}
                  value={Math.max(
                    minR,
                    Math.min(maxR, selectedOpening.offsetRatio)
                  )}
                  onChange={(e) =>
                    updateOpening(selectedOpening.id, {
                      offsetRatio: Number(e.target.value),
                    })
                  }
                  className="w-full accent-blue-600"
                />
                <p className="text-[10px] leading-snug text-slate-500">
                  Drag directly on the 2D plan to slide or move to any other wall.
                </p>
              </div>
            );
          })()}

          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              Opening Width ({unitShort})
            </label>
            <UnitNumberInput
              valueMm={selectedOpening.widthMm}
              unit={unit}
              minMm={300}
              maxMm={6000}
              onChangeMm={(mm) =>
                updateOpening(selectedOpening.id, { widthMm: mm })
              }
              className="font-mono-tabular w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-900"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Height ({unitShort})
              </label>
              <UnitNumberInput
                valueMm={selectedOpening.heightMm}
                unit={unit}
                minMm={300}
                onChangeMm={(mm) =>
                  updateOpening(selectedOpening.id, { heightMm: mm })
                }
                className="font-mono-tabular w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Sill ({unitShort})
              </label>
              <UnitNumberInput
                valueMm={selectedOpening.sillHeightMm}
                unit={unit}
                minMm={0}
                onChangeMm={(mm) =>
                  updateOpening(selectedOpening.id, { sillHeightMm: mm })
                }
                className="font-mono-tabular w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>

          {!selectedOpening.type.startsWith('window') && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  updateOpening(selectedOpening.id, {
                    swingDirection:
                      selectedOpening.swingDirection === 'right'
                        ? 'left'
                        : 'right',
                  })
                }
                className="flex items-center justify-center gap-1 rounded-lg border border-slate-200 py-2 font-semibold text-slate-700 hover:bg-slate-50"
              >
                <FlipVertical2 className="h-3.5 w-3.5" />
                <span>Flip Swing</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  updateOpening(selectedOpening.id, {
                    hingeSide:
                      selectedOpening.hingeSide === 'start' ? 'end' : 'start',
                  })
                }
                className="flex items-center justify-center gap-1 rounded-lg border border-slate-200 py-2 font-semibold text-slate-700 hover:bg-slate-50"
              >
                <FlipHorizontal2 className="h-3.5 w-3.5" />
                <span>Flip Hinge</span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => deleteOpening(selectedOpening.id)}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50 py-2 font-semibold text-red-700 hover:bg-red-100"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Remove Opening</span>
          </button>
        </div>
      )}

      {/* FURNITURE INSPECTOR */}
      {selectedFurniture && (
        <div className="space-y-4">
          <div className="border-b border-slate-200 pb-2.5">
            <h3 className="text-sm font-bold text-slate-900">
              {selectedFurniture.name}
            </h3>
            <p className="text-[11px] capitalize text-slate-500">
              {selectedFurniture.category}
            </p>
          </div>

          {(() => {
            const isStair = isStairItem(selectedFurniture);
            const isPuja = selectedFurniture.catalogId.startsWith('puja-temple');
            const isPerson = selectedFurniture.catalogId.startsWith('person-');
            const isKitchenCab = isKitchenCabinetItem(selectedFurniture);
            const cabMin = isKitchenCab
              ? getMinDimensionsForCabinet(selectedFurniture.catalogId)
              : null;
            return (
              <>
                <div
                  className={`grid gap-2 ${isStair ? 'grid-cols-2' : 'grid-cols-3'}`}
                >
                  <div>
                    <label className="mb-1 block font-semibold text-slate-700">
                      {isPuja || isPerson
                        ? `Breadth (${unitShort})`
                        : `Width (${unitShort})`}
                    </label>
                    <UnitNumberInput
                      aria-label={
                        isPuja
                          ? 'Puja Temple Breadth'
                          : isPerson
                            ? 'Person Breadth'
                            : 'Width'
                      }
                      valueMm={selectedFurniture.widthMm}
                      unit={unit}
                      minMm={cabMin ? cabMin.minWidthMm : 150}
                      maxMm={8000}
                      onChangeMm={(mm) =>
                        updateFurniture(selectedFurniture.id, { widthMm: mm })
                      }
                      className="font-mono-tabular w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold text-slate-700">
                      {isPuja || isPerson
                        ? `Length (${unitShort})`
                        : `Depth (${unitShort})`}
                    </label>
                    <UnitNumberInput
                      aria-label={
                        isPuja
                          ? 'Puja Temple Length'
                          : isPerson
                            ? 'Person Length'
                            : 'Depth'
                      }
                      valueMm={selectedFurniture.depthMm}
                      unit={unit}
                      minMm={cabMin ? cabMin.minDepthMm : 150}
                      maxMm={8000}
                      onChangeMm={(mm) =>
                        updateFurniture(selectedFurniture.id, { depthMm: mm })
                      }
                      className="font-mono-tabular w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                    />
                  </div>
                  {!isStair && (
                    <div>
                      <label className="mb-1 block font-semibold text-slate-700">
                        Height ({unitShort})
                      </label>
                      <UnitNumberInput
                        aria-label={
                          isPuja
                            ? 'Puja Temple Height'
                            : isPerson
                              ? 'Person Height'
                              : 'Height'
                        }
                        valueMm={selectedFurniture.heightMm}
                        unit={unit}
                        minMm={isKitchenCab ? 450 : 200}
                        maxMm={isKitchenCab ? 2400 : 6000}
                        onChangeMm={(mm) =>
                          updateFurniture(selectedFurniture.id, { heightMm: mm })
                        }
                        className="font-mono-tabular w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                      />
                    </div>
                  )}
                </div>

                {isPuja && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-2 text-[11px] leading-snug text-amber-900">
                    <span className="font-semibold">Mandir Placement:</span> Place
                    against a solid wall in the North-East (Ishan) zone; press{' '}
                    <kbd className="rounded border border-amber-300 bg-white px-1 font-mono text-[10px]">
                      R
                    </kbd>{' '}
                    to rotate the front opening.
                  </div>
                )}

                {isPerson && (
                  <div className="rounded-lg border border-sky-200 bg-sky-50/70 px-2.5 py-2 text-[11px] leading-snug text-sky-900">
                    <span className="font-semibold">Space Gauge:</span> Solid
                    silhouette shows real body footprint; outer dashed ring shows
                    comfortable movement clearance (~26 cm total buffer).
                  </div>
                )}
              </>
            );
          })()}

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="font-semibold text-slate-700">
                Rotation ({Math.round(selectedFurniture.rotationDeg)}°)
              </label>
              <button
                type="button"
                onClick={() =>
                  updateFurniture(selectedFurniture.id, {
                    rotationDeg: (selectedFurniture.rotationDeg + 90) % 360,
                  })
                }
                className="flex items-center gap-1 text-blue-600 hover:underline"
              >
                <RotateCw className="h-3 w-3" />
                <span>+90°</span>
              </button>
            </div>
            <input
              type="range"
              min={0}
              max={360}
              step={15}
              value={selectedFurniture.rotationDeg}
              onChange={(e) =>
                updateFurniture(selectedFurniture.id, {
                  rotationDeg: Number(e.target.value),
                })
              }
              className="w-full accent-blue-600"
            />
          </div>

          {/* KITCHEN CABINET ADJUSTMENT & REVERSAL CONTROLS */}
          {isKitchenCabinetItem(selectedFurniture) && (() => {
            const spec = buildKitchenCabinetSpec(selectedFurniture);
            const isLOrU = spec.kind === 'l-shape' || spec.kind === 'u-shape';
            const isU = spec.kind === 'u-shape';
            const effectiveStraightSide: KitchenSinkSide =
              spec.mirrored && spec.sinkSide !== 'center'
                ? spec.sinkSide === 'left'
                  ? 'right'
                  : 'left'
                : spec.sinkSide;

            return (
              <div className="space-y-2.5 rounded-lg border border-emerald-200/80 bg-emerald-50/40 p-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800">
                    Cabinet Layout &amp; Reversal
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      spec.mirrored
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {spec.mirrored ? 'Reversed (Ulta)' : 'Standard (Seedha)'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      updateFurniture(
                        selectedFurniture.id,
                        flipKitchenCabinetH(selectedFurniture)
                      )
                    }
                    className="flex items-center justify-center gap-1 rounded border border-slate-200 bg-white py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <FlipHorizontal2 className="h-3.5 w-3.5 text-emerald-600" />
                    <span>Reverse (L↔R)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateFurniture(
                        selectedFurniture.id,
                        flipKitchenCabinetV(selectedFurniture)
                      )
                    }
                    className="flex items-center justify-center gap-1 rounded border border-slate-200 bg-white py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <FlipVertical2 className="h-3.5 w-3.5 text-emerald-600" />
                    <span>Flip (T↔B)</span>
                  </button>
                </div>

                {isLOrU && (
                  <div>
                    <label className="mb-0.5 block text-[11px] font-semibold text-slate-700">
                      Counter Slab Depth ({unitShort})
                    </label>
                    <UnitNumberInput
                      aria-label="Counter Slab Depth"
                      valueMm={clampCabinetCounterDepth(selectedFurniture)}
                      unit={unit}
                      minMm={350}
                      maxMm={1200}
                      onChangeMm={(mm) =>
                        updateFurniture(selectedFurniture.id, {
                          cabinetCounterDepthMm: mm,
                        })
                      }
                      className="font-mono-tabular w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                    />
                  </div>
                )}

                {isU && (
                  <div>
                    <div className="mb-0.5 flex items-center justify-between">
                      <label className="text-[11px] font-semibold text-slate-700">
                        Side Wing Length ({unitShort})
                      </label>
                      {spec.wing2LengthMm < spec.depthMm - 5 && (
                        <button
                          type="button"
                          onClick={() =>
                            updateFurniture(selectedFurniture.id, {
                              cabinetWingLengthMm: selectedFurniture.depthMm,
                            })
                          }
                          className="text-[10px] font-semibold text-emerald-700 hover:underline"
                        >
                          Equal Wings
                        </button>
                      )}
                    </div>
                    <UnitNumberInput
                      aria-label="Side Wing Length"
                      valueMm={clampCabinetWingLength(
                        selectedFurniture,
                        spec.counterDepthMm
                      )}
                      unit={unit}
                      minMm={Math.min(
                        selectedFurniture.depthMm,
                        spec.counterDepthMm + 120
                      )}
                      maxMm={selectedFurniture.depthMm}
                      onChangeMm={(mm) =>
                        updateFurniture(selectedFurniture.id, {
                          cabinetWingLengthMm: mm,
                        })
                      }
                      className="font-mono-tabular w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                    />
                  </div>
                )}

                {spec.isOpenSlab && (
                  <>
                    <div>
                      <div className="mb-1 flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-slate-700">
                          Bar Stools ({spec.stoolCount})
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateFurniture(selectedFurniture.id, {
                              cabinetStoolCount: getDefaultStoolCount(
                                selectedFurniture.catalogId,
                                selectedFurniture.widthMm
                              ),
                            })
                          }
                          className="text-[10px] font-semibold text-emerald-700 hover:underline"
                        >
                          Auto
                        </button>
                      </div>
                      <div className="grid grid-cols-5 gap-1">
                        {[0, 2, 3, 4, 5].map((cnt) => (
                          <button
                            key={cnt}
                            type="button"
                            onClick={() =>
                              updateFurniture(selectedFurniture.id, {
                                cabinetStoolCount: cnt,
                              })
                            }
                            className={`rounded border py-1 text-[11px] font-semibold ${
                              spec.stoolCount === cnt
                                ? 'border-emerald-600 bg-emerald-600 text-white'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            {cnt === 0 ? 'None' : cnt}
                          </button>
                        ))}
                      </div>
                    </div>

                    <label className="flex cursor-pointer items-center justify-between rounded border border-slate-200 bg-white px-2.5 py-1.5">
                      <span className="text-[11px] font-semibold text-slate-700">
                        Raised Serving Ledge (2-Tier)
                      </span>
                      <input
                        type="checkbox"
                        checked={spec.raisedLedge}
                        onChange={() =>
                          updateFurniture(selectedFurniture.id, {
                            cabinetRaisedLedge: !(
                              selectedFurniture.cabinetRaisedLedge ??
                              getDefaultRaisedLedge(selectedFurniture.catalogId)
                            ),
                          })
                        }
                        className="rounded border-slate-300 text-emerald-600"
                      />
                    </label>
                  </>
                )}

                <div>
                  <span className="mb-1 block text-[11px] font-semibold text-slate-700">
                    Sink Type
                  </span>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        ['none', 'None'],
                        ['single', 'Single'],
                        ['double', 'Double'],
                      ] as Array<[KitchenSinkType, string]>
                    ).map(([t, label]) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() =>
                          updateFurniture(selectedFurniture.id, {
                            cabinetSinkType: t,
                          })
                        }
                        className={`rounded border py-1 text-[11px] font-semibold ${
                          spec.sinkType === t
                            ? 'border-emerald-600 bg-emerald-600 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {spec.sinkType !== 'none' && (
                  <div>
                    <span className="mb-1 block text-[11px] font-semibold text-slate-700">
                      Sink Position
                    </span>
                    {spec.kind === 'l-shape' ? (
                      <div className="grid grid-cols-2 gap-1.5">
                        {(
                          [
                            ['left', 'Main Run'],
                            ['right', 'Side Wing'],
                          ] as Array<[KitchenSinkSide, string]>
                        ).map(([side, label]) => (
                          <button
                            key={side}
                            type="button"
                            onClick={() =>
                              updateFurniture(selectedFurniture.id, {
                                cabinetSinkSide: side,
                              })
                            }
                            className={`rounded border py-1 text-[11px] font-semibold ${
                              (spec.sinkSide === 'right' ? 'right' : 'left') ===
                              side
                                ? 'border-emerald-600 bg-emerald-600 text-white'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    ) : spec.kind === 'u-shape' ? (
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            ['left', 'Wing 1'],
                            ['center', 'Back Run'],
                            ['right', 'Wing 2'],
                          ] as Array<[KitchenSinkSide, string]>
                        ).map(([side, label]) => (
                          <button
                            key={side}
                            type="button"
                            onClick={() =>
                              updateFurniture(selectedFurniture.id, {
                                cabinetSinkSide: side,
                              })
                            }
                            className={`rounded border py-1 text-[11px] font-semibold ${
                              spec.sinkSide === side
                                ? 'border-emerald-600 bg-emerald-600 text-white'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            ['left', 'Left'],
                            ['center', 'Center'],
                            ['right', 'Right'],
                          ] as Array<[KitchenSinkSide, string]>
                        ).map(([side, label]) => (
                          <button
                            key={side}
                            type="button"
                            onClick={() =>
                              updateFurniture(selectedFurniture.id, {
                                cabinetSinkSide:
                                  spec.mirrored && side !== 'center'
                                    ? side === 'left'
                                      ? 'right'
                                      : 'left'
                                    : side,
                              })
                            }
                            className={`rounded border py-1 text-[11px] font-semibold ${
                              effectiveStraightSide === side
                                ? 'border-emerald-600 bg-emerald-600 text-white'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <label className="flex cursor-pointer items-center justify-between rounded border border-slate-200 bg-white px-2.5 py-1.5">
                  <span className="text-[11px] font-semibold text-slate-700">
                    Include Cooktop / Hob
                  </span>
                  <input
                    type="checkbox"
                    checked={spec.showHob}
                    onChange={() =>
                      updateFurniture(selectedFurniture.id, {
                        cabinetShowHob: !spec.showHob,
                      })
                    }
                    className="rounded border-slate-300 text-emerald-600"
                  />
                </label>

                {!spec.isOpenSlab && (
                  <label className="flex cursor-pointer items-center justify-between rounded border border-slate-200 bg-white px-2.5 py-1.5">
                    <span className="text-[11px] font-semibold text-slate-700">
                      Overhead Wall Cabinets
                    </span>
                    <input
                      type="checkbox"
                      checked={spec.upperCabinets}
                      onChange={() =>
                        updateFurniture(selectedFurniture.id, {
                          cabinetUpperCabinets: !spec.upperCabinets,
                        })
                      }
                      className="rounded border-slate-300 text-emerald-600"
                    />
                  </label>
                )}
              </div>
            );
          })()}

          {/* STAIRCASE JOINING & GEOMETRY CONTROLS */}
          {isStairItem(selectedFurniture) && (() => {
            const match = findAdjacentStairMatch(
              selectedFurniture,
              project.furniture
            );
            const isCompound =
              selectedFurniture.catalogId === 'stairs-l' ||
              selectedFurniture.catalogId === 'stairs-u';
            return (
              <div className="space-y-2.5 rounded-lg border border-blue-200/80 bg-blue-50/50 p-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800">
                    Staircase Climb &amp; Join
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      updateFurniture(selectedFurniture.id, {
                        stairReverse: !selectedFurniture.stairReverse,
                      })
                    }
                    className="flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[10.5px] font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <ArrowLeftRight className="h-3 w-3 text-blue-600" />
                    <span>Flip Up/Down</span>
                  </button>
                </div>

                <div>
                  <label className="mb-0.5 block text-[11px] font-semibold text-slate-700">
                    Climb Height ({unitShort})
                  </label>
                  <UnitNumberInput
                    valueMm={selectedFurniture.heightMm}
                    unit={unit}
                    minMm={400}
                    maxMm={8000}
                    onChangeMm={(mm) =>
                      updateFurniture(selectedFurniture.id, { heightMm: mm })
                    }
                    className="font-mono-tabular w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold"
                  />
                </div>

                {isCompound && (
                  <>
                    <div>
                      <label className="mb-0.5 block text-[11px] font-semibold text-slate-700">
                        Flight Width ({unitShort})
                      </label>
                      <UnitNumberInput
                        valueMm={clampStairFlightWidth(selectedFurniture)}
                        unit={unit}
                        minMm={400}
                        maxMm={2500}
                        onChangeMm={(mm) =>
                          updateFurniture(selectedFurniture.id, {
                            stairFlightWidthMm: mm,
                          })
                        }
                        className="font-mono-tabular w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      {(['left', 'right'] as const).map((turn) => {
                        const active =
                          (selectedFurniture.stairTurn ?? 'right') === turn;
                        return (
                          <button
                            key={turn}
                            type="button"
                            onClick={() =>
                              updateFurniture(selectedFurniture.id, {
                                stairTurn: turn,
                              })
                            }
                            className={`rounded border py-1 text-[11px] font-semibold capitalize ${
                              active
                                ? 'border-blue-600 bg-blue-600 text-white'
                                : 'border-slate-200 bg-white text-slate-700'
                            }`}
                          >
                            Turn {turn}
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={() => splitStaircase(selectedFurniture.id)}
                      className="flex w-full items-center justify-center gap-1.5 rounded border border-slate-200 bg-white py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Unlink2 className="h-3.5 w-3.5" />
                      <span>Split into 2 Flights</span>
                    </button>
                  </>
                )}

                {selectedFurniture.catalogId === 'stairs-straight' && match && (
                  <div className="space-y-1.5 border-t border-blue-200/70 pt-2">
                    {match.status === 'joined' ? (
                      <>
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
                          <Link2 className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            Auto-joined as{' '}
                            {match.kind === 'l-shape'
                              ? 'L-Turn'
                              : match.kind === 'u-shape'
                                ? 'U-Turn'
                                : 'Continuous Run'}
                          </span>
                        </div>
                        {match.canMergeToCompound && (
                          <button
                            type="button"
                            onClick={() =>
                              mergeStaircases(
                                selectedFurniture.id,
                                match.partner.id
                              )
                            }
                            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-700"
                          >
                            <Link2 className="h-3.5 w-3.5" />
                            <span>Merge into Single Staircase</span>
                          </button>
                        )}
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          joinStaircases(
                            selectedFurniture.id,
                            match.partner.id
                          )
                        }
                        className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-700"
                      >
                        <Link2 className="h-3.5 w-3.5" />
                        <span>Join with Nearby Staircase</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          <div>
            <span className="mb-1.5 block font-semibold text-slate-700">
              3D Material &amp; Color Finish
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {FURNITURE_MATERIALS.map((mat) => {
                const active =
                  (selectedFurniture.materialId ?? 'default') === mat.id;
                return (
                  <button
                    key={mat.id}
                    type="button"
                    onClick={() =>
                      updateFurniture(selectedFurniture.id, {
                        materialId: mat.id as FurnitureMaterialId,
                      })
                    }
                    className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition ${
                      active
                        ? 'border-blue-600 bg-blue-50 text-blue-800'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className="h-3 w-3 shrink-0 rounded-full border border-slate-300"
                      style={{ backgroundColor: mat.swatchHex }}
                    />
                    <span className="truncate">{mat.label.split(' ')[0]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => duplicateFurniture(selectedFurniture.id)}
              className="flex items-center justify-center gap-1 rounded-lg border border-slate-200 py-2 font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>Duplicate</span>
            </button>
            <button
              type="button"
              onClick={() => deleteFurniture(selectedFurniture.id)}
              className="flex items-center justify-center gap-1 rounded-lg border border-red-200 bg-red-50 py-2 font-semibold text-red-700 hover:bg-red-100"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Delete</span>
            </button>
          </div>
        </div>
      )}

      {/* ROOM INSPECTOR */}
      {selectedRoom && (
        <div className="space-y-4">
          <div className="border-b border-slate-200 pb-2.5">
            <h3 className="text-sm font-bold text-slate-900">Room Zone</h3>
            <p className="font-mono-tabular text-[11px] text-blue-600">
              {formatArea(selectedRoom.areaSqMm, unit)}
            </p>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              Room Name
            </label>
            <input
              type="text"
              value={selectedRoom.name}
              onChange={(e) =>
                updateRoom(selectedRoom.id, { name: e.target.value })
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-900"
            />
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              Room Type
            </label>
            <select
              value={selectedRoom.type}
              onChange={(e) =>
                updateRoom(selectedRoom.id, {
                  type: e.target.value as RoomType,
                })
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs capitalize text-slate-900"
            >
              {ROOM_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div>
            <span className="mb-1.5 block font-semibold text-slate-700">
              3D Floor Material
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {FLOOR_MATERIALS.map((mat) => {
                const active =
                  (selectedRoom.materialId ?? 'default') === mat.id;
                return (
                  <button
                    key={mat.id}
                    type="button"
                    onClick={() =>
                      updateRoom(selectedRoom.id, {
                        materialId: mat.id as FloorMaterialId,
                      })
                    }
                    className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-[11px] font-medium transition ${
                      active
                        ? 'border-blue-600 bg-blue-50 text-blue-800'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className="h-3.5 w-3.5 shrink-0 rounded border border-slate-300"
                      style={{ backgroundColor: mat.swatchHex }}
                    />
                    <span className="truncate">{mat.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {(() => {
            const cap = getRoomResizeCapability(selectedRoom, project.walls);
            const commitRoomDims = (e?: React.FormEvent) => {
              e?.preventDefault();
              const nw = Number(roomWText);
              const nh = Number(roomHText);
              resizeRoomDimensions(selectedRoom.id, {
                widthMm:
                  cap.canResizeWidth && Number.isFinite(nw) && nw > 0
                    ? toMm(nw, unit)
                    : undefined,
                heightMm:
                  cap.canResizeHeight && Number.isFinite(nh) && nh > 0
                    ? toMm(nh, unit)
                    : undefined,
              });
            };
            return (
              <form
                onSubmit={commitRoomDims}
                className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-700">
                    Clear Size ({unitShort})
                  </span>
                  <button
                    type="submit"
                    disabled={!cap.canResizeWidth && !cap.canResizeHeight}
                    className="rounded bg-blue-600 px-2 py-0.5 text-[11px] font-semibold text-white transition hover:bg-blue-700 disabled:opacity-40"
                  >
                    Apply
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="mb-0.5 block text-[10.5px] font-medium text-slate-500">
                      Width ({unitShort})
                    </span>
                    <input
                      type="number"
                      step="any"
                      min={0}
                      disabled={!cap.canResizeWidth}
                      value={roomWText}
                      onChange={(e) => setRoomWText(e.target.value)}
                      onBlur={() => commitRoomDims()}
                      title={
                        cap.canResizeWidth
                          ? 'Adjusts interior divider wall (boundary stays fixed)'
                          : 'Bounded by outer plot walls'
                      }
                      className="font-mono-tabular w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-900 focus:border-blue-500 focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-0.5 block text-[10.5px] font-medium text-slate-500">
                      Length ({unitShort})
                    </span>
                    <input
                      type="number"
                      step="any"
                      min={0}
                      disabled={!cap.canResizeHeight}
                      value={roomHText}
                      onChange={(e) => setRoomHText(e.target.value)}
                      onBlur={() => commitRoomDims()}
                      title={
                        cap.canResizeHeight
                          ? 'Adjusts interior divider wall (boundary stays fixed)'
                          : 'Bounded by outer plot walls'
                      }
                      className="font-mono-tabular w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-900 focus:border-blue-500 focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
                    />
                  </label>
                </div>

                <div className="flex justify-between border-t border-slate-200/80 pt-1.5">
                  <span className="text-slate-500">Net Carpet Area</span>
                  <span className="font-mono-tabular font-semibold text-blue-600">
                    {formatArea(selectedRoom.areaSqMm, unit)}
                  </span>
                </div>
                <p className="text-[10px] leading-snug text-slate-500">
                  Adjusts shared interior walls only — outer plot boundaries never move.
                </p>
              </form>
            );
          })()}

          {project.rooms.length >= 2 && (
            <div className="space-y-2.5 rounded-lg border border-blue-200/80 bg-blue-50/40 p-3">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-bold text-slate-900">
                  <ArrowLeftRight className="h-3.5 w-3.5 text-blue-600" />
                  <span>Swap Room &amp; Contents</span>
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <select
                  value={swapTargetId}
                  onChange={(e) => setSwapTargetId(e.target.value)}
                  className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-800"
                >
                  {project.rooms
                    .filter((r) => r.id !== selectedRoom.id)
                    .map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} ({formatLength(r.widthMm, unit)} ×{' '}
                        {formatLength(r.heightMm, unit)})
                      </option>
                    ))}
                </select>
                <button
                  type="button"
                  disabled={!swapTargetId}
                  onClick={() => {
                    if (swapTargetId) swapRooms(selectedRoom.id, swapTargetId);
                  }}
                  className="shrink-0 rounded-lg bg-blue-600 px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-blue-700 disabled:opacity-40"
                >
                  Swap
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setTool('select');
                  setSwapPickSourceRoomId(
                    swapPickSourceRoomId === selectedRoom.id
                      ? null
                      : selectedRoom.id
                  );
                }}
                className={`flex w-full items-center justify-center gap-1.5 rounded-lg border py-1.5 text-[11px] font-semibold transition ${
                  swapPickSourceRoomId === selectedRoom.id
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                <span>
                  {swapPickSourceRoomId === selectedRoom.id
                    ? 'Click Target Room on Plan (Cancel)'
                    : 'Pick Target Room on Plan'}
                </span>
              </button>

              <div className="grid grid-cols-3 gap-1">
                <button
                  type="button"
                  onClick={() =>
                    transformRoomContents(selectedRoom.id, 'rotate90')
                  }
                  className="flex items-center justify-center gap-1 rounded border border-slate-200 bg-white py-1 text-[10.5px] font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <RotateCw className="h-3 w-3 text-blue-600" />
                  <span>90°</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    transformRoomContents(selectedRoom.id, 'flipH')
                  }
                  className="flex items-center justify-center gap-1 rounded border border-slate-200 bg-white py-1 text-[10.5px] font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <FlipHorizontal2 className="h-3 w-3 text-blue-600" />
                  <span>Flip H</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    transformRoomContents(selectedRoom.id, 'flipV')
                  }
                  className="flex items-center justify-center gap-1 rounded border border-slate-200 bg-white py-1 text-[10.5px] font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <FlipVertical2 className="h-3 w-3 text-blue-600" />
                  <span>Flip V</span>
                </button>
              </div>

              <p className="text-[10px] leading-snug text-slate-500">
                Or hold &amp; drag any room directly onto another room on the 2D plan to swap everything inside.
              </p>
            </div>
          )}

          {/* India-First Vastu Guide ('i') & AI Vastu Guru */}
          <div className="border-t border-slate-200 pt-3">
            <VastuInfoPanel room={selectedRoom} project={project} mode="inline" />
          </div>

          <div className="space-y-2 border-t border-slate-200 pt-3">
            <button
              type="button"
              onClick={() => autoFurnishRoom(selectedRoom.id)}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 py-2 font-semibold text-white shadow-xs transition hover:bg-blue-700"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Auto-Furnish {selectedRoom.type}</span>
            </button>

            <button
              type="button"
              onClick={() => clearRoomFurniture(selectedRoom.id)}
              className="w-full rounded-lg border border-slate-200 bg-white py-1.5 font-semibold text-slate-600 hover:bg-slate-50"
            >
              Clear Room Furniture
            </button>

            {(() => {
              const ins = analyzeProjectInsights(project).rooms.find(
                (x) => x.roomId === selectedRoom.id
              );
              if (!ins) return null;
              return (
                <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 text-[11px] text-slate-700">
                  <div className="font-semibold text-amber-900">
                    {ins.compassZone} · {ins.sunlightExposure}
                  </div>
                  <p className="mt-1 leading-relaxed">{ins.vastuNote}</p>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* PILLAR INSPECTOR */}
      {selectedPillar && (
        <div className="space-y-4">
          <div className="border-b border-slate-200 pb-2.5">
            <h3 className="text-sm font-bold text-slate-900">
              Structural Column
            </h3>
            <p className="text-[11px] capitalize text-slate-500">
              {selectedPillar.shape} RCC Pillar
            </p>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {(['square', 'round'] as const).map((shape) => (
              <button
                key={shape}
                type="button"
                onClick={() => updatePillar(selectedPillar.id, { shape })}
                className={`rounded-lg border py-1.5 font-semibold capitalize ${
                  selectedPillar.shape === shape
                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                {shape}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Width ({unitShort})
              </label>
              <UnitNumberInput
                valueMm={selectedPillar.widthMm}
                unit={unit}
                minMm={100}
                maxMm={2000}
                onChangeMm={(mm) =>
                  updatePillar(selectedPillar.id, { widthMm: mm })
                }
                className="font-mono-tabular w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Depth ({unitShort})
              </label>
              <UnitNumberInput
                valueMm={selectedPillar.depthMm}
                unit={unit}
                minMm={100}
                maxMm={2000}
                onChangeMm={(mm) =>
                  updatePillar(selectedPillar.id, { depthMm: mm })
                }
                className="font-mono-tabular w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              Column Height ({unitShort})
            </label>
            <UnitNumberInput
              valueMm={selectedPillar.heightMm}
              unit={unit}
              minMm={500}
              maxMm={8000}
              onChangeMm={(mm) =>
                updatePillar(selectedPillar.id, { heightMm: mm })
              }
              className="font-mono-tabular w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
            />
          </div>

          <button
            type="button"
            onClick={() => deletePillar(selectedPillar.id)}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50 py-2 font-semibold text-red-700 hover:bg-red-100"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Remove Pillar</span>
          </button>
        </div>
      )}

      {/* MEP POINT INSPECTOR */}
      {selectedMep && (
        <div className="space-y-4">
          <div className="border-b border-slate-200 pb-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold capitalize text-slate-900">
                {selectedMep.type.replace('-', ' ')}
              </h3>
              {selectedMep.autoGenerated && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                  Auto
                </span>
              )}
            </div>
            <p className="text-[11px] capitalize text-slate-500">
              {selectedMep.system} point
            </p>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              Point Label
            </label>
            <input
              type="text"
              value={selectedMep.label ?? ''}
              placeholder={selectedMep.type.replace('-', ' ')}
              onChange={(e) =>
                updateMepItem(selectedMep.id, { label: e.target.value })
              }
              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => deleteMepItem(selectedMep.id)}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50 py-2 font-semibold text-red-700 hover:bg-red-100"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Remove MEP Point</span>
          </button>
        </div>
      )}

      {/* MEP PIPE / CONDUIT INSPECTOR */}
      {selectedMepRun && (
        <div className="space-y-4">
          <div className="border-b border-slate-200 pb-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold capitalize text-slate-900">
                {selectedMepRun.type.replace('-', ' ')}
              </h3>
              {selectedMepRun.autoGenerated && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                  Auto
                </span>
              )}
            </div>
            <p className="font-mono-tabular mt-1 text-[11px] text-slate-500">
              Length: {formatLength(dist(selectedMepRun.start, selectedMepRun.end), unit)}
            </p>
          </div>

          <button
            type="button"
            onClick={() => deleteMepRun(selectedMepRun.id)}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50 py-2 font-semibold text-red-700 hover:bg-red-100"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Remove Pipe / Conduit</span>
          </button>
        </div>
      )}

      {/* DEFAULT PROJECT INSPECTOR */}
      {!selectedWall &&
        !selectedOpening &&
        !selectedFurniture &&
        !selectedRoom &&
        !selectedPillar &&
        !selectedMep &&
        !selectedMepRun && (
          <div className="space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <h3 className="text-sm font-bold text-slate-900">
                Plot &amp; Wall Settings
              </h3>
              <button
                type="button"
                onClick={onOpenPlotWizard}
                className="font-semibold text-blue-600 hover:underline"
              >
                Edit plot
              </button>
            </div>

            {/* Facing & Orientation */}
            <div>
              <span className="mb-1.5 flex items-center gap-1.5 font-semibold text-slate-700">
                <Compass className="h-3.5 w-3.5 text-blue-600" />
                Facing Direction
              </span>
              <div className="grid grid-cols-4 gap-1">
                {FACINGS.map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => updateConfig({ facing: f })}
                    className={`rounded border py-1.5 font-semibold capitalize transition ${
                      config.facing === f
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {f[0].toUpperCase()}
                  </button>
                ))}
              </div>

              <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2">
                <button
                  type="button"
                  onClick={() =>
                    updateConfig({
                      orientationMode:
                        config.orientationMode === 'front-bottom'
                          ? 'north-up'
                          : 'front-bottom',
                    })
                  }
                  className="text-[11px] font-semibold text-slate-700 hover:text-blue-600"
                >
                  {config.orientationMode === 'front-bottom'
                    ? 'Front at Bottom'
                    : 'North at Top'}
                </button>
                <label className="flex cursor-pointer items-center gap-1 text-[11px] font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={config.showSunlight}
                    onChange={(e) =>
                      updateConfig({ showSunlight: e.target.checked })
                    }
                    className="rounded border-slate-300"
                  />
                  <Sun className="h-3.5 w-3.5 text-amber-600" />
                  <span>Sun</span>
                </label>
              </div>
            </div>

            {/* Global Wall Widths & Heights */}
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    Boundary ({unitShort})
                  </label>
                  <UnitNumberInput
                    valueMm={config.boundaryWallWidthMm}
                    unit={unit}
                    minMm={25}
                    maxMm={1500}
                    onChangeMm={(mm) =>
                      updateConfig({ boundaryWallWidthMm: mm })
                    }
                    className="font-mono-tabular w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-900"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    Inner ({unitShort})
                  </label>
                  <UnitNumberInput
                    valueMm={config.innerWallWidthMm}
                    unit={unit}
                    minMm={20}
                    maxMm={1000}
                    onChangeMm={(mm) => updateConfig({ innerWallWidthMm: mm })}
                    className="font-mono-tabular w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    Wall Height ({unitShort})
                  </label>
                  <UnitNumberInput
                    valueMm={config.defaultWallHeightMm}
                    unit={unit}
                    minMm={1200}
                    maxMm={8000}
                    onChangeMm={(mm) =>
                      updateConfig({ defaultWallHeightMm: mm })
                    }
                    className="font-mono-tabular w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-900"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    Door Height ({unitShort})
                  </label>
                  <UnitNumberInput
                    valueMm={config.defaultDoorHeightMm ?? 2133.6}
                    unit={unit}
                    minMm={1500}
                    maxMm={4500}
                    onChangeMm={(mm) =>
                      updateConfig({ defaultDoorHeightMm: mm })
                    }
                    className="font-mono-tabular w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-900"
                  />
                </div>
              </div>
            </div>

            {/* Summary Metrics */}
            <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="flex justify-between">
                <span className="text-slate-500">Plot Footprint</span>
                <span className="font-mono-tabular font-semibold text-slate-900">
                  {formatLength(config.breadthMm, unit)} ×{' '}
                  {formatLength(config.lengthMm, unit)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Gross Area</span>
                <span className="font-mono-tabular font-semibold text-slate-900">
                  {formatArea(metrics.grossAreaSqMm, unit)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Usable Inner</span>
                <span className="font-mono-tabular font-semibold text-blue-600">
                  {formatArea(metrics.netInnerAreaSqMm, unit)}
                </span>
              </div>
            </div>

            {onOpenBoq && (
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onOpenBoq('boq')}
                  className="flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white py-2 font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Calculator className="h-3.5 w-3.5 text-blue-600" />
                  <span>BOQ Estimate</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenBoq('insights')}
                  className="flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white py-2 font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Sun className="h-3.5 w-3.5 text-amber-600" />
                  <span>Vastu / Light</span>
                </button>
              </div>
            )}

            {/* Detected Rooms List */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="font-bold text-slate-900">
                  Detected Rooms ({project.rooms.length})
                </span>
              </div>
              {project.rooms.length === 0 ? (
                <p className="rounded-lg border border-dashed border-slate-200 p-3 text-center text-[11px] text-slate-500">
                  Enclose walls or place a shape to auto-detect room areas.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {project.rooms.map((room) => (
                    <button
                      key={room.id}
                      type="button"
                      onClick={() => selectRoom(room.id)}
                      className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-2.5 py-2 text-left hover:border-blue-300 hover:bg-blue-50/40"
                    >
                      <div>
                        <div className="font-semibold text-slate-900">
                          {room.name}
                        </div>
                        <div className="font-mono-tabular text-[10px] text-slate-500">
                          {formatLength(room.widthMm, unit)} ×{' '}
                          {formatLength(room.heightMm, unit)}
                        </div>
                      </div>
                      <span className="font-mono-tabular font-semibold text-blue-600">
                        {formatArea(room.areaSqMm, unit)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
    </aside>
  );
};
