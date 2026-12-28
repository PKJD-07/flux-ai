import { useEffect, useRef } from 'react';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { ConfirmButton } from '../ui/ConfirmButton';
import { captionClass } from '../ui/Panel';
import { ProgressBar } from '../ui/ProgressBar';
import { BUDGET_STATUS_LABELS } from '../../utils/chartColors';
import { formatINR } from '../../utils/format';
import type { BudgetProgress } from '../../types';

const TONES = { on_track: 'income', warning: 'warning', over: 'critical' } as const;

interface BudgetCardProps {
  budget: BudgetProgress;
  name: string;
  highlighted: boolean; // arrived here from this budget on Overview
  onEdit: () => void;
  onDelete: () => void;
}

export function BudgetCard({ budget, name, highlighted, onEdit, onDelete }: BudgetCardProps) {
  const card = useRef<HTMLLIElement>(null);
  const tone = TONES[budget.status];
  const left = Number(budget.remaining);

  useEffect(() => {
    if (highlighted) card.current?.scrollIntoView({ block: 'center' });
  }, [highlighted]);

  return (
    <li ref={card} className={`rounded-3xl border bg-surface px-5 py-4 ${highlighted ? 'border-accent' : 'border-transparent'}`}>
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h3 className="min-w-[8rem] flex-1 break-words text-sm font-semibold text-ink">{name}</h3>
        <Badge tone={tone}>{BUDGET_STATUS_LABELS[budget.status]}</Badge>
        <span className="tabular-nums text-xs text-ink-2">
          {formatINR(budget.spent)} / {formatINR(budget.monthly_limit)}
        </span>
        <span className="ml-auto flex gap-2">
          <Button variant="surface" size="sm" onClick={onEdit} aria-label={`Edit ${name} budget`}>
            Edit
          </Button>
          <ConfirmButton label="Delete" name={`${name} budget`} onConfirm={onDelete} />
        </span>
      </div>
      <ProgressBar value={Number(budget.percent_used)} tone={tone} label={`${name} budget used`} />
      <div className={`mt-2 flex flex-wrap justify-between gap-2 ${captionClass}`}>
        <span>{budget.percent_used}% used</span>
        <span>{left < 0 ? `${formatINR(-left)} over` : `${formatINR(left)} remaining`}</span>
      </div>
    </li>
  );
}
