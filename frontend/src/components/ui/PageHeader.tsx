import { ReactNode } from 'react';

interface PageHeaderProps {
  label: string;
  title: string;
  caption?: string;
  actions?: ReactNode;
}

export function PageHeader({ label, title, caption, actions }: PageHeaderProps) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-accent">{label}</p>
        <h1 className="mt-1 break-words font-display text-[clamp(32px,5vw,56px)] font-bold uppercase leading-none tracking-tight text-ink">
          {title}
        </h1>
        {caption && <p className="mt-2 font-mono text-xs text-ink-2">{caption}</p>}
      </div>
      {actions}
    </header>
  );
}
