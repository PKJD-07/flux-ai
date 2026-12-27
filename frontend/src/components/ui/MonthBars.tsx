import { useState } from 'react';
import { formatINR, isBefore, monthLabel, NO_DATA } from '../../utils/format';

export type BarTone = 'income' | 'expense' | 'savings';

export interface BarMonth {
  year: number;
  month: number;
  bars: { label: string; value: string; tone: BarTone }[];
}

const barColors = { income: 'bg-income', expense: 'bg-expense', savings: 'bg-savings' };
const textColors = { income: 'text-income', expense: 'text-expense', savings: 'text-savings' };

interface MonthBarsProps {
  months: BarMonth[];
  since: string | null; // the date of the user's first transaction
  height?: number;
}

// A month-by-month chart. The exact amounts show on hover, on focus and on tap.
export function MonthBars({ months, since, height = 160 }: MonthBarsProps) {
  const [hovered, setHovered] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  const active = hovered ?? pinned;
  // Months are oldest first, so the ones with no data are all on the left
  const before = months.filter((m) => isBefore(m, since)).length;
  // Heights only draw the picture. The amounts themselves come from the server.
  const max = Math.max(...months.flatMap((m) => m.bars.map((b) => Math.abs(Number(b.value)))), 0);

  return (
    <div className="relative" onMouseLeave={() => setHovered(null)}>
      {active !== null && months[active] && (
        <div
          aria-hidden="true"
          // Floats above the chart, so it never covers a bar or needs space kept for it
          className="pointer-events-none absolute bottom-full z-10 mb-1 w-56 rounded-lg border border-line-em bg-surface-el px-3 py-2"
          // Centred on its month, but never past either edge
          style={{ left: `clamp(0px, calc(${((active + 0.5) / months.length) * 100}% - 7rem), calc(100% - 14rem))` }}
        >
          <p className="text-xs font-semibold text-ink">
            {monthLabel(months[active].month, months[active].year)}
          </p>
          {isBefore(months[active], since) ? (
            <p className="mt-1 font-mono text-[11px] text-muted">{NO_DATA}</p>
          ) : (
            months[active].bars.map((b) => (
              <p key={b.label} className="mt-1 flex justify-between gap-2 font-mono text-[11px]">
                <span className="text-muted">{b.label}</span>
                <span className={`font-semibold tabular-nums ${textColors[b.tone]}`}>{formatINR(b.value)}</span>
              </p>
            ))
          )}
        </div>
      )}
      <div className="relative flex items-end gap-0.5 sm:gap-2">
        {before > 0 && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-0 top-0 flex items-center justify-center border-b border-dashed border-line-em"
            style={{ width: `${(before / months.length) * 100}%`, height }}
          >
            {/* Turned on its side when there is only a month or two of room */}
            <span
              className={`whitespace-nowrap font-mono text-[11px] text-muted ${before < 3 ? 'rotate-180 [writing-mode:vertical-rl]' : ''}`}
            >
              {NO_DATA}
            </span>
          </span>
        )}
        {months.map((m, i) => (
          <button
            key={`${m.year}-${m.month}`}
            type="button"
            className="flex min-w-0 flex-1 flex-col items-center gap-1.5 rounded transition-colors hover:bg-surface-hi"
            aria-pressed={pinned === i}
            aria-label={`${monthLabel(m.month, m.year)}: ${
              isBefore(m, since) ? NO_DATA : m.bars.map((b) => `${b.label} ${formatINR(b.value)}`).join(', ')
            }`}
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
            <span className="text-[11px] text-muted" aria-hidden="true">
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
