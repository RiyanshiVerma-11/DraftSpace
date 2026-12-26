# Step 12 (Tier 2A): Blueprint / Sketch Image Upload & Scale Calibration

## Objective
Allow users to upload an existing architectural drawing, PDF snapshot, or hand-drawn sketch ("naksha"), calibrate its scale using a known wall length, and trace walls directly over it.

---

## 1. Underlay Data Model & Upload
- [ ] Add optional `underlay?: { imageDataUrl: string; xMm: number; yMm: number; widthMm: number; heightMm: number; opacity: number; locked: boolean }` to `FloorPlanProject`.
- [ ] Add **Upload Blueprint** button in Studio toolbar supporting PNG/JPG/WebP.

## 2. 2-Point Reference Scale Calibration
- [ ] Interactive calibration tool: click two known points on the uploaded image (e.g., outer plot corner to corner) and enter the real distance (`30 ft`, `900 cm`, etc.) to rescale the image proportionally to exact millimeters.
- [ ] Opacity slider (`10%–100%`), offset nudge, Lock/Unlock toggle, and Clear Underlay.

## Acceptance Criteria
1. Uploading an image and calibrating one 30 ft span sizes the entire underlay accurately so traced walls match real plot dimensions.
