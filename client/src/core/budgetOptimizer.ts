import type {
  FloorMaterialId,
  FloorPlanProject,
  FurnitureMaterialId,
  RoomType,
  WallMaterialId,
} from '../types/floorplan.ts';

export type FinishTierId = 'economy' | 'standard' | 'premium' | 'luxury';

export interface FinishTierSpec {
  id: FinishTierId;
  label: string;
  tagline: string;
  ratePerSqFtInr: number;
  floorMaterialByRoom: Partial<Record<RoomType, FloorMaterialId>> & {
    default: FloorMaterialId;
  };
  wallMaterial: WallMaterialId;
  furnitureMaterial: FurnitureMaterialId;
  finishSummary: string[];
  accentHex: string;
}

export const FINISH_TIERS: FinishTierSpec[] = [
  {
    id: 'economy',
    label: 'Economy',
    tagline: 'Smart Budget Build',
    ratePerSqFtInr: 1250,
    floorMaterialByRoom: {
      default: 'concrete',
      bathroom: 'ceramic-tile',
      kitchen: 'ceramic-tile',
    },
    wallMaterial: 'plaster-white',
    furnitureMaterial: 'cream-linen',
    finishSummary: [
      'IPS / smooth concrete flooring (tile in wet areas)',
      'Standard crisp white emulsion paint',
      'Budget laminate / linen furnishings',
    ],
    accentHex: '#0F766E',
  },
  {
    id: 'standard',
    label: 'Standard',
    tagline: 'Balanced Indian Home',
    ratePerSqFtInr: 1650,
    floorMaterialByRoom: {
      default: 'ceramic-tile',
      living: 'terrazzo',
      dining: 'terrazzo',
      bedroom: 'ceramic-tile',
    },
    wallMaterial: 'warm-cream',
    furnitureMaterial: 'oak',
    finishSummary: [
      'Vitrified porcelain tiles & terrazzo living',
      'Warm cream acrylic plaster finish',
      'Commercial oak-finish carpentry',
    ],
    accentHex: '#2563EB',
  },
  {
    id: 'premium',
    label: 'Premium',
    tagline: 'Contemporary Upgrade',
    ratePerSqFtInr: 2200,
    floorMaterialByRoom: {
      default: 'oak-wood',
      living: 'marble-white',
      dining: 'marble-white',
      bathroom: 'ceramic-tile',
      kitchen: 'ceramic-tile',
    },
    wallMaterial: 'sage-mist',
    furnitureMaterial: 'walnut',
    finishSummary: [
      'Engineered oak bedrooms + marble hall',
      'Designer sage-mist interior walls',
      'Rich walnut veneer furniture',
    ],
    accentHex: '#7C3AED',
  },
  {
    id: 'luxury',
    label: 'Luxury',
    tagline: 'Signature Designer',
    ratePerSqFtInr: 2950,
    floorMaterialByRoom: {
      default: 'marble-white',
      bedroom: 'walnut-wood',
      study: 'walnut-wood',
      bathroom: 'marble-white',
      kitchen: 'marble-white',
    },
    wallMaterial: 'exposed-brick',
    furnitureMaterial: 'navy-velvet',
    finishSummary: [
      'Italian Carrara marble + walnut planks',
      'Feature exposed brick / textured walls',
      'Teak & navy velvet designer pieces',
    ],
    accentHex: '#B45309',
  },
];

const SQ_MM_TO_SQ_FT = 1 / 92903.04;

export function getBuiltUpAreaSqFt(
  project: Pick<FloorPlanProject, 'config' | 'rooms'>
): number {
  const fromRooms = project.rooms.reduce((acc, r) => acc + r.areaSqMm, 0);
  const rawSqMm =
    fromRooms > 0
      ? fromRooms
      : project.config.breadthMm * project.config.lengthMm * 0.78;
  return Math.max(120, Math.round(rawSqMm * SQ_MM_TO_SQ_FT));
}

export function formatInrLakhs(amountInr: number): string {
  const lakhs = amountInr / 100000;
  if (lakhs >= 100) return `₹${(lakhs / 100).toFixed(2)} Cr`;
  return `₹${lakhs.toFixed(1)} L`;
}

export function computeBudgetRange(
  project: Pick<FloorPlanProject, 'config' | 'rooms'>
): {
  areaSqFt: number;
  minInr: number;
  maxInr: number;
  tierCosts: Record<FinishTierId, number>;
} {
  const areaSqFt = getBuiltUpAreaSqFt(project);
  const tierCosts = {
    economy: areaSqFt * FINISH_TIERS[0].ratePerSqFtInr,
    standard: areaSqFt * FINISH_TIERS[1].ratePerSqFtInr,
    premium: areaSqFt * FINISH_TIERS[2].ratePerSqFtInr,
    luxury: areaSqFt * FINISH_TIERS[3].ratePerSqFtInr,
  };
  return {
    areaSqFt,
    minInr: tierCosts.economy,
    maxInr: tierCosts.luxury,
    tierCosts,
  };
}

/**
 * Picks the highest finish tier that fits within `targetBudgetInr`.
 */
export function selectBestTierForBudget(
  targetBudgetInr: number,
  areaSqFt: number
): FinishTierSpec {
  let chosen = FINISH_TIERS[0];
  for (const tier of FINISH_TIERS) {
    if (areaSqFt * tier.ratePerSqFtInr <= targetBudgetInr + 1) {
      chosen = tier;
    }
  }
  return chosen;
}

/**
 * Computes updated rooms, walls, and furniture with the target finish tier's
 * 3D PBR materials applied (pure function — safe for Zustand undo/redo).
 */
export function computeFinishTierMaterials(
  project: FloorPlanProject,
  tierId: FinishTierId
): {
  rooms: FloorPlanProject['rooms'];
  walls: FloorPlanProject['walls'];
  furniture: FloorPlanProject['furniture'];
  appliedTier: FinishTierSpec;
  estimatedCostInr: number;
} {
  const tier =
    FINISH_TIERS.find((t) => t.id === tierId) ?? FINISH_TIERS[1];
  const areaSqFt = getBuiltUpAreaSqFt(project);

  const rooms = project.rooms.map((r) => ({
    ...r,
    materialId:
      tier.floorMaterialByRoom[r.type] ?? tier.floorMaterialByRoom.default,
  }));

  const walls = project.walls.map((w) => ({
    ...w,
    materialId: w.role === 'boundary' ? tier.wallMaterial : 'plaster-white',
  }));

  const furniture = project.furniture.map((f) => {
    if (
      f.catalogId.startsWith('person-') ||
      f.catalogId.startsWith('puja-temple')
    ) {
      return f;
    }
    return {
      ...f,
      materialId: tier.furnitureMaterial,
    };
  });

  return {
    rooms,
    walls,
    furniture,
    appliedTier: tier,
    estimatedCostInr: areaSqFt * tier.ratePerSqFtInr,
  };
}
