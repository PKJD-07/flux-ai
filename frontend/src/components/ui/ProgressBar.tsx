interface ProgressBarProps {
  value: number; // percent, 0 to 100
  label: string; // read out by screen readers
  tone?: 'accent' | 'income' | 'expense' | 'savings' | 'warning' | 'critical';
}

const toneClasses = {
  accent: 'bg-accent',
  income: 'bg-income',
  expense: 'bg-expense',
  savings: 'bg-savings',
  warning: 'bg-warning',
  critical: 'bg-critical',
};

export function ProgressBar({ value, label, tone = 'accent' }: ProgressBarProps) {
  const percent = Math.min(100, Math.max(0, value || 0));

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(percent)}
      className="h-1 overflow-hidden rounded-full bg-surface-hi"
    >
      <div className={`h-full rounded-full transition-[width] duration-300 ${toneClasses[tone]}`} style={{ width: `${percent}%` }} />
    </div>
  );
}
