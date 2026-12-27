import { ReactNode } from 'react';

interface BadgeProps {
  children: ReactNode;
  tone?: 'neutral' | 'accent' | 'income' | 'expense' | 'savings' | 'warning' | 'critical' | 'ai';
}

const toneClasses = {
  neutral: 'text-ink-2',
  accent: 'text-accent',
  income: 'text-income',
  expense: 'text-expense',
  savings: 'text-savings',
  warning: 'text-warning',
  critical: 'text-critical',
  ai: 'text-ai',
};

export function Badge({ children, tone = 'neutral' }: BadgeProps) {
  return (
    <span className={`inline-block rounded-full bg-surface-el px-2.5 py-0.5 text-xs font-medium ${toneClasses[tone]}`}>
      {children}
    </span>
  );
}
