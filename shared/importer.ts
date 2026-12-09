// Import CSV : définition des colonnes, détection automatique, conversion et doublons.
import { parseFlexibleDate } from './dates';
import { parseDecimal, parseMoneyToCents } from './money';
import type { DayImport, MovementImport, TradeImport } from './schemas';
import type { DayRecord, Movement, Trade } from './types';

export type ImportKind = 'journees' | 'trades' | 'mouvements';

export interface FieldDef {
  key: string;
  label: string;
  required: boolean;
  aliases: string[];
}

export const IMPORT_FIELDS: Record<ImportKind, FieldDef[]> = {
  journees: [
    { key: 'date', label: 'Date', required: true, aliases: ['date', 'jour', 'day'] },
    { key: 'net', label: 'Résultat net', required: true, aliases: ['resultat net', 'resultat', 'net', 'pnl', 'p&l', 'profit', 'gain'] },
    { key: 'fees', label: 'Frais', required: false, aliases: ['frais', 'fees', 'commission', 'commissions'] },
    { key: 'count', label: 'Nombre de trades', required: false, aliases: ['nombre de trades', 'nb trades', 'trades', 'nb'] },
    { key: 'note', label: 'Note', required: false, aliases: ['note', 'notes', 'commentaire', 'comment'] },
    { key: 'mood', label: 'Humeur (1-5)', required: false, aliases: ['humeur', 'mood'] },
    { key: 'discipline', label: 'Discipline (1-5)', required: false, aliases: ['discipline'] },
    { key: 'plan', label: 'Plan respecté', required: false, aliases: ['plan respecte', 'plan', 'respect du plan'] },
  ],
  trades: [
    { key: 'date', label: 'Date', required: true, aliases: ['date', 'jour', 'open date', 'date entree'] },
    { key: 'asset', label: 'Actif', required: true, aliases: ['actif', 'symbole', 'symbol', 'instrument', 'ticker', 'marche'] },
    { key: 'side', label: 'Sens (long/short)', required: true, aliases: ['sens', 'side', 'direction', 'type', 'position'] },
    { key: 'gross', label: 'Résultat brut', required: true, aliases: ['resultat brut', 'brut', 'resultat', 'pnl', 'p&l', 'profit', 'gross'] },
    { key: 'fees', label: 'Frais', required: false, aliases: ['frais', 'fees', 'commission', 'commissions'] },
    { key: 'entryTime', label: "Heure d'entrée", required: false, aliases: ['heure entree', 'heure', 'entry time', 'open time'] },
    { key: 'exitTime', label: 'Heure de sortie', required: false, aliases: ['heure sortie', 'exit time', 'close time'] },
    { key: 'entry', label: "Prix d'entrée", required: false, aliases: ['entree', 'prix entree', 'entry', 'entry price', 'open price'] },
    { key: 'exit', label: 'Prix de sortie', required: false, aliases: ['sortie', 'prix sortie', 'exit', 'exit price', 'close price'] },
    { key: 'size', label: 'Taille', required: false, aliases: ['taille', 'quantite', 'size', 'qty', 'volume', 'lots', 'contrats'] },
    { key: 'stop', label: 'Stop', required: false, aliases: ['stop', 'stop loss', 'sl'] },
    { key: 'target', label: 'Objectif', required: false, aliases: ['objectif', 'target', 'take profit', 'tp'] },
    { key: 'r', label: 'R multiple', required: false, aliases: ['r', 'r multiple', 'rr'] },
    { key: 'strategy', label: 'Stratégie', required: false, aliases: ['strategie', 'strategy', 'setup'] },
    { key: 'tags', label: 'Tags', required: false, aliases: ['tags', 'tag', 'etiquettes'] },
    { key: 'errors', label: 'Erreurs', required: false, aliases: ['erreurs', 'erreur', 'errors', 'mistakes'] },
    { key: 'comment', label: 'Commentaire', required: false, aliases: ['commentaire', 'comment', 'note', 'notes'] },
  ],
  mouvements: [
    { key: 'date', label: 'Date', required: true, aliases: ['date', 'jour'] },
    { key: 'amount', label: 'Montant', required: true, aliases: ['montant', 'amount', 'somme'] },
    { key: 'kind', label: 'Type (dépôt/retrait)', required: false, aliases: ['type', 'sens', 'mouvement', 'kind'] },
    { key: 'comment', label: 'Commentaire', required: false, aliases: ['commentaire', 'comment', 'note', 'libelle'] },
  ],
};

export function normalizeHeader(h: string): string {
  return h
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[_\-.()']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Associe chaque champ à l'index de colonne le plus probable (ou null). */
export function guessMapping(headers: string[], kind: ImportKind): Record<string, number | null> {
  const norm = headers.map(normalizeHeader);
  const used = new Set<number>();
  const out: Record<string, number | null> = {};
  // d'abord les correspondances exactes, puis les correspondances partielles
  for (const pass of ['exact', 'partiel'] as const) {
    for (const f of IMPORT_FIELDS[kind]) {
      if (out[f.key] != null) continue;
      let found: number | null = null;
      for (const alias of f.aliases) {
        const idx = norm.findIndex((h, i) => !used.has(i) && (pass === 'exact' ? h === alias : h.includes(alias)));
        if (idx >= 0) {
          found = idx;
          break;
        }
      }
      if (found != null) used.add(found);
      out[f.key] = found;
    }
  }
  return out;
}

export function parseBool(raw: string): boolean | null | 'invalide' {
  const s = normalizeHeader(raw);
  if (!s) return null;
  if (['oui', 'o', 'yes', 'y', 'true', 'vrai', '1', 'x'].includes(s)) return true;
  if (['non', 'n', 'no', 'false', 'faux', '0'].includes(s)) return false;
  return 'invalide';
}

export function parseSide(raw: string): 'long' | 'short' | null {
  const s = normalizeHeader(raw);
  if (['long', 'achat', 'buy', 'l', 'b', 'acheteur'].includes(s)) return 'long';
  if (['short', 'vente', 'sell', 's', 'vendeur'].includes(s)) return 'short';
  return null;
}

export function parseTime(raw: string): string | null | 'invalide' {
  const s = raw.trim();
  if (!s) return null;
  const m = /(\d{1,2})[:hH](\d{2})/.exec(s);
  if (!m) return 'invalide';
  const h = +m[1];
  const mi = +m[2];
  if (h > 23 || mi > 59) return 'invalide';
  return `${String(h).padStart(2, '0')}:${m[2]}`;
}

export interface ConvertedRow<T> {
  line: number; // numéro de ligne dans le fichier (1 = en-tête)
  value: T | null;
  errors: string[];
  duplicate: boolean;
}

type Mapping = Record<string, number | null>;

const cell = (row: string[], mapping: Mapping, key: string) => {
  const idx = mapping[key];
  return idx == null ? '' : (row[idx] ?? '').trim();
};

function score(raw: string, label: string, errors: string[]): number | null {
  if (!raw) return null;
  const n = Number(raw.replace(',', '.'));
  if (!Number.isInteger(n) || n < 1 || n > 5) {
    errors.push(`${label} doit être un entier de 1 à 5.`);
    return null;
  }
  return n;
}

function money(raw: string, label: string, errors: string[], required: boolean): number | null {
  if (!raw) {
    if (required) errors.push(`${label} manquant.`);
    return null;
  }
  const c = parseMoneyToCents(raw);
  if (c == null) errors.push(`${label} invalide : « ${raw} ».`);
  return c;
}

function dec(raw: string, label: string, errors: string[]): number | null {
  if (!raw) return null;
  const n = parseDecimal(raw);
  if (n == null) errors.push(`${label} invalide : « ${raw} ».`);
  return n;
}

const splitList = (raw: string) =>
  raw
    .split(/[|,;]/)
    .map((s) => s.trim())
    .filter(Boolean);

export function tradeDupKey(t: { date: string; asset: string; side: string; entryTime: string | null; grossCents: number; feesCents: number }) {
  return [t.date, t.asset.trim().toUpperCase(), t.side, t.entryTime ?? '', t.grossCents, t.feesCents].join('|');
}
export function movementDupKey(m: { date: string; kind: string; amountCents: number }) {
  return [m.date, m.kind, m.amountCents].join('|');
}

export interface ExistingData {
  days: DayRecord[];
  trades: Trade[];
  movements: Movement[];
}

export function convertRows(
  kind: ImportKind,
  rows: string[][], // sans la ligne d'en-tête
  mapping: Mapping,
  accountId: number,
  existing: ExistingData,
): ConvertedRow<DayImport | TradeImport | MovementImport>[] {
  const seen = new Set<string>();
  const existingKeys = new Set<string>();
  if (kind === 'journees') existing.days.filter((d) => d.accountId === accountId).forEach((d) => existingKeys.add(d.date));
  if (kind === 'trades') existing.trades.filter((t) => t.accountId === accountId).forEach((t) => existingKeys.add(tradeDupKey(t)));
  if (kind === 'mouvements') existing.movements.filter((m) => m.accountId === accountId).forEach((m) => existingKeys.add(movementDupKey(m)));

  return rows.map((row, i) => {
    const errors: string[] = [];
    const get = (k: string) => cell(row, mapping, k);
    const dateRaw = get('date');
    const date = parseFlexibleDate(dateRaw);
    if (!dateRaw) errors.push('Date manquante.');
    else if (!date) errors.push(`Date invalide : « ${dateRaw} ».`);
    let value: DayImport | TradeImport | MovementImport | null = null;
    let key = '';

    if (kind === 'journees') {
      const net = money(get('net'), 'Résultat net', errors, true);
      const fees = money(get('fees'), 'Frais', errors, false);
      if (fees != null && fees < 0) errors.push('Les frais ne peuvent pas être négatifs.');
      const countRaw = get('count');
      const count = countRaw ? Number(countRaw) : null;
      if (count != null && (!Number.isInteger(count) || count < 0)) errors.push(`Nombre de trades invalide : « ${countRaw} ».`);
      const plan = parseBool(get('plan'));
      if (plan === 'invalide') errors.push('Plan respecté : utilisez oui ou non.');
      const v: DayImport = {
        date: date ?? '',
        netCents: net ?? 0,
        feesCents: fees != null ? Math.abs(fees) : null,
        tradeCount: count != null && Number.isInteger(count) ? count : null,
        note: get('note').slice(0, 5000),
        mood: score(get('mood'), 'Humeur', errors),
        discipline: score(get('discipline'), 'Discipline', errors),
        planRespected: plan === 'invalide' ? null : plan,
      };
      value = v;
      key = v.date;
    } else if (kind === 'trades') {
      const asset = get('asset');
      if (!asset) errors.push('Actif manquant.');
      const sideRaw = get('side');
      const side = parseSide(sideRaw);
      if (!side) errors.push(sideRaw ? `Sens invalide : « ${sideRaw} » (long/short, achat/vente).` : 'Sens manquant.');
      const gross = money(get('gross'), 'Résultat brut', errors, true);
      const fees = money(get('fees'), 'Frais', errors, false);
      const et = parseTime(get('entryTime'));
      const xt = parseTime(get('exitTime'));
      if (et === 'invalide') errors.push("Heure d'entrée invalide.");
      if (xt === 'invalide') errors.push('Heure de sortie invalide.');
      const size = dec(get('size'), 'Taille', errors);
      const strategy = get('strategy');
      const v: TradeImport = {
        date: date ?? '',
        entryTime: et === 'invalide' ? null : et,
        exitTime: xt === 'invalide' ? null : xt,
        asset: asset.slice(0, 40),
        side: side ?? 'long',
        entryPrice: dec(get('entry'), "Prix d'entrée", errors),
        exitPrice: dec(get('exit'), 'Prix de sortie', errors),
        size: size != null ? Math.abs(size) || null : null,
        stopPrice: dec(get('stop'), 'Stop', errors),
        targetPrice: dec(get('target'), 'Objectif', errors),
        grossCents: gross ?? 0,
        feesCents: fees != null ? Math.abs(fees) : 0,
        manualR: dec(get('r'), 'R multiple', errors),
        strategyName: strategy ? strategy.slice(0, 60) : null,
        tagNames: splitList(get('tags')).map((s) => s.slice(0, 60)),
        errorNames: splitList(get('errors')).map((s) => s.slice(0, 60)),
        comment: get('comment').slice(0, 5000),
      };
      value = v;
      key = tradeDupKey(v);
    } else {
      const amount = money(get('amount'), 'Montant', errors, true);
      const kindRaw = normalizeHeader(get('kind'));
      let mk: 'depot' | 'retrait' | null = null;
      if (kindRaw) {
        if (/^(depot|versement|deposit|credit|apport)/.test(kindRaw)) mk = 'depot';
        else if (/^(retrait|withdraw|debit|sortie)/.test(kindRaw)) mk = 'retrait';
        else errors.push(`Type invalide : « ${get('kind')} » (dépôt ou retrait).`);
      } else if (amount != null) mk = amount < 0 ? 'retrait' : 'depot';
      if (amount === 0) errors.push('Le montant doit être différent de zéro.');
      const v: MovementImport = {
        date: date ?? '',
        kind: mk ?? 'depot',
        amountCents: Math.abs(amount ?? 0),
        comment: get('comment').slice(0, 500),
      };
      value = v;
      key = movementDupKey(v);
    }

    const duplicate = errors.length === 0 && (existingKeys.has(key) || seen.has(key));
    if (errors.length === 0) seen.add(key);
    return { line: i + 2, value: errors.length ? null : value, errors, duplicate };
  });
}
