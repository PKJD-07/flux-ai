import { ChevronLeft, ChevronRight } from 'lucide-react';
import { isDemo } from '../../demo/demoMode';

const MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

interface MonthPickerProps {
  month: number; // 1 to 12
  year: number;
  onChange: (month: number, year: number) => void;
}

const arrowClass = 'p-2.5 text-ink-2 transition-colors hover:bg-surface-hi hover:text-ink focus-visible:-outline-offset-2';

export function MonthPicker({ month, year, onChange }: MonthPickerProps) {
  const step = (delta: number) => {
    const date = new Date(year, month - 1 + delta, 1); // rolls over into the next or previous year
    onChange(date.getMonth() + 1, date.getFullYear());
  };

  // The demo has figures for one month only
  if (isDemo) {
    return (
      <span className="rounded-full bg-surface px-4 py-2 text-sm text-ink">
        {MONTHS[month - 1]} {year}
      </span>
    );
  }

  return (
    <div className="inline-flex items-center overflow-hidden rounded-full bg-surface">
      <button type="button" className={arrowClass} onClick={() => step(-1)} aria-label="Previous month">
        <ChevronLeft className="h-4 w-4" />
      </button>
      <span className="min-w-[96px] text-center text-sm tabular-nums text-ink" aria-live="polite">
        {MONTHS[month - 1]} {year}
      </span>
      <button type="button" className={arrowClass} onClick={() => step(1)} aria-label="Next month">
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
}
