import React from 'react';
import { Box, FileCode2, FileImage, FileJson, FileText, X } from 'lucide-react';
import {
  exportAsJson,
  exportAsObj3D,
  exportAsPdf,
  exportAsPng,
  exportAsSvg,
} from '../../core/exporter.ts';
import { formatLength } from '../../core/units.ts';
import type { FloorPlanProject } from '../../types/floorplan.ts';

interface ExportModalProps {
  project: FloorPlanProject;
  onClose: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  project,
  onClose,
}) => {
  const cfg = project.config;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Export Floor Plan
            </h2>
            <p className="font-mono-tabular text-xs text-slate-500">
              {formatLength(cfg.breadthMm, cfg.unit)} ×{' '}
              {formatLength(cfg.lengthMm, cfg.unit)} · {cfg.facing.toUpperCase()}{' '}
              FACING
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid gap-3 p-6 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => {
              exportAsPng(project);
              onClose();
            }}
            className="flex items-start gap-3 rounded-xl border border-slate-200 p-4 text-left transition hover:border-blue-400 hover:bg-blue-50/40"
          >
            <FileImage className="mt-0.5 h-5 w-5 text-blue-600" />
            <div>
              <div className="text-sm font-semibold text-slate-900">
                PNG Blueprint
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                High-res image with title block &amp; dimensions.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              exportAsPdf(project);
              onClose();
            }}
            className="flex items-start gap-3 rounded-xl border border-slate-200 p-4 text-left transition hover:border-blue-400 hover:bg-blue-50/40"
          >
            <FileText className="mt-0.5 h-5 w-5 text-red-600" />
            <div>
              <div className="text-sm font-semibold text-slate-900">
                PDF Sheet
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                Printable sheet with Room Area Schedule.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              exportAsSvg(project);
              onClose();
            }}
            className="flex items-start gap-3 rounded-xl border border-slate-200 p-4 text-left transition hover:border-blue-400 hover:bg-blue-50/40"
          >
            <FileCode2 className="mt-0.5 h-5 w-5 text-emerald-600" />
            <div>
              <div className="text-sm font-semibold text-slate-900">
                SVG Vector
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                Layered CAD vectors in millimeter scale.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              exportAsObj3D(project);
              onClose();
            }}
            className="flex items-start gap-3 rounded-xl border border-slate-200 p-4 text-left transition hover:border-blue-400 hover:bg-blue-50/40"
          >
            <Box className="mt-0.5 h-5 w-5 text-indigo-600" />
            <div>
              <div className="text-sm font-semibold text-slate-900">
                3D Model (.obj)
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                Extruded walls, slabs &amp; fixtures in meters.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              exportAsJson(project);
              onClose();
            }}
            className="flex items-start gap-3 rounded-xl border border-slate-200 p-4 text-left transition hover:border-blue-400 hover:bg-blue-50/40"
          >
            <FileJson className="mt-0.5 h-5 w-5 text-slate-700" />
            <div>
              <div className="text-sm font-semibold text-slate-900">
                JSON Backup
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                Re-import into DraftSpace anytime.
              </p>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
};
