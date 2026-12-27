import { useState } from 'react';
import { formatINR, monthLabel } from '../../utils/format';

export type BarTone = 'income' | 'expense' | 'savings';

export interface BarMonth {
  year: number;
  month: number;
  bars: { label: string; value: string; tone: BarTone }[];
}

const barColors = { income: 'bg-income', expense: 'bg-expense', savings: 'bg-savings' };
const textColors = { income: 'text-income', expense: 'text-expense', savings: 'text-savings' };

// A month-by-month chart. The exact amounts show on hover, on focus and on tap.
export function MonthBars({ months, height = 160 }: { months: BarMonth[]; height?: number }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  const active = hovered ?? pinned;
  // Heights only draw the picture. The amounts themselves come from the server.
  const max = Math.max(...months.flatMap((m) => m.bars.map((b) => Math.abs(Number(b.value)))), 0);

  return (
    <div className="relative pt-20" onMouseLeave={() => setHovered(null)}>
      {active !== null && months[active] && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 z-10 w-44 rounded-lg border border-line-em bg-surface-el px-3 py-2"
          // Centred on its month, but never past either edge
          style={{ left: `clamp(0px, calc(${((active + 0.5) / months.length) * 100}% - 5.5rem), calc(100% - 11rem))` }}
        >
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink">
            {monthLabel(months[active].month, months[active].year)}
          </p>
          {months[active].bars.map((b) => (
            <p key={b.label} className="mt-1 flex justify-between gap-2 font-mono text-[11px]">
              <span className="uppercase text-muted">{b.label}</span>
              <span className={`font-semibold ${textColors[b.tone]}`}>{formatINR(b.value)}</span>
            </p>
          ))}
        </div>
      )}
      <div className="flex items-end gap-0.5 sm:gap-2">
        {months.map((m, i) => (
          <button
            key={`${m.year}-${m.month}`}
            type="button"
            className="flex min-w-0 flex-1 flex-col items-center gap-1.5 rounded transition-colors hover:bg-surface-hi"
            aria-pressed={pinned === i}
            aria-label={`${monthLabel(m.month, m.year)}: ${m.bars.map((b) => `${b.label} ${formatINR(b.value)}`).join(', ')}`}
            onMouseEnter={() => setHovered(i)}
            onFocus={() => setHovered(i)}
            onBlur={() => setHovered(null)}
            onClick={() => setPinned(pinned === i ? null : i)}
          >
            <span className="flex w-full items-end justify-center gap-px sm:gap-0.5" style={{ height }} aria-hidden="true">
              {m.bars.map((b) => {
                const size = max > 0 ? (Math.abs(Number(b.value)) / max) * height : 0;
                return (
                  <span
                    key={b.label}
                    className={`w-full max-w-[22px] rounded-t-sm transition-opacity ${barColors[b.tone]} ${
                      active === i || (active === null && i === months.length - 1) ? 'opacity-100' : 'opacity-50'
                    }`}
                    style={{ height: size > 0 ? Math.max(size, 2) : 0 }}
                  />
                );
              })}
            </span>
            <span className="font-mono text-[11px] uppercase text-muted" aria-hidden="true">
              {/* One letter on a phone, so twelve months fit */}
              <span className="sm:hidden">{monthLabel(m.month, m.year).slice(0, 1)}</span>
              <span className="hidden sm:inline">{monthLabel(m.month, m.year).slice(0, 3)}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
