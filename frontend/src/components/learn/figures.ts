// The one line about the user's own money that opens a lesson. null means there is nothing to say.
import { bankApi, dashboardApi, goalApi, transactionApi } from '../../services/api';
import { DEMO_PERIOD, isDemo } from '../../demo/demoMode';
import { formatINR, formatPercent, todayIST } from '../../utils/format';
import type { Figure } from './lessons';

function currentPeriod() {
  if (isDemo) return DEMO_PERIOD;
  const [year, month] = todayIST().split('-').map(Number);
  return { month, year };
}

// The month before this one, which is complete
async function lastMonth() {
  const { month, year } = currentPeriod();
  const { data } = await dashboardApi.cashFlow(month, year);
  return data.months[data.months.length - 2];
}

export async function personalLine(figure: Figure): Promise<string | null> {
  if (figure === 'savings-rate') {
    const rate = (await lastMonth()).savings_rate;
    if (rate === null) return null; // no income, so there is no rate
    return Number(rate) < 0
      ? 'Last month you spent more than you earned.'
      : `Your savings rate last month was ${formatPercent(rate)}.`;
  }
  if (figure === 'spending') {
    const { expenses } = await lastMonth();
    return Number(expenses) > 0 ? `You spent ${formatINR(expenses)} last month.` : null;
  }
  if (figure === 'top-category') {
    const { month, year } = currentPeriod();
    const { data } = await dashboardApi.expenses(month, year);
    const [top] = data.categories
      .filter((c) => Number(c.previous) > 0)
      .sort((a, b) => Number(b.previous) - Number(a.previous));
    return top ? `Your biggest expense category last month was ${top.category_name}, at ${formatINR(top.previous)}.` : null;
  }
  if (figure === 'subscriptions') {
    const { data } = await transactionApi.listRecurringSeries();
    const count = data.filter((s) => s.type === 'expense' && !s.paused).length;
    return count ? `You have ${count} repeating ${count === 1 ? 'expense' : 'expenses'} set up.` : null;
  }
  if (figure === 'goal-savings') {
    const { total_saved } = (await goalApi.list()).data;
    return Number(total_saved) > 0 ? `You have ${formatINR(total_saved)} set aside towards your goals.` : null;
  }
  if (figure === 'credit-card') {
    const { accounts } = (await bankApi.list()).data;
    // Only draws the sentence. A card's balance is negative while money is owed
    const owed = accounts
      .filter((a) => a.type === 'credit' && Number(a.balance) < 0)
      .reduce((sum, a) => sum - Number(a.balance), 0);
    return owed > 0 ? `Your credit card accounts show ${formatINR(owed)} owed today.` : null;
  }
  return null;
}
