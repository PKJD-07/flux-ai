import { ReactNode } from 'react';
import { Skeleton } from './Skeleton';

export const captionClass = 'font-mono text-[11px] uppercase tracking-[0.12em] text-muted';

// A titled block of a page
export function Panel({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="min-w-0 rounded-xl border border-line bg-surface p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-mono text-[11px] uppercase tracking-[0.16em] text-accent">{title}</h2>
        {note && <p className={captionClass}>{note}</p>}
      </div>
      {children}
    </section>
  );
}

export function PageSkeleton() {
  return (
    <div className="space-y-4" role="status" aria-label="Loading">
      <Skeleton className="h-28 w-full" />
      <Skeleton className="h-64 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}
