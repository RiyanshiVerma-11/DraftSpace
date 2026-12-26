import type {
  FurnitureCategory,
  OpeningType,
} from '../types/floorplan.ts';

export interface OpeningCatalogEntry {
  type: OpeningType;
  label: string;
  kind: 'door' | 'window';
  widthMm: number;
  heightMm: number;
  sillHeightMm: number;
}

export const OPENING_CATALOG: OpeningCatalogEntry[] = [
  {
    type: 'door-single',
    label: 'Single Door',
    kind: 'door',
    widthMm: 914.4, // 3 ft
    heightMm: 2133.6, // 7 ft
    sillHeightMm: 0,
  },
  {
    type: 'door-main',
    label: 'Main Entrance',
    kind: 'door',
    widthMm: 1219.2, // 4 ft
    heightMm: 2286, // 7.5 ft
    sillHeightMm: 0,
  },
  {
    type: 'door-double',
    label: 'Double Door',
    kind: 'door',
    widthMm: 1524, // 5 ft
    heightMm: 2133.6,
    sillHeightMm: 0,
  },
  {
    type: 'door-sliding',
    label: 'Sliding Door',
    kind: 'door',
    widthMm: 1828.8, // 6 ft
    heightMm: 2133.6,
    sillHeightMm: 0,
  },
  {
    type: 'archway',
    label: 'Open Archway',
    kind: 'door',
    widthMm: 1219.2,
    heightMm: 2286,
    sillHeightMm: 0,
  },
  {
    type: 'window-standard',
    label: 'Standard Window',
    kind: 'window',
    widthMm: 1219.2, // 4 ft
    heightMm: 1219.2,
    sillHeightMm: 914.4, // 3 ft
  },
  {
    type: 'window-wide',
    label: 'Wide Window',
    kind: 'window',
    widthMm: 1828.8, // 6 ft
    heightMm: 1371.6,
    sillHeightMm: 914.4,
  },
  {
    type: 'window-vent',
    label: 'Bath Ventilator',
    kind: 'window',
    widthMm: 609.6, // 2 ft
    heightMm: 609.6,
    sillHeightMm: 1524,
  },
];

export interface FurnitureCatalogEntry {
  catalogId: string;
  name: string;
  category: FurnitureCategory;
  widthMm: number;
  depthMm: number;
  heightMm: number;
}

export const FURNITURE_CATALOG: FurnitureCatalogEntry[] = [
  // Living
  {
    catalogId: 'sofa-3seat',
    name: '3-Seat Sofa',
    category: 'living',
    widthMm: 2134,
    depthMm: 914,
    heightMm: 820,
  },
  {
    catalogId: 'sofa-l',
    name: 'L-Sectional Sofa',
    category: 'living',
    widthMm: 2743,
    depthMm: 1829,
    heightMm: 820,
  },
  {
    catalogId: 'armchair',
    name: 'Lounge Chair',
    category: 'living',
    widthMm: 860,
    depthMm: 860,
    heightMm: 800,
  },
  {
    catalogId: 'coffee-table',
    name: 'Coffee Table',
    category: 'living',
    widthMm: 1219,
    depthMm: 610,
    heightMm: 450,
  },
  {
    catalogId: 'tv-console',
    name: 'TV Console',
    category: 'living',
    widthMm: 1829,
    depthMm: 457,
    heightMm: 520,
  },

  // Bedroom
  {
    catalogId: 'bed-queen',
    name: 'Queen Bed',
    category: 'bedroom',
    widthMm: 1524,
    depthMm: 2032,
    heightMm: 550,
  },
  {
    catalogId: 'bed-king',
    name: 'King Bed',
    category: 'bedroom',
    widthMm: 1829,
    depthMm: 2032,
    heightMm: 550,
  },
  {
    catalogId: 'bed-single',
    name: 'Single Bed',
    category: 'bedroom',
    widthMm: 990,
    depthMm: 1905,
    heightMm: 520,
  },
  {
    catalogId: 'wardrobe',
    name: 'Wardrobe',
    category: 'bedroom',
    widthMm: 1829,
    depthMm: 610,
    heightMm: 2134,
  },
  {
    catalogId: 'study-desk',
    name: 'Study Desk',
    category: 'bedroom',
    widthMm: 1372,
    depthMm: 686,
    heightMm: 750,
  },

  // Dining & Kitchen
  {
    catalogId: 'dining-4',
    name: '4-Seat Dining',
    category: 'dining-kitchen',
    widthMm: 1372,
    depthMm: 914,
    heightMm: 760,
  },
  {
    catalogId: 'dining-6',
    name: '6-Seat Dining',
    category: 'dining-kitchen',
    widthMm: 1829,
    depthMm: 990,
    heightMm: 760,
  },
  {
    catalogId: 'kitchen-counter',
    name: 'Kitchen Counter',
    category: 'dining-kitchen',
    widthMm: 2438,
    depthMm: 610,
    heightMm: 860,
  },
  {
    catalogId: 'kitchen-cabinet-l',
    name: 'L-Shaped Kitchen Cabinet',
    category: 'dining-kitchen',
    widthMm: 2438,
    depthMm: 1829,
    heightMm: 860,
  },
  {
    catalogId: 'kitchen-cabinet-u',
    name: 'U-Shaped Kitchen Cabinet',
    category: 'dining-kitchen',
    widthMm: 2743,
    depthMm: 2134,
    heightMm: 860,
  },
  {
    catalogId: 'kitchen-double-sink',
    name: 'Double-Sink Cabinet',
    category: 'dining-kitchen',
    widthMm: 1829,
    depthMm: 610,
    heightMm: 860,
  },
  {
    catalogId: 'kitchen-open-slab',
    name: 'Open Kitchen Slab',
    category: 'dining-kitchen',
    widthMm: 1829,
    depthMm: 762,
    heightMm: 900,
  },
  {
    catalogId: 'kitchen-island',
    name: 'Kitchen Island Slab',
    category: 'dining-kitchen',
    widthMm: 1829,
    depthMm: 1067,
    heightMm: 900,
  },
  {
    catalogId: 'stove-hob',
    name: 'Cooktop / Hob',
    category: 'dining-kitchen',
    widthMm: 762,
    depthMm: 533,
    heightMm: 860,
  },
  {
    catalogId: 'fridge',
    name: 'Refrigerator',
    category: 'dining-kitchen',
    widthMm: 838,
    depthMm: 762,
    heightMm: 1750,
  },

  // Bathroom
  {
    catalogId: 'toilet',
    name: 'Toilet (WC)',
    category: 'bathroom',
    widthMm: 457,
    depthMm: 711,
    heightMm: 760,
  },
  {
    catalogId: 'vanity-sink',
    name: 'Wash Basin',
    category: 'bathroom',
    widthMm: 762,
    depthMm: 508,
    heightMm: 850,
  },
  {
    catalogId: 'shower',
    name: 'Shower Enclosure',
    category: 'bathroom',
    widthMm: 1067,
    depthMm: 1067,
    heightMm: 2100,
  },
  {
    catalogId: 'bathtub',
    name: 'Bathtub',
    category: 'bathroom',
    widthMm: 1676,
    depthMm: 762,
    heightMm: 550,
  },

  // Puja / Sacred
  {
    catalogId: 'puja-temple',
    name: 'Puja Temple (Mandir)',
    category: 'puja',
    widthMm: 1067, // 3.5 ft breadth
    depthMm: 610, // 2 ft length/depth
    heightMm: 2134, // 7 ft height
  },
  {
    catalogId: 'puja-temple-compact',
    name: 'Compact Puja Mandir',
    category: 'puja',
    widthMm: 762, // 2.5 ft breadth
    depthMm: 457, // 1.5 ft length/depth
    heightMm: 1372, // 4.5 ft height
  },

  // People (Human Scale & Space Checkers)
  {
    catalogId: 'person-standing',
    name: 'Person (Standing)',
    category: 'people',
    widthMm: 520, // ~20.5 in shoulder breadth
    depthMm: 340, // ~13.4 in body depth
    heightMm: 1700, // ~5'7" standing height
  },
  {
    catalogId: 'person-walking',
    name: 'Person (Walking)',
    category: 'people',
    widthMm: 540,
    depthMm: 640, // forward stride space
    heightMm: 1700,
  },
  {
    catalogId: 'person-seated',
    name: 'Person (Seated)',
    category: 'people',
    widthMm: 520,
    depthMm: 620, // seated leg & lap clearance
    heightMm: 1260,
  },
  {
    catalogId: 'person-couple',
    name: 'Two People (Side-by-Side)',
    category: 'people',
    widthMm: 1060, // two adults passing / standing together
    depthMm: 400,
    heightMm: 1700,
  },
  {
    catalogId: 'person-child',
    name: 'Child',
    category: 'people',
    widthMm: 400,
    depthMm: 280,
    heightMm: 1200,
  },

  // Circulation
  {
    catalogId: 'stairs-straight',
    name: 'Straight Staircase',
    category: 'circulation',
    widthMm: 1067,
    depthMm: 3048,
    heightMm: 2900,
  },
  {
    catalogId: 'stairs-l',
    name: 'L-Shaped Staircase',
    category: 'circulation',
    widthMm: 2400,
    depthMm: 2400,
    heightMm: 2900,
  },
  {
    catalogId: 'stairs-u',
    name: 'U-Shaped (Dog-Leg)',
    category: 'circulation',
    widthMm: 2200,
    depthMm: 2800,
    heightMm: 2900,
  },
];
