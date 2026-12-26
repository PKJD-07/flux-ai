import { formatINR } from '../../utils/format';

interface MoneyProps {
  amount: string | number; // the API sends money as a string
  tone?: 'ink' | 'income' | 'expense' | 'savings';
  signed?: boolean; // show a + in front of positive amounts
  className?: string;
}

const toneClasses = {
  ink: 'text-ink',
  income: 'text-income',
  expense: 'text-expense',
  savings: 'text-savings',
};

export function Money({ amount, tone = 'ink', signed = false, className = '' }: MoneyProps) {
  const plus = signed && Number(amount) > 0 ? '+' : '';

  return (
    <span className={`whitespace-nowrap font-mono tabular-nums ${toneClasses[tone]} ${className}`}>
      {plus}{formatINR(amount)}
    </span>
  );
}
