import { BudgetCard } from './BudgetCard';
import type { BudgetProgress, Category } from '../../types';

interface BudgetListProps {
  budgets: BudgetProgress[];
  categories: Category[];
  highlightId?: string;
  onEdit: (budget: BudgetProgress) => void;
  onDelete: (budget: BudgetProgress) => void;
}

export function BudgetList({ budgets, categories, highlightId, onEdit, onDelete }: BudgetListProps) {
  // A subcategory is shown as "Parent / Child"
  const nameOf = (budget: BudgetProgress) => {
    const category = categories.find((c) => c.id === budget.category_id);
    const parent = categories.find((c) => c.id === category?.parent_category_id);
    return parent ? `${parent.name} / ${category!.name}` : (budget.category_name ?? 'Unknown category');
  };

  return (
    <ul className="space-y-3">
      {budgets.map((budget) => (
        <BudgetCard
          key={budget.id}
          budget={budget}
          name={nameOf(budget)}
          highlighted={budget.id === highlightId}
          onEdit={() => onEdit(budget)}
          onDelete={() => onDelete(budget)}
        />
      ))}
    </ul>
  );
}
