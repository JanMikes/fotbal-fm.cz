'use client';

import { clsx } from 'clsx';
import type { MatchStatusFilter, SeasonHalf } from '@/lib/match-filters';
import FilterSelect from './FilterSelect';

const STATUS_OPTIONS = [
  { value: 'nadchazejici', label: 'Nadcházející' },
  { value: 'odehrane', label: 'Odehrané' },
  { value: 'vse', label: 'Všechny' },
] as const;

const HALF_OPTIONS = [
  { value: '', label: 'Celá sezóna' },
  { value: 'podzim', label: 'Podzim' },
  { value: 'jaro', label: 'Jaro' },
];

export function MatchStatusControl({ value, onChange, className }: {
  value: MatchStatusFilter;
  onChange: (value: MatchStatusFilter) => void;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label="Stav zápasů"
      className={clsx(
        'flex items-center gap-1 sm:gap-2 p-1.5 bg-surface-light rounded-full shadow-sm w-full sm:w-fit',
        className
      )}
    >
      {STATUS_OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={clsx(
            'flex-1 sm:flex-initial px-3 sm:px-6 py-2.5 rounded-full text-xs sm:text-sm font-semibold uppercase tracking-wide transition-all whitespace-nowrap',
            value === option.value
              ? 'bg-accent text-white'
              : 'text-primary/60 hover:text-primary'
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function SeasonHalfSelect({ value, onChange }: {
  value: SeasonHalf | null;
  onChange: (value: SeasonHalf | null) => void;
}) {
  return (
    <FilterSelect
      label="Část sezóny"
      value={value ?? ''}
      options={HALF_OPTIONS}
      onChange={(half) => onChange((half || null) as SeasonHalf | null)}
    />
  );
}
