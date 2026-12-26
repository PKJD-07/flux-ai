import { ReactNode } from 'react';
import { TrendingUp, TrendingDown } from 'lucide-react';
import { Card } from './Card';

interface StatCardProps {
  title: string;
  value: string;
  prefix?: string;
  tone?: 'ink' | 'income' | 'expense' | 'savings';
  caption?: string;
  icon?: ReactNode;
  trend?: {
    value: string;
    isPositive: boolean;
  };
  className?: string;
}

const toneClasses = {
  ink: 'text-ink',
  income: 'text-income',
  expense: 'text-expense',
  savings: 'text-savings',
};

export function StatCard({ title, value, prefix = '', tone = 'ink', caption, icon, trend, className = '' }: StatCardProps) {
  const TrendIcon = trend?.isPositive ? TrendingUp : TrendingDown;

  return (
    <Card className={className}>
      {/* The icon sits beside the title so the amount gets the full width of the card */}
      <div className="flex items-center justify-between gap-3">
        <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">{title}</p>
        {icon && <div className="shrink-0 rounded-lg bg-surface-el p-2">{icon}</div>}
      </div>
      <p className={`mt-1.5 whitespace-nowrap font-display text-2xl font-bold leading-tight tracking-tight ${toneClasses[tone]}`}>
        {prefix}{value}
      </p>
      {caption && <p className="mt-1 font-mono text-[11px] text-muted">{caption}</p>}
      {trend && (
        <p className={`mt-2 flex items-start gap-1.5 font-mono text-[11px] ${trend.isPositive ? 'text-income' : 'text-expense'}`}>
          <TrendIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {trend.value}
        </p>
      )}
    </Card>
  );
}
