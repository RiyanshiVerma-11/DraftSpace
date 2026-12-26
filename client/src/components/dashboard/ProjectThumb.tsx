import React from 'react';
import type { FloorPlanProject } from '../../types/floorplan.ts';
import { wallToPolygon } from '../../core/geometry.ts';

export const ProjectThumb: React.FC<{ project: FloorPlanProject }> = ({
  project,
}) => {
  const walls = project.walls ?? [];
  if (walls.length === 0) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-slate-50 text-xs text-slate-400">
        Empty plan
      </div>
    );
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const w of walls) {
    minX = Math.min(minX, w.start.x, w.end.x);
    minY = Math.min(minY, w.start.y, w.end.y);
    maxX = Math.max(maxX, w.start.x, w.end.x);
    maxY = Math.max(maxY, w.start.y, w.end.y);
  }

  const spanX = Math.max(1000, maxX - minX);
  const spanY = Math.max(1000, maxY - minY);
  const pad = Math.max(spanX, spanY) * 0.14;
  const vb = `${minX - pad} ${minY - pad} ${spanX + pad * 2} ${spanY + pad * 2}`;

  return (
    <svg
      viewBox={vb}
      className="h-full w-full bg-slate-50"
      preserveAspectRatio="xMidYMid meet"
    >
      {walls.map((wall) => {
        const poly = wallToPolygon(wall);
        const pts = poly.map((p) => `${p.x},${p.y}`).join(' ');
        return (
          <polygon
            key={wall.id}
            points={pts}
            fill={wall.role === 'boundary' ? '#1E293B' : '#64748B'}
          />
        );
      })}
    </svg>
  );
};
