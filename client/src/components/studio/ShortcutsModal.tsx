import React from 'react';
import { X } from 'lucide-react';

const SHORTCUTS = [
  ['V', 'Select / Move wall or furniture'],
  ['Hold & Drag Room', 'Swap two rooms along with all furniture & fixtures'],
  ['Drag Door / Window', 'Slide along wall or move onto any other wall'],
  ['W', 'Free-draw walls (type number + Enter for exact length)'],
  ['S', 'Parametric shapes (Square, Rect, L-Shape, U-Shape)'],
  ['O', 'Insert Doors & Windows on walls'],
  ['F', 'Place scaled Furniture'],
  ['P', 'Place structural Pillars / Columns'],
  ['E', 'Smart Plumbing & Electrical (MEP) layer'],
  ['B', 'Upload & calibrate Blueprint trace image'],
  ['M', 'Measure tape distance'],
  ['R', 'Rotate L-Shape cutout / furniture 90°, or flip door swing'],
  ['Space + Drag', 'Pan canvas'],
  ['Ctrl + Z / Ctrl + Y', 'Undo / Redo'],
  ['Del / Backspace', 'Delete selected wall, door, or furniture'],
  ['Esc / Right Click', 'Finish current wall chain'],
];

export const ShortcutsModal: React.FC<{ onClose: () => void }> = ({
  onClose,
}) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
    <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-xl">
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
        <h2 className="text-sm font-bold text-slate-900">
          Studio Keyboard Shortcuts
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="divide-y divide-slate-100 px-5 py-2">
        {SHORTCUTS.map(([key, desc]) => (
          <div
            key={key}
            className="flex items-center justify-between gap-4 py-2 text-xs"
          >
            <span className="text-slate-600">{desc}</span>
            <kbd className="font-mono-tabular shrink-0 rounded border border-slate-200 bg-slate-100 px-2 py-0.5 font-semibold text-slate-800">
              {key}
            </kbd>
          </div>
        ))}
      </div>
    </div>
  </div>
);
