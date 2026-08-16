export const CHART_PALETTE = [
  '#8884d8', // purple
  '#82ca9d', // green
  '#ffc658', // yellow
  '#ff8042', // orange
  '#0088fe', // blue
  '#ff7300', // dark orange
  '#8dd1e1', // light blue
  '#d084d0', // pink
  '#87ceeb', // sky blue
  '#98fb98', // pale green
];

export function chartColor(index: number): string {
  return CHART_PALETTE[index % CHART_PALETTE.length];
}

export function getCategoryColors(categories: string[]): Record<string, string> {
  const colors: Record<string, string> = {};
  categories.forEach((cat, i) => {
    colors[cat] = chartColor(i);
  });
  return colors;
}

export const STATUS_COLORS = {
  on_track: '#22c55e', // green-500
  warning: '#f59e0b', // amber-500
  over: '#ef4444', // red-500
};

export const TYPE_COLORS = {
  income: '#22c55e',
  expense: '#ef4444',
};

// Chart colors with opacity for pie charts
export const CHART_COLORS = CHART_PALETTE;
export const CHART_COLORS_OPAQUE = CHART_PALETTE.map(color => color + 'CC'); // 80% opacity

// Budget status colors
export const BUDGET_STATUS_COLORS = {
  on_track: '#22c55e', // green-500
  warning: '#f59e0b', // amber-500
  over: '#ef4444', // red-500
};

export const BUDGET_STATUS_LABELS = {
  on_track: 'On Track',
  warning: 'Near Limit',
  over: 'Over Budget',
};

// Insight card colors
export const INSIGHT_TYPE_COLORS = {
  spending: {
    bg: 'bg-purple-50 dark:bg-purple-900/20',
    border: 'border-purple-200 dark:border-purple-800',
    text: 'text-purple-800 dark:text-purple-300',
  },
  budget_warning: {
    bg: 'bg-amber-50 dark:bg-amber-900/20',
    border: 'border-amber-200 dark:border-amber-800',
    text: 'text-amber-800 dark:text-amber-300',
  },
  positive: {
    bg: 'bg-green-50 dark:bg-green-900/20',
    border: 'border-green-200 dark:border-green-800',
    text: 'text-green-800 dark:text-green-300',
  },
};

export const INSIGHT_TYPE_ICONS = {
  spending: 'TrendingUp',
  budget_warning: 'AlertTriangle',
  positive: 'CheckCircle',
};