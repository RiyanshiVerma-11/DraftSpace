import React, { useEffect, useState } from 'react';
import type { UnitType } from '../../types/floorplan.ts';
import { fromMm, roundForUnit, toMm } from '../../core/units.ts';

interface UnitNumberInputProps {
  valueMm: number;
  unit: UnitType;
  onChangeMm: (mm: number) => void;
  minMm?: number;
  maxMm?: number;
  className?: string;
  id?: string;
  'aria-label'?: string;
}

export const UnitNumberInput: React.FC<UnitNumberInputProps> = ({
  valueMm,
  unit,
  onChangeMm,
  minMm = 1,
  maxMm = 1_000_000,
  className = '',
  id,
  'aria-label': ariaLabel,
}) => {
  const formatVal = (mm: number, u: UnitType) =>
    String(roundForUnit(fromMm(mm, u), u));

  const [text, setText] = useState<string>(() => formatVal(valueMm, unit));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setText(formatVal(valueMm, unit));
    }
  }, [valueMm, unit, focused]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setText(raw);
    const num = Number(raw);
    if (raw.trim() !== '' && Number.isFinite(num) && num > 0) {
      const nextMm = toMm(num, unit);
      if (nextMm >= minMm && nextMm <= maxMm) {
        onChangeMm(nextMm);
      }
    }
  };

  const handleBlur = () => {
    setFocused(false);
    const num = Number(text);
    if (!Number.isFinite(num) || num <= 0) {
      setText(formatVal(valueMm, unit));
      return;
    }
    const clampedMm = Math.max(minMm, Math.min(maxMm, toMm(num, unit)));
    onChangeMm(clampedMm);
    setText(formatVal(clampedMm, unit));
  };

  return (
    <input
      id={id}
      aria-label={ariaLabel}
      type="number"
      step="any"
      min={0}
      value={text}
      onFocus={() => setFocused(true)}
      onChange={handleChange}
      onBlur={handleBlur}
      className={className}
    />
  );
};
