// Lecture et écriture des données métier.
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import type {
  Account, AppData, Attachment, DayRecord, FxRate, Goal, ListItem, Movement, Review, Trade,
} from '../shared/types';
import type {
  AccountInput, DayInput, GoalInput, ImportPayload, ListItemInput, MovementInput, ReviewInput, TradeInput,
} from '../shared/schemas';
import { tx } from './db';

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

type Row = Record<string, unknown>;
const b = (v: boolean | null | undefined) => (v == null ? null : v ? 1 : 0);
const nb = (v: unknown) => (v == null ? null : Boolean(v));
const n = (v: unknown) => (v == null ? null : Number(v));

const all = (db: DatabaseSync, sql: string, ...p: SQLInputValue[]) => db.prepare(sql).all(...p) as Row[];
const get = (db: DatabaseSync, sql: string, ...p: SQLInputValue[]) => db.prepare(sql).get(...p) as Row | undefined;
const run = (db: DatabaseSync, sql: string, ...p: SQLInputValue[]) => db.prepare(sql).run(...p);

// --- mapping ----------------------------------------------------------------

const toAccount = (r: Row): Account => ({
  id: Number(r.id), name: String(r.name), broker: String(r.broker), type: r.type as Account['type'],
  currency: String(r.currency), initialCapitalCents: Number(r.initial_capital_cents), archived: Boolean(r.archived),
});
const toDay = (r: Row): DayRecord => ({
  id: Number(r.id), accountId: Number(r.account_id), date: String(r.date),
  manualNetCents: n(r.manual_net_cents), manualFeesCents: n(r.manual_fees_cents), manualTradeCount: n(r.manual_trade_count),
  note: String(r.note), mood: n(r.mood), discipline: n(r.discipline), planRespected: nb(r.plan_respected),
});
const toMovement = (r: Row): Movement => ({
  id: Number(r.id), accountId: Number(r.account_id), date: String(r.date), kind: r.kind as Movement['kind'],
  amountCents: Number(r.amount_cents), comment: String(r.comment),
});
const toList = (r: Row): ListItem => ({ id: Number(r.id), name: String(r.name), color: String(r.color), archived: Boolean(r.archived) });

export function loadAll(db: DatabaseSync): AppData {
  const tagMap = new Map<number, number[]>();
  for (const r of all(db, 'SELECT trade_id, tag_id FROM trade_tags')) {
    const k = Number(r.trade_id);
    tagMap.set(k, [...(tagMap.get(k) ?? []), Number(r.tag_id)]);
  }
  const errMap = new Map<number, number[]>();
  for (const r of all(db, 'SELECT trade_id, error_id FROM trade_errors')) {
    const k = Number(r.trade_id);
    errMap.set(k, [...(errMap.get(k) ?? []), Number(r.error_id)]);
  }
  const attMap = new Map<number, Attachment[]>();
  for (const r of all(db, 'SELECT * FROM attachments ORDER BY id')) {
    const k = Number(r.trade_id);
    attMap.set(k, [...(attMap.get(k) ?? []), { id: Number(r.id), tradeId: k, fileName: String(r.file_name), originalName: String(r.original_name) }]);
  }
  const trades: Trade[] = all(db, 'SELECT * FROM trades ORDER BY date, entry_time, id').map((r) => ({
    id: Number(r.id), accountId: Number(r.account_id), date: String(r.date),
    entryTime: (r.entry_time as string) ?? null, exitTime: (r.exit_time as string) ?? null,
    asset: String(r.asset), side: r.side as Trade['side'],
    entryPrice: n(r.entry_price), exitPrice: n(r.exit_price), size: n(r.size), stopPrice: n(r.stop_price), targetPrice: n(r.target_price),
    grossCents: Number(r.gross_cents), feesCents: Number(r.fees_cents), manualR: n(r.manual_r),
    strategyId: n(r.strategy_id), tagIds: tagMap.get(Number(r.id)) ?? [], errorIds: errMap.get(Number(r.id)) ?? [],
    comment: String(r.comment), attachments: attMap.get(Number(r.id)) ?? [],
  }));
  const ref = get(db, "SELECT value FROM settings WHERE key = 'ref_currency'");
  return {
    accounts: all(db, 'SELECT * FROM accounts ORDER BY archived, id').map(toAccount),
    days: all(db, 'SELECT * FROM days ORDER BY date, id').map(toDay),
    movements: all(db, 'SELECT * FROM movements ORDER BY date, id').map(toMovement),
    trades,
    strategies: all(db, 'SELECT * FROM strategies ORDER BY name').map(toList),
    tags: all(db, 'SELECT * FROM tags ORDER BY name').map(toList),
    errorTypes: all(db, 'SELECT * FROM error_types ORDER BY name').map(toList),
    goals: all(db, 'SELECT * FROM goals').map(
      (r): Goal => ({
        accountId: Number(r.account_id), monthlyTargetCents: n(r.monthly_target_cents),
        dailyMaxLossCents: n(r.daily_max_loss_cents), totalMaxLossCents: n(r.total_max_loss_cents),
      }),
    ),
    reviews: all(db, 'SELECT * FROM reviews ORDER BY period_start DESC').map(
      (r): Review => ({
        id: Number(r.id), scope: String(r.scope), periodType: r.period_type as Review['periodType'], periodStart: String(r.period_start),
        worked: String(r.worked), notWorked: String(r.not_worked), nextGoal: String(r.next_goal),
      }),
    ),
    fxRates: all(db, 'SELECT * FROM fx_rates ORDER BY currency').map((r): FxRate => ({ currency: String(r.currency), rate: Number(r.rate) })),
    refCurrency: ref ? String(ref.value) : 'EUR',
  };
}

// --- vérifications ------------------------------------------------------------

function ensureAccount(db: DatabaseSync, id: number) {
  if (!get(db, 'SELECT id FROM accounts WHERE id = ?', id)) throw new HttpError(400, "Ce compte n'existe pas.");
}
function ensureExists(db: DatabaseSync, table: string, id: number, label: string) {
  if (!get(db, `SELECT id FROM ${table} WHERE id = ?`, id)) throw new HttpError(404, `${label} introuvable.`);
}

// --- comptes -----------------------------------------------------------------

export function createAccount(db: DatabaseSync, a: AccountInput): number {
  const r = run(db, 'INSERT INTO accounts (name, broker, type, currency, initial_capital_cents, archived) VALUES (?,?,?,?,?,?)',
    a.name, a.broker, a.type, a.currency, a.initialCapitalCents, b(a.archived));
  return Number(r.lastInsertRowid);
}
export function updateAccount(db: DatabaseSync, id: number, a: AccountInput) {
  ensureExists(db, 'accounts', id, 'Compte');
  run(db, 'UPDATE accounts SET name=?, broker=?, type=?, currency=?, initial_capital_cents=?, archived=? WHERE id=?',
    a.name, a.broker, a.type, a.currency, a.initialCapitalCents, b(a.archived), id);
}
/** Supprime un compte et tout ce qui lui est rattaché ; renvoie les fichiers de captures à effacer. */
export function deleteAccount(db: DatabaseSync, id: number): string[] {
  ensureExists(db, 'accounts', id, 'Compte');
  const files = all(db, 'SELECT a.file_name FROM attachments a JOIN trades t ON t.id = a.trade_id WHERE t.account_id = ?', id).map((r) => String(r.file_name));
  tx(db, () => {
    run(db, "DELETE FROM reviews WHERE scope = ?", String(id));
    run(db, 'DELETE FROM accounts WHERE id = ?', id);
  });
  return files;
}

// --- journées ------------------------------------------------------------------

export function upsertDay(db: DatabaseSync, d: DayInput): number {
  ensureAccount(db, d.accountId);
  run(db,
    `INSERT INTO days (account_id, date, manual_net_cents, manual_fees_cents, manual_trade_count, note, mood, discipline, plan_respected)
     VALUES (?,?,?,?,?,?,?,?,?)
     ON CONFLICT(account_id, date) DO UPDATE SET manual_net_cents=excluded.manual_net_cents, manual_fees_cents=excluded.manual_fees_cents,
       manual_trade_count=excluded.manual_trade_count, note=excluded.note, mood=excluded.mood, discipline=excluded.discipline,
       plan_respected=excluded.plan_respected`,
    d.accountId, d.date, d.manualNetCents, d.manualFeesCents, d.manualTradeCount, d.note, d.mood, d.discipline, b(d.planRespected));
  return Number(get(db, 'SELECT id FROM days WHERE account_id = ? AND date = ?', d.accountId, d.date)!.id);
}
export function updateDay(db: DatabaseSync, id: number, d: DayInput) {
  ensureExists(db, 'days', id, 'Journée');
  ensureAccount(db, d.accountId);
  const clash = get(db, 'SELECT id FROM days WHERE account_id = ? AND date = ? AND id <> ?', d.accountId, d.date, id);
  if (clash) throw new HttpError(409, 'Une journée existe déjà à cette date pour ce compte.');
  run(db,
    'UPDATE days SET account_id=?, date=?, manual_net_cents=?, manual_fees_cents=?, manual_trade_count=?, note=?, mood=?, discipline=?, plan_respected=? WHERE id=?',
    d.accountId, d.date, d.manualNetCents, d.manualFeesCents, d.manualTradeCount, d.note, d.mood, d.discipline, b(d.planRespected), id);
}
/** Supprime la fiche d'une journée et, si demandé, les trades de ce compte à cette date. */
export function deleteDay(db: DatabaseSync, accountId: number, date: string, withTrades: boolean): string[] {
  const files = withTrades
    ? all(db, 'SELECT a.file_name FROM attachments a JOIN trades t ON t.id = a.trade_id WHERE t.account_id = ? AND t.date = ?', accountId, date).map((r) => String(r.file_name))
    : [];
  tx(db, () => {
    run(db, 'DELETE FROM days WHERE account_id = ? AND date = ?', accountId, date);
    if (withTrades) run(db, 'DELETE FROM trades WHERE account_id = ? AND date = ?', accountId, date);
  });
  return files;
}

// --- mouvements --------------------------------------------------------------------

export function createMovement(db: DatabaseSync, m: MovementInput): number {
  ensureAccount(db, m.accountId);
  return Number(run(db, 'INSERT INTO movements (account_id, date, kind, amount_cents, comment) VALUES (?,?,?,?,?)', m.accountId, m.date, m.kind, m.amountCents, m.comment).lastInsertRowid);
}
export function updateMovement(db: DatabaseSync, id: number, m: MovementInput) {
  ensureExists(db, 'movements', id, 'Mouvement');
  ensureAccount(db, m.accountId);
  run(db, 'UPDATE movements SET account_id=?, date=?, kind=?, amount_cents=?, comment=? WHERE id=?', m.accountId, m.date, m.kind, m.amountCents, m.comment, id);
}
export function deleteMovement(db: DatabaseSync, id: number) {
  ensureExists(db, 'movements', id, 'Mouvement');
  run(db, 'DELETE FROM movements WHERE id = ?', id);
}

// --- trades -------------------------------------------------------------------------

function writeTradeLinks(db: DatabaseSync, tradeId: number, t: Pick<TradeInput, 'tagIds' | 'errorIds'>) {
  run(db, 'DELETE FROM trade_tags WHERE trade_id = ?', tradeId);
  run(db, 'DELETE FROM trade_errors WHERE trade_id = ?', tradeId);
  for (const id of new Set(t.tagIds)) {
    ensureExists(db, 'tags', id, 'Tag');
    run(db, 'INSERT INTO trade_tags (trade_id, tag_id) VALUES (?,?)', tradeId, id);
  }
  for (const id of new Set(t.errorIds)) {
    ensureExists(db, 'error_types', id, "Type d'erreur");
    run(db, 'INSERT INTO trade_errors (trade_id, error_id) VALUES (?,?)', tradeId, id);
  }
}
const tradeValues = (t: TradeInput): SQLInputValue[] => [
  t.accountId, t.date, t.entryTime, t.exitTime, t.asset, t.side, t.entryPrice, t.exitPrice, t.size, t.stopPrice, t.targetPrice,
  t.grossCents, t.feesCents, t.manualR, t.strategyId, t.comment,
];

export function createTrade(db: DatabaseSync, t: TradeInput): number {
  ensureAccount(db, t.accountId);
  if (t.strategyId != null) ensureExists(db, 'strategies', t.strategyId, 'Stratégie');
  return tx(db, () => {
    const id = Number(
      run(db,
        `INSERT INTO trades (account_id, date, entry_time, exit_time, asset, side, entry_price, exit_price, size, stop_price, target_price,
          gross_cents, fees_cents, manual_r, strategy_id, comment) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        ...tradeValues(t)).lastInsertRowid,
    );
    writeTradeLinks(db, id, t);
    return id;
  });
}
export function updateTrade(db: DatabaseSync, id: number, t: TradeInput) {
  ensureExists(db, 'trades', id, 'Trade');
  ensureAccount(db, t.accountId);
  if (t.strategyId != null) ensureExists(db, 'strategies', t.strategyId, 'Stratégie');
  tx(db, () => {
    run(db,
      `UPDATE trades SET account_id=?, date=?, entry_time=?, exit_time=?, asset=?, side=?, entry_price=?, exit_price=?, size=?, stop_price=?,
        target_price=?, gross_cents=?, fees_cents=?, manual_r=?, strategy_id=?, comment=? WHERE id=?`,
      ...tradeValues(t), id);
    writeTradeLinks(db, id, t);
  });
}
export function deleteTrade(db: DatabaseSync, id: number): string[] {
  ensureExists(db, 'trades', id, 'Trade');
  const files = all(db, 'SELECT file_name FROM attachments WHERE trade_id = ?', id).map((r) => String(r.file_name));
  run(db, 'DELETE FROM trades WHERE id = ?', id);
  return files;
}

// --- captures -----------------------------------------------------------------------

const MIME_EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };
export const MAX_IMAGE_BYTES = 15 * 1024 * 1024;

export function addAttachment(db: DatabaseSync, dir: string, tradeId: number, originalName: string, dataUrl: string): number {
  ensureExists(db, 'trades', tradeId, 'Trade');
  const m = /^data:(image\/[a-z]+);base64,(.+)$/s.exec(dataUrl);
  if (!m || !MIME_EXT[m[1]]) throw new HttpError(400, 'Format d’image non pris en charge (PNG, JPEG, WebP ou GIF).');
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > MAX_IMAGE_BYTES) throw new HttpError(400, 'Image trop lourde (15 Mo maximum).');
  const fileName = `${tradeId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${MIME_EXT[m[1]]}`;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, fileName), buf);
  return Number(run(db, 'INSERT INTO attachments (trade_id, file_name, original_name) VALUES (?,?,?)', tradeId, fileName, originalName.slice(0, 200)).lastInsertRowid);
}
export function deleteAttachment(db: DatabaseSync, id: number): string {
  const r = get(db, 'SELECT file_name FROM attachments WHERE id = ?', id);
  if (!r) throw new HttpError(404, 'Capture introuvable.');
  run(db, 'DELETE FROM attachments WHERE id = ?', id);
  return String(r.file_name);
}
export function removeFiles(dir: string, files: string[]) {
  for (const f of files) {
    const p = path.join(dir, path.basename(f));
    try {
      fs.unlinkSync(p);
    } catch {
      /* fichier déjà absent */
    }
  }
}

// --- listes personnalisées ----------------------------------------------------------

export const LIST_TABLES = { strategies: 'strategies', tags: 'tags', erreurs: 'error_types' } as const;
export type ListKind = keyof typeof LIST_TABLES;

export function createListItem(db: DatabaseSync, kind: ListKind, it: ListItemInput): number {
  const t = LIST_TABLES[kind];
  if (get(db, `SELECT id FROM ${t} WHERE name = ? COLLATE NOCASE`, it.name)) throw new HttpError(409, `« ${it.name} » existe déjà.`);
  return Number(run(db, `INSERT INTO ${t} (name, color, archived) VALUES (?,?,?)`, it.name, it.color, b(it.archived)).lastInsertRowid);
}
export function updateListItem(db: DatabaseSync, kind: ListKind, id: number, it: ListItemInput) {
  const t = LIST_TABLES[kind];
  ensureExists(db, t, id, 'Élément');
  if (get(db, `SELECT id FROM ${t} WHERE name = ? COLLATE NOCASE AND id <> ?`, it.name, id)) throw new HttpError(409, `« ${it.name} » existe déjà.`);
  run(db, `UPDATE ${t} SET name=?, color=?, archived=? WHERE id=?`, it.name, it.color, b(it.archived), id);
}
export function deleteListItem(db: DatabaseSync, kind: ListKind, id: number) {
  const t = LIST_TABLES[kind];
  ensureExists(db, t, id, 'Élément');
  run(db, `DELETE FROM ${t} WHERE id = ?`, id);
}
function findOrCreate(db: DatabaseSync, table: string, name: string, color: string): number {
  const r = get(db, `SELECT id FROM ${table} WHERE name = ? COLLATE NOCASE`, name);
  if (r) return Number(r.id);
  return Number(run(db, `INSERT INTO ${table} (name, color) VALUES (?,?)`, name, color).lastInsertRowid);
}

// --- objectifs, bilans, devises ----------------------------------------------------

export function setGoal(db: DatabaseSync, accountId: number, g: GoalInput) {
  ensureAccount(db, accountId);
  run(db,
    `INSERT INTO goals (account_id, monthly_target_cents, daily_max_loss_cents, total_max_loss_cents) VALUES (?,?,?,?)
     ON CONFLICT(account_id) DO UPDATE SET monthly_target_cents=excluded.monthly_target_cents,
       daily_max_loss_cents=excluded.daily_max_loss_cents, total_max_loss_cents=excluded.total_max_loss_cents`,
    accountId, g.monthlyTargetCents, g.dailyMaxLossCents, g.totalMaxLossCents);
}

export function upsertReview(db: DatabaseSync, r: ReviewInput): number {
  if (r.scope !== 'tous') ensureAccount(db, Number(r.scope));
  run(db,
    `INSERT INTO reviews (scope, period_type, period_start, worked, not_worked, next_goal) VALUES (?,?,?,?,?,?)
     ON CONFLICT(scope, period_type, period_start) DO UPDATE SET worked=excluded.worked, not_worked=excluded.not_worked,
       next_goal=excluded.next_goal, updated_at=datetime('now')`,
    r.scope, r.periodType, r.periodStart, r.worked, r.notWorked, r.nextGoal);
  return Number(get(db, 'SELECT id FROM reviews WHERE scope=? AND period_type=? AND period_start=?', r.scope, r.periodType, r.periodStart)!.id);
}
export function deleteReview(db: DatabaseSync, id: number) {
  ensureExists(db, 'reviews', id, 'Bilan');
  run(db, 'DELETE FROM reviews WHERE id = ?', id);
}

export function setFx(db: DatabaseSync, refCurrency: string, rates: FxRate[]) {
  tx(db, () => {
    run(db, "INSERT INTO settings (key, value) VALUES ('ref_currency', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", refCurrency);
    run(db, 'DELETE FROM fx_rates');
    for (const r of rates) if (r.currency !== refCurrency) run(db, 'INSERT OR REPLACE INTO fx_rates (currency, rate) VALUES (?,?)', r.currency, r.rate);
  });
}

// --- import ---------------------------------------------------------------------------

export function importRows(db: DatabaseSync, p: ImportPayload): number {
  ensureAccount(db, p.accountId);
  return tx(db, () => {
    let count = 0;
    if (p.kind === 'journees') {
      for (const r of p.rows) {
        upsertDay(db, {
          accountId: p.accountId, date: r.date, manualNetCents: r.netCents, manualFeesCents: r.feesCents, manualTradeCount: r.tradeCount,
          note: r.note, mood: r.mood, discipline: r.discipline, planRespected: r.planRespected,
        });
        count++;
      }
    } else if (p.kind === 'mouvements') {
      for (const r of p.rows) {
        createMovement(db, { ...r, accountId: p.accountId });
        count++;
      }
    } else {
      const palette = ['#7c5cff', '#2dd4bf', '#38bdf8', '#f59e0b', '#f472b6', '#a3e635'];
      const color = () => palette[Math.floor(Math.random() * palette.length)];
      for (const r of p.rows) {
        const { strategyName, tagNames, errorNames, ...rest } = r;
        const strategyId = strategyName ? findOrCreate(db, 'strategies', strategyName, color()) : null;
        const tagIds = tagNames.map((nm) => findOrCreate(db, 'tags', nm, color()));
        const errorIds = errorNames.map((nm) => findOrCreate(db, 'error_types', nm, '#f97316'));
        const id = Number(
          run(db,
            `INSERT INTO trades (account_id, date, entry_time, exit_time, asset, side, entry_price, exit_price, size, stop_price, target_price,
              gross_cents, fees_cents, manual_r, strategy_id, comment) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
            ...tradeValues({ ...rest, accountId: p.accountId, strategyId, tagIds, errorIds })).lastInsertRowid,
        );
        writeTradeLinks(db, id, { tagIds, errorIds });
        count++;
      }
    }
    return count;
  });
}
