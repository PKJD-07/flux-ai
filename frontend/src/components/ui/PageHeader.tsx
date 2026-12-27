import { ReactNode } from 'react';

interface PageHeaderProps {
  label: string;
  title: string;
  caption?: string;
  actions?: ReactNode;
}

export function PageHeader({ label, title, caption, actions }: PageHeaderProps) {
  return (
    <header className="mb-10 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <p className="text-sm text-muted">{label}</p>
        <h1 className="mt-1 break-words font-display text-[clamp(32px,4vw,44px)] font-semibold leading-tight tracking-tight text-ink">
          {title}
        </h1>
        {caption && <p className="mt-1 text-sm text-ink-2">{caption}</p>}
      </div>
      {actions}
    </header>
  );
}
