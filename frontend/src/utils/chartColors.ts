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