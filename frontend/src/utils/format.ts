// Whole rupees are shown without ".00". Paise show when there are any
export function formatINR(amount: string | number): string {
  return formatINRExact(amount).replace(/\.00$/, '');
}

// Always with paise: for transaction lists and forms
export function formatINRExact(amount: string | number): string {
  const num = typeof amount === 'string' ? parseFloat(amount) : amount;
  if (isNaN(num)) return '₹0.00';

  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatINRCompact(amount: string | number): string {
  const num = typeof amount === 'string' ? parseFloat(amount) : amount;
  if (isNaN(num)) return '₹0';

  if (num >= 10000000) {
    return `₹${(num / 10000000).toFixed(1)}Cr`;
  }
  if (num >= 100000) {
    return `₹${(num / 100000).toFixed(1)}L`;
  }
  if (num >= 1000) {
    return `₹${(num / 1000).toFixed(1)}K`;
  }
  return formatINR(num);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// "Today" is the date in India, not on this computer. en-CA gives YYYY-MM-DD.
export function todayIST(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

export function monthLabel(month: number, year: number): string {
  return `${MONTHS[month - 1]} ${year}`;
}

export const NO_DATA = 'No data yet';

// True for a month that ended before the user's first transaction (`since`, as YYYY-MM-DD)
export function isBefore({ year, month }: { year: number; month: number }, since: string | null): boolean {
  return Boolean(since) &&`${year}-${String(month).padStart(2, '0')}` < since!.slice(0, 7);
}

// The first and last day of a month, as the API's date filters expect them
export function monthRange(month: number, year: number): { date_from: string; date_to: string } {
  const prefix = `${year}-${String(month).padStart(2, '0')}`;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { date_from: `${prefix}-01`, date_to: `${prefix}-${lastDay}` };
}

export const DATE_FORMATS = ['DD MMM YYYY', 'DD/MM/YYYY', 'YYYY-MM-DD'] as const;
export type DateFormat = (typeof DATE_FORMATS)[number];

let dateFormat: DateFormat = DATE_FORMATS[0];

// Called by the app store, which remembers the choice
export function setDateFormat(format: DateFormat) {
  dateFormat = format;
}

export function formatDate(dateStr: string): string {
  try {
    const date = new Date(dateStr);
    if (dateFormat !== 'DD MMM YYYY') {
      const [year, month, day] = date.toISOString().slice(0, 10).split('-');
      return dateFormat === 'YYYY-MM-DD' ? `${year}-${month}-${day}` : `${day}/${month}/${year}`;
    }
    return new Intl.DateTimeFormat('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC', // a plain date is read as UTC, so print it as UTC to keep the same day
    }).format(date);
  } catch {
    return dateStr;
  }
}

export function formatDateShort(dateStr: string): string {
  try {
    const date = new Date(dateStr);
    return new Intl.DateTimeFormat('en-IN', {
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
    }).format(date);
  } catch {
    return dateStr;
  }
}

export function formatPercent(value: string | number): string {
  const num = typeof value === 'string' ? parseFloat(value) : value;
  if (isNaN(num)) return '0%';

  return new Intl.NumberFormat('en-IN', {
    style: 'percent',
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(num);
}

export function parseDecimal(value: string): number {
  return parseFloat(value) || 0;
}