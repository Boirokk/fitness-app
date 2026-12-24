/** Date helpers that work on plain YYYY-MM-DD strings, so time zones and DST never shift a day. */
const pad = (n: number) => String(n).padStart(2, '0');

export function toISO(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const todayISO = () => toISO(new Date());

export function parseISO(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y!, m! - 1, d!, 12);
}

export function addDays(s: string, n: number): string {
  const [y, m, d] = s.split('-').map(Number);
  const t = new Date(Date.UTC(y!, m! - 1, d! + n));
  return t.toISOString().slice(0, 10);
}

export function diffDays(a: string, b: string): number {
  return Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);
}

/** 0 = Sunday … 6 = Saturday */
export const weekday = (s: string) => new Date(`${s}T00:00:00Z`).getUTCDay();

export function startOfWeek(s: string, weekStart: number): string {
  return addDays(s, -((weekday(s) - weekStart + 7) % 7));
}

export const startOfMonth = (s: string) => `${s.slice(0, 7)}-01`;

export function addMonths(s: string, n: number): string {
  const [y, m] = s.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1 + n, 1)).toISOString().slice(0, 10);
}

export function nextMonday(s: string): string {
  return addDays(s, (1 - weekday(s) + 7) % 7);
}

export function isDate(s: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && addDays(s, 0) === s;
}
