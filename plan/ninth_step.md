# Step 9 (Tier 1A): Detailed 3D Furniture Assemblies & Procedural PBR Materials

## Objective
Replace placeholder 3D furniture boxes and flat floor/wall colors with multi-part architectural 3D furniture assemblies and procedural canvas-generated PBR textures selectable per room and wall.

---

## 1. Material System (`client/src/canvas/materials3d.ts`)
- [ ] Extend `RoomZone` with `materialId?: FloorMaterialId` (`oak-wood`, `walnut-wood`, `marble-white`, `ceramic-tile`, `terrazzo`, `concrete`) and `WallSegment` with `materialId?: WallMaterialId` (`plaster-white`, `warm-cream`, `sage-mist`, `slate-accent`, `exposed-brick`).
- [ ] Generate crisp tileable `THREE.CanvasTexture` assets in memory (zero broken external URLs) with proper UV repeat scaling per meter.
- [ ] Add visual swatch pickers in `InspectorPanel.tsx` for Rooms (floor material) and Walls (wall paint/finish).

## 2. Procedural 3D Furniture Models (`client/src/canvas/furniture3d.ts`)
- [ ] Build multi-part `THREE.Group` builders auto-fitted to exact item `widthMm × heightMm × depthMm`:
  - Living: 3-Seat Sofa, L-Sectional Sofa, Lounge Chair, Glass/Oak Coffee Table, TV Console + Screen
  - Bedroom: Queen/King/Single Beds (headboard, mattress, duvet, pillows), Wardrobe, Study Desk + Laptop + Chair
  - Dining & Kitchen: 4-Seat & 6-Seat Dining Sets with chairs, Counter with Sink & Faucet, Cooktop with 4 burners, Double-Door Fridge
  - Bathroom & Circulation: Toilet (WC), Vanity + Mirror, Glass Shower Enclosure, Bathtub, Stepped Straight Staircase with handrail.

## Acceptance Criteria
1. Every furniture catalog item renders as a recognizable multi-part 3D model casting shadows onto textured room floors.
2. Changing a room's floor material or wall finish in the Inspector updates 3D textures immediately and persists across saves.
