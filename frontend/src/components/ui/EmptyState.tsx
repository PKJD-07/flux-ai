import { ReactNode } from 'react';

interface EmptyStateProps {
  title: string;
  message?: string;
  action?: ReactNode;
}

export function EmptyState({ title, message, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-3xl bg-surface px-6 py-16 text-center">
      <p className="font-display text-lg font-semibold text-ink">{title}</p>
      {message && <p className="max-w-sm text-sm text-ink-2">{message}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
