// Formats français pour les montants, pourcentages et dates.
const cache = new Map<string, Intl.NumberFormat>();
function nf(key: string, opts: Intl.NumberFormatOptions) {
  let f = cache.get(key);
  if (!f) {
    f = new Intl.NumberFormat('fr-FR', opts);
    cache.set(key, f);
  }
  return f;
}

export const MASK = '••••••';

/** Montant en centimes → « 1 234,56 € » ; `sign` ajoute + ou −. */
export function fmtMoney(cents: number | null | undefined, currency = 'EUR', opts: { sign?: boolean; masked?: boolean; decimals?: boolean } = {}): string {
  if (cents == null || !Number.isFinite(cents)) return '—';
  if (opts.masked) return `${MASK}`;
  const dec = opts.decimals === false ? 0 : 2;
  const f = nf(`m|${currency}|${opts.sign}|${dec}`, {
    style: 'currency', currency, minimumFractionDigits: dec, maximumFractionDigits: dec,
    signDisplay: opts.sign ? 'exceptZero' : 'auto',
  });
  return f.format(cents / 100);
}

/** Montant compact pour les axes de graphiques (« 12,5 k€ »). */
export function fmtMoneyCompact(cents: number, currency = 'EUR', masked = false): string {
  if (masked) return '•••';
  return nf(`c|${currency}`, { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 2 }).format(cents / 100);
}

export function fmtPct(x: number | null | undefined, opts: { sign?: boolean; decimals?: number } = {}): string {
  if (x == null || !Number.isFinite(x)) return '—';
  const d = opts.decimals ?? 2;
  return nf(`p|${opts.sign}|${d}`, {
    style: 'percent', minimumFractionDigits: d, maximumFractionDigits: d, signDisplay: opts.sign ? 'exceptZero' : 'auto',
  }).format(x);
}

export function fmtNum(x: number | null | undefined, decimals = 2, sign = false): string {
  if (x == null) return '—';
  if (x === Infinity) return '∞';
  if (!Number.isFinite(x)) return '—';
  return nf(`n|${decimals}|${sign}`, { maximumFractionDigits: decimals, minimumFractionDigits: 0, signDisplay: sign ? 'exceptZero' : 'auto' }).format(x);
}

export function fmtPrice(x: number | null | undefined): string {
  if (x == null) return '';
  return nf('prix', { maximumFractionDigits: 6 }).format(x);
}

const dtf = new Map<string, Intl.DateTimeFormat>();
function df(key: string, opts: Intl.DateTimeFormatOptions) {
  let f = dtf.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', ...opts });
    dtf.set(key, f);
  }
  return f;
}
const toDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};

/** « 09/12/2026 » */
export const fmtDate = (iso: string) => df('court', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(toDate(iso));
/** « mer. 9 déc. » */
export const fmtDateJour = (iso: string) => df('jour', { weekday: 'short', day: 'numeric', month: 'short' }).format(toDate(iso));
/** « mercredi 9 décembre 2026 » */
export const fmtDateLongue = (iso: string) => df('long', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(toDate(iso));
/** « décembre 2026 » */
export const fmtMois = (iso: string) => df('mois', { month: 'long', year: 'numeric' }).format(toDate(iso));
/** « 9 déc. » */
export const fmtDateAxe = (iso: string) => df('axe', { day: 'numeric', month: 'short' }).format(toDate(iso));

export function signClass(x: number | null | undefined): string {
  if (x == null || x === 0) return 'text-texte';
  return x > 0 ? 'text-pos' : 'text-neg';
}

export const MOODS = ['Très mauvaise', 'Mauvaise', 'Neutre', 'Bonne', 'Excellente'];
export const MOOD_EMOJI = ['😣', '😕', '😐', '🙂', '😄'];
export const ACCOUNT_TYPES: Record<string, string> = { reel: 'Réel', demo: 'Démo', prop: 'Prop firm' };

export function fmtBytes(b: number): string {
  if (b < 1024) return `${b} o`;
  if (b < 1024 * 1024) return `${fmtNum(b / 1024, 1)} Ko`;
  return `${fmtNum(b / 1024 / 1024, 1)} Mo`;
}
