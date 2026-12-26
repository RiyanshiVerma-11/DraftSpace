import React from 'react';
import {
  Calculator,
  Compass,
  Copy,
  FlipHorizontal2,
  FlipVertical2,
  Lock,
  RotateCw,
  Scissors,
  Sparkles,
  Sun,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  FLOOR_MATERIALS,
  FURNITURE_MATERIALS,
  WALL_MATERIALS,
} from '../../canvas/materials3d.ts';
import { angleDeg, dist } from '../../core/geometry.ts';
import { analyzeProjectInsights } from '../../core/insights.ts';
import { computePlotMetrics } from '../../core/plotGenerator.ts';
import { UNIT_SHORT, formatArea, formatLength } from '../../core/units.ts';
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
}> = ({ onOpenPlotWizard, onOpenBoq }) => {
  const {
    project,
    selectedWallId,
    selectedOpeningId,
    selectedFurnitureId,
    selectedRoomId,
    selectedPillarId,
    selectRoom,
    updateConfig,
    updateWall,
    splitWallAtMidpoint,
    deleteWall,
    updateOpening,
    deleteOpening,
    updateFurniture,
    duplicateFurniture,
    deleteFurniture,
    autoFurnishRoom,
    clearRoomFurniture,
    updatePillar,
    deletePillar,
    updateRoom,
  } = useStudioStore();

  if (!project) return null;
  const { config } = project;
  const unit = config.unit;
  const unitShort = UNIT_SHORT[unit];

  const selectedWall = selectedWallId
    ? project.walls.find((w) => w.id === selectedWallId)
    : null;
  const selectedOpening = selectedOpeningId
    ? project.openings.find((o) => o.id === selectedOpeningId)
    : null;
  const selectedFurniture = selectedFurnitureId
    ? project.furniture.find((f) => f.id === selectedFurnitureId)
    : null;
  const selectedRoom = selectedRoomId
    ? project.rooms.find((r) => r.id === selectedRoomId)
    : null;
  const selectedPillar = selectedPillarId
    ? (project.pillars ?? []).find((p) => p.id === selectedPillarId)
    : null;

  const metrics = computePlotMetrics(config);

  return (
    <aside className="w-72 shrink-0 overflow-y-auto border-l border-slate-200 bg-white p-4 text-xs">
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

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Width ({unitShort})
              </label>
              <UnitNumberInput
                valueMm={selectedFurniture.widthMm}
                unit={unit}
                minMm={150}
                onChangeMm={(mm) =>
                  updateFurniture(selectedFurniture.id, { widthMm: mm })
                }
                className="font-mono-tabular w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Depth ({unitShort})
              </label>
              <UnitNumberInput
                valueMm={selectedFurniture.depthMm}
                unit={unit}
                minMm={150}
                onChangeMm={(mm) =>
                  updateFurniture(selectedFurniture.id, { depthMm: mm })
                }
                className="font-mono-tabular w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>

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

          <div className="rounded-lg bg-slate-50 p-3 space-y-1.5">
            <div className="flex justify-between">
              <span className="text-slate-500">Clear Size</span>
              <span className="font-mono-tabular font-semibold text-slate-900">
                {formatLength(selectedRoom.widthMm, unit)} ×{' '}
                {formatLength(selectedRoom.heightMm, unit)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Net Carpet Area</span>
              <span className="font-mono-tabular font-semibold text-blue-600">
                {formatArea(selectedRoom.areaSqMm, unit)}
              </span>
            </div>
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

      {/* DEFAULT PROJECT INSPECTOR */}
      {!selectedWall &&
        !selectedOpening &&
        !selectedFurniture &&
        !selectedRoom &&
        !selectedPillar && (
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
