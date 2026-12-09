// Conversion texte <-> centimes, sans passer par des nombres flottants.

/**
 * Lit un montant écrit à la française ou à l'anglaise et renvoie des centimes.
 * Exemples acceptés : « 1 234,56 », « -1234.5 », « +12 € », « (45,00) », « 1.234,56 », « 1,234.56 ».
 * Renvoie null si le texte n'est pas un montant valide ou a plus de 2 décimales.
 */
export function parseMoneyToCents(raw: string): number | null {
  if (raw == null) return null;
  let s = String(raw).trim();
  if (!s) return null;
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  s = s.replace(/[€$£¥\s  ]|EUR|USD|GBP|CHF/gi, '');
  s = s.replace(/[−–]/g, '-');
  if (s.startsWith('-')) {
    negative = !negative;
    s = s.slice(1);
  } else if (s.startsWith('+')) {
    s = s.slice(1);
  }
  if (s.endsWith('-')) {
    negative = !negative;
    s = s.slice(0, -1);
  }
  if (!s) return null;
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  let intPart: string;
  let decPart = '';
  if (lastComma >= 0 && lastDot >= 0) {
    const decSep = lastComma > lastDot ? ',' : '.';
    const thouSep = decSep === ',' ? '.' : ',';
    const idx = s.lastIndexOf(decSep);
    intPart = s.slice(0, idx).split(thouSep).join('');
    decPart = s.slice(idx + 1);
  } else if (lastComma >= 0 || lastDot >= 0) {
    const sep = lastComma >= 0 ? ',' : '.';
    const parts = s.split(sep);
    if (parts.length > 2) {
      // séparateur de milliers répété : 1.234.567
      if (!parts.slice(1).every((p) => p.length === 3)) return null;
      intPart = parts.join('');
    } else {
      intPart = parts[0];
      decPart = parts[1];
    }
  } else {
    intPart = s;
  }
  if (intPart === '') intPart = '0';
  if (!/^\d+$/.test(intPart) || !/^\d*$/.test(decPart) || decPart.length > 2) return null;
  const cents = Number(intPart) * 100 + Number((decPart + '00').slice(0, 2));
  if (!Number.isSafeInteger(cents)) return null;
  return negative && cents !== 0 ? -cents : cents;
}

/** Centimes -> texte simple pour un champ de saisie (« -1234,50 »). */
export function centsToInput(cents: number | null | undefined): string {
  if (cents == null) return '';
  const neg = cents < 0;
  const abs = Math.abs(cents);
  const s = `${Math.floor(abs / 100)},${String(abs % 100).padStart(2, '0')}`;
  return (neg ? '-' : '') + s.replace(/,00$/, '');
}

/** Lit un nombre décimal (prix, taille) : « 1,2345 » ou « 1.2345 ». */
export function parseDecimal(raw: string): number | null {
  if (raw == null) return null;
  const s = String(raw).trim().replace(/[\s  ]/g, '').replace(',', '.');
  if (!s) return null;
  if (!/^[-+]?\d*\.?\d+$/.test(s) && !/^[-+]?\d+\.$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Conversion d'un montant vers une autre devise, arrondie au centime. */
export function convertCents(cents: number, rate: number): number {
  return Math.round(cents * rate);
}
