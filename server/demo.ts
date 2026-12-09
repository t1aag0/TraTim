// Jeu de données de démonstration : base séparée (data/demo), jamais mélangée aux vraies données.
import fs from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';
import { addDays, startOfWeek, todayLocal, weekdayIndex } from '../shared/dates';
import { DEMO_DIR, openDatabase, DEMO_DB, tx } from './db';

function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ASSETS = [
  { name: 'DAX', price: 18500, tick: 0.5, decimals: 1, riskPts: 20, euroPerPt: 5 },
  { name: 'NASDAQ', price: 19800, tick: 0.25, decimals: 2, riskPts: 25, euroPerPt: 4 },
  { name: 'EUR/USD', price: 1.085, tick: 0.00001, decimals: 5, riskPts: 0.0012, euroPerPt: 83000 },
  { name: 'OR', price: 2350, tick: 0.1, decimals: 1, riskPts: 6, euroPerPt: 16 },
];

const NOTES_OK = ['Patience sur les entrées, bon respect du plan.', 'Belle lecture du marché à l’ouverture.', 'Journée calme, peu de setups mais propres.', ''];
const NOTES_KO = ['Trop de trades après la première perte.', 'Entrée avant confirmation, à retravailler.', 'Fatigue, j’aurais dû m’arrêter plus tôt.', ''];

export function createDemo(): void {
  fs.rmSync(DEMO_DIR, { recursive: true, force: true });
  fs.mkdirSync(DEMO_DIR, { recursive: true });
  const db = openDatabase(DEMO_DB);
  try {
    seed(db);
  } finally {
    db.close();
  }
}

function seed(db: DatabaseSync) {
  const r = rng(20261209);
  const pick = <T>(a: T[]) => a[Math.floor(r() * a.length)];
  const today = todayLocal();
  const start = addDays(today, -160);
  const strategies = (db.prepare('SELECT id FROM strategies ORDER BY id').all() as { id: number }[]).map((x) => x.id);
  const tags = (db.prepare('SELECT id FROM tags ORDER BY id').all() as { id: number }[]).map((x) => x.id);
  const errors = (db.prepare('SELECT id, name FROM error_types ORDER BY id').all() as { id: number; name: string }[]);
  const errId = (name: string) => errors.find((e) => e.name === name)!.id;

  tx(db, () => {
    const acc1 = Number(db.prepare("INSERT INTO accounts (name, broker, type, currency, initial_capital_cents) VALUES ('Compte principal (démo)', 'Courtier exemple', 'reel', 'EUR', 1000000)").run().lastInsertRowid);
    const acc2 = Number(db.prepare("INSERT INTO accounts (name, broker, type, currency, initial_capital_cents) VALUES ('Prop firm 50K (démo)', 'Prop exemple', 'prop', 'USD', 5000000)").run().lastInsertRowid);
    db.prepare("INSERT INTO fx_rates (currency, rate) VALUES ('USD', 0.92)").run();

    const insTrade = db.prepare(`INSERT INTO trades (account_id, date, entry_time, exit_time, asset, side, entry_price, exit_price, size, stop_price, target_price,
      gross_cents, fees_cents, manual_r, strategy_id, comment) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,NULL,?,?)`);
    const insTag = db.prepare('INSERT OR IGNORE INTO trade_tags (trade_id, tag_id) VALUES (?,?)');
    const insErr = db.prepare('INSERT OR IGNORE INTO trade_errors (trade_id, error_id) VALUES (?,?)');
    const insDay = db.prepare('INSERT INTO days (account_id, date, manual_net_cents, manual_fees_cents, manual_trade_count, note, mood, discipline, plan_respected) VALUES (?,?,?,?,?,?,?,?,?)');

    let d = start;
    let dayNo = 0;
    while (d <= today) {
      const wd = weekdayIndex(d);
      if (wd < 5 && r() < 0.85) {
        dayNo++;
        // une série de pertes volontaire vers le milieu de la période
        const badStreak = dayNo >= 48 && dayNo <= 53;
        const mood = badStreak ? 1 + Math.floor(r() * 2) : 2 + Math.floor(r() * 4);
        const discipline = badStreak ? 1 + Math.floor(r() * 2) : Math.min(5, 2 + Math.floor(r() * 4));
        // compte 1 : trades détaillés
        const n = 1 + Math.floor(r() * (badStreak ? 5 : 3.5));
        let dayNet = 0;
        for (let i = 0; i < n; i++) {
          const a = pick(ASSETS);
          const side = r() < 0.55 ? 'long' : 'short';
          const dir = side === 'long' ? 1 : -1;
          const winP = badStreak ? 0.2 : 0.3 + discipline * 0.06;
          const win = r() < winP;
          let R = win ? 0.6 + r() * 2.2 : -(0.4 + r() * 0.6);
          const errs: number[] = [];
          if (!win && r() < 0.25) {
            R = -(1.2 + r() * 0.5);
            errs.push(errId('Stop déplacé'));
          }
          if (!win && r() < 0.3) errs.push(errId('Entrée précipitée'));
          if (i >= 3) errs.push(errId('Sur-trading'));
          if (discipline <= 2 && r() < 0.4) errs.push(errId('Hors plan'));
          const price = a.price * (0.95 + r() * 0.1);
          const entry = +price.toFixed(a.decimals);
          const stop = +(entry - dir * a.riskPts).toFixed(a.decimals);
          const exit = +(entry + dir * a.riskPts * R).toFixed(a.decimals);
          const target = +(entry + dir * a.riskPts * 2).toFixed(a.decimals);
          const size = 1;
          const realR = (dir * (exit - entry)) / Math.abs(entry - stop);
          const gross = Math.round(realR * a.riskPts * a.euroPerPt * 100);
          const fees = 200 + Math.floor(r() * 400);
          dayNet += gross - fees;
          const h = 8 + Math.floor(r() * 9);
          const m = Math.floor(r() * 60);
          const hm = (hh: number, mm: number) => `${String(Math.min(hh, 23)).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
          const dur = 5 + Math.floor(r() * 90);
          const exitH = h + Math.floor((m + dur) / 60);
          const id = Number(
            insTrade.run(acc1, d, hm(h, m), hm(exitH, (m + dur) % 60), a.name, side, entry, exit, size, stop, target, gross, fees, pick(strategies),
              win ? pick(['', 'Setup propre.', 'Sortie partielle à 1R.']) : pick(['', 'Invalidation rapide.', 'Mauvais timing.'])).lastInsertRowid,
          );
          if (r() < 0.35) insTag.run(id, pick(tags));
          for (const e of errs) insErr.run(id, e);
        }
        insDay.run(acc1, d, null, null, null, dayNet >= 0 ? pick(NOTES_OK) : pick(NOTES_KO), mood, discipline, discipline >= 3 ? 1 : 0);
        // compte 2 : saisie manuelle des totaux
        if (r() < 0.8) {
          const net = Math.round((badStreak ? -350 : 120) * 100 + (r() - 0.45) * 90000);
          const fees = 500 + Math.floor(r() * 2500);
          insDay.run(acc2, d, net, fees, 1 + Math.floor(r() * 6), '', mood, discipline, discipline >= 3 ? 1 : 0);
        }
      }
      d = addDays(d, 1);
    }
    const mov = db.prepare('INSERT INTO movements (account_id, date, kind, amount_cents, comment) VALUES (?,?,?,?,?)');
    mov.run(acc1, addDays(today, -75), 'depot', 200000, 'Ajout de capital');
    mov.run(acc1, addDays(today, -21), 'retrait', 100000, 'Retrait des gains');
    mov.run(acc2, addDays(today, -40), 'retrait', 150000, 'Paiement prop firm');
    db.prepare('INSERT INTO goals VALUES (?,?,?,?)').run(acc1, 80000, 30000, 150000);
    db.prepare('INSERT INTO goals VALUES (?,?,?,?)').run(acc2, 300000, 110000, 250000);
    const lastWeek = addDays(startOfWeek(today), -7);
    db.prepare("INSERT INTO reviews (scope, period_type, period_start, worked, not_worked, next_goal) VALUES (?, 'semaine', ?, ?, ?, ?)").run(
      String(acc1), lastWeek, 'Respect du stop sur tous les trades du DAX.', 'Deux trades pris hors plan en fin de séance.', 'Maximum 3 trades par jour.',
    );
  });
}

export function deleteDemo(): void {
  fs.rmSync(DEMO_DIR, { recursive: true, force: true });
}
