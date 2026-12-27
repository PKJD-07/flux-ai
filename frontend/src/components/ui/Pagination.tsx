import { Button } from './Button';

interface PaginationProps {
  page: number;
  pageSize: number;
  total: number;
  onChange: (page: number) => void;
}

export function Pagination({ page, pageSize, total, onChange }: PaginationProps) {
  const pages = Math.ceil(total / pageSize);
  if (pages <= 1) return null;

  return (
    <nav className="flex items-center justify-center gap-3" aria-label="Pages">
      <Button variant="surface" size="sm" onClick={() => onChange(page - 1)} disabled={page <= 1}>
        Previous
      </Button>
      <span className="font-mono text-[11px] uppercase tracking-wider text-muted">
        Page {page} of {pages}
      </span>
      <Button variant="surface" size="sm" onClick={() => onChange(page + 1)} disabled={page >= pages}>
        Next
      </Button>
    </nav>
  );
}
