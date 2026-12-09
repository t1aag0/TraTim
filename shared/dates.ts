// Outils de dates sur des chaînes « AAAA-MM-JJ », sans fuseau horaire
// (on travaille en UTC pour éviter les décalages d'heure d'été).

const RE_ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isIsoDate(s: string): boolean {
  const m = RE_ISO.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

function toUtc(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function fromUtc(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Date du jour selon l'horloge locale de l'ordinateur. */
export function todayLocal(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(s: string, n: number): string {
  const d = toUtc(s);
  d.setUTCDate(d.getUTCDate() + n);
  return fromUtc(d);
}

export function addMonths(s: string, n: number): string {
  const d = toUtc(s);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return fromUtc(d);
}

/** 0 = lundi … 6 = dimanche */
export function weekdayIndex(s: string): number {
  return (toUtc(s).getUTCDay() + 6) % 7;
}

export const WEEKDAYS_FR = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
export const MONTHS_FR = [
  'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
  'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
];

export function startOfWeek(s: string): string {
  return addDays(s, -weekdayIndex(s));
}
export function endOfWeek(s: string): string {
  return addDays(startOfWeek(s), 6);
}
export function startOfMonth(s: string): string {
  return s.slice(0, 8) + '01';
}
export function endOfMonth(s: string): string {
  const d = toUtc(startOfMonth(s));
  return fromUtc(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)));
}
export function startOfYear(s: string): string {
  return s.slice(0, 4) + '-01-01';
}
export function endOfYear(s: string): string {
  return s.slice(0, 4) + '-12-31';
}

/** Numéro de semaine ISO 8601. */
export function isoWeekNumber(s: string): number {
  const d = toUtc(s);
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day + 3);
  const firstThursday = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const diff = (d.getTime() - firstThursday.getTime()) / 86400000;
  return 1 + Math.round((diff - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((toUtc(b).getTime() - toUtc(a).getTime()) / 86400000);
}

/** Accepte « AAAA-MM-JJ », « JJ/MM/AAAA », « JJ-MM-AAAA », « JJ.MM.AAAA » (et années sur 2 chiffres). */
export function parseFlexibleDate(raw: string): string | null {
  const s = raw.trim();
  if (isIsoDate(s.slice(0, 10)) && (s.length === 10 || /[T ]/.test(s[10]))) return s.slice(0, 10);
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?!\d)/.exec(s);
  if (!m) return null;
  let y = +m[3];
  if (m[3].length === 2) y += 2000;
  const iso = `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return isIsoDate(iso) ? iso : null;
}
