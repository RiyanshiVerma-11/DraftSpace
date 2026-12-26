# Step 10 (Tier 1B): Real Solar Time-of-Day Sunlight & Shadow Simulation

## Objective
Turn the user's plot **Facing (`North / South / East / West`)** into a live architectural sunlight simulator across both 2D and 3D views using a time-of-day slider (`6:00 AM` to `6:30 PM`).

---

## 1. Solar Geometry Engine (`client/src/core/sunlight.ts`)
- [ ] Add `sunHour?: number` (default `9.5`) to `ProjectConfig`.
- [ ] Compute realistic sun azimuth (East at sunrise → South at midday → West at sunset) and solar altitude angle from `sunHour`.
- [ ] Transform real-world `(N, E, S, W)` sun vector into canvas/3D world coordinates using `getCompassMapping(facing, orientationMode)`.

## 2. 2D Window Light Beams & Time HUD
- [ ] Draw live sun position orb around the plot perimeter at the current `sunHour`.
- [ ] Project soft golden sunlight beams inward through every exterior window and glass sliding door facing the sun!
- [ ] Add a clean compact **Sun Time Slider** pill directly on the 2D/3D viewport when Sunlight is toggled ON.

## 3. 3D Dynamic Sun Light & Shadows
- [ ] Position the shadow-casting `DirectionalLight` dynamically along the solar arc in `Scene3DView.tsx` with warm sunrise/sunset color temperature transitioning to crisp noon daylight.

## Acceptance Criteria
1. Dragging the Sun Time slider from `6:00 AM` to `6:00 PM` visibly sweeps sunlight beams across 2D windows and shifts real 3D shadows accurately according to the selected plot Facing.
