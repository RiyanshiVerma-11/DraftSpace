import type { Point2D } from '../types/floorplan.ts';

export type EditableEntityKind =
  | 'furniture'
  | 'opening'
  | 'pillar'
  | 'mep-item'
  | 'wall'
  | 'room';

export interface EditableHitRef {
  kind: EditableEntityKind;
  id: string;
  wallId?: string;
}

export interface ObjectWithUserData {
  userData?: Record<string, unknown>;
  parent?: ObjectWithUserData | null;
}

const VALID_KINDS = new Set<EditableEntityKind>([
  'furniture',
  'opening',
  'pillar',
  'mep-item',
  'wall',
  'room',
]);

/**
 * Walks up a Three.js object's ancestor chain to resolve the nearest tagged
 * floor-plan entity (`furniture`, `opening`, `pillar`, `mep-item`, `wall`, or `room`).
 */
export function resolveEditableHitFromObject(
  obj: ObjectWithUserData | null | undefined
): EditableHitRef | null {
  let cur: ObjectWithUserData | null | undefined = obj;
  while (cur) {
    const kind = cur.userData?.entityKind as EditableEntityKind | undefined;
    const id = cur.userData?.entityId;
    if (kind && VALID_KINDS.has(kind) && typeof id === 'string' && id.length > 0) {
      const wallId =
        typeof cur.userData?.wallId === 'string'
          ? cur.userData.wallId
          : undefined;
      return wallId ? { kind, id, wallId } : { kind, id };
    }
    cur = cur.parent;
  }
  return null;
}

/**
 * Computes clamped 2D floor coordinates (in mm) when dragging an object in 3D space.
 */
export function compute3DFloorDragPositionMm(
  startEntityMm: Point2D,
  pointerStartMm: Point2D,
  pointerCurMm: Point2D,
  boundsMm: { minX: number; maxX: number; minY: number; maxY: number },
  snapStepMm = 0
): Point2D {
  let nextX = startEntityMm.x + (pointerCurMm.x - pointerStartMm.x);
  let nextY = startEntityMm.y + (pointerCurMm.y - pointerStartMm.y);

  if (snapStepMm > 1) {
    nextX = Math.round(nextX / snapStepMm) * snapStepMm;
    nextY = Math.round(nextY / snapStepMm) * snapStepMm;
  }

  return {
    x: Math.max(boundsMm.minX, Math.min(boundsMm.maxX, nextX)),
    y: Math.max(boundsMm.minY, Math.min(boundsMm.maxY, nextY)),
  };
}
