// Application Express : API locale + fichiers de l'interface.
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { ZodError, type ZodTypeAny, z } from 'zod';
import {
  accountSchema, dayInputSchema, fxSchema, goalSchema, importSchema, listItemSchema, movementSchema, prefsSchema,
  reviewSchema, tradeSchema, zodMessage,
} from '../shared/schemas';
import { effectiveDays, tradeNetCents, tradeR } from '../shared/calculs';
import { toCsv } from '../shared/csv';
import { isIsoDate } from '../shared/dates';
import type { Preferences } from '../shared/types';
import { DATA_DIR, DEMO_DB, ROOT, capturesDir, getDb, getMode, switchMode } from './db';
import * as repo from './repo';
import { HttpError } from './repo';
import { createBackup, listBackups, restoreBackup } from './backup';
import { createDemo, deleteDemo } from './demo';

export const VERSION = '1.0.0';
const PREFS_FILE = path.join(DATA_DIR, 'preferences.json');
const DEFAULT_PREFS: Preferences = { theme: 'sombre', background: 'normale', maskAmounts: false, lastAccountId: null };

function readPrefs(): Preferences {
  try {
    const parsed = prefsSchema.safeParse({ ...DEFAULT_PREFS, ...JSON.parse(fs.readFileSync(PREFS_FILE, 'utf8')) });
    return parsed.success ? parsed.data : DEFAULT_PREFS;
  } catch {
    return DEFAULT_PREFS;
  }
}

const parse = <S extends ZodTypeAny>(schema: S, body: unknown): z.infer<S> => schema.parse(body);
const idParam = (req: Request) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'Identifiant invalide.');
  return id;
};
const listKind = (req: Request): repo.ListKind => {
  const k = req.params.kind;
  if (!(k in repo.LIST_TABLES)) throw new HttpError(404, 'Liste inconnue.');
  return k as repo.ListKind;
};

/** Montant en centimes -> « 1234,56 » pour les CSV. */
const csvMoney = (c: number | null) => (c == null ? '' : (c / 100).toFixed(2).replace('.', ','));
const csvNum = (v: number | null) => (v == null ? '' : String(v).replace('.', ','));

export function createApp() {
  const app = express();
  app.disable('x-powered-by');

  // Protection contre les sites web qui tenteraient de joindre le serveur local
  app.use((req, res, next) => {
    const host = (req.headers.host ?? '').split(':')[0];
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(host)) {
      res.status(403).send('Accès refusé : TraTim n’est accessible que depuis cet ordinateur.');
      return;
    }
    const origin = req.headers.origin;
    if (origin && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin)) {
      res.status(403).json({ error: 'Origine refusée.' });
      return;
    }
    next();
  });
  app.use(express.json({ limit: '25mb' }));

  const api = express.Router();
  const db = () => getDb();

  api.get('/meta', (_req, res) => {
    res.json({ mode: getMode(), demoExists: fs.existsSync(DEMO_DB), version: VERSION });
  });
  api.get('/data', (_req, res) => {
    res.json(repo.loadAll(db()));
  });

  // préférences (communes aux données réelles et à la démo)
  api.get('/preferences', (_req, res) => {
    res.json(readPrefs());
  });
  api.put('/preferences', (req, res) => {
    const p = parse(prefsSchema, { ...readPrefs(), ...req.body });
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(PREFS_FILE, JSON.stringify(p, null, 2));
    res.json(p);
  });

  // comptes
  api.post('/accounts', (req, res) => {
    res.status(201).json({ id: repo.createAccount(db(), parse(accountSchema, req.body)) });
  });
  api.put('/accounts/:id', (req, res) => {
    repo.updateAccount(db(), idParam(req), parse(accountSchema, req.body));
    res.json({ ok: true });
  });
  api.delete('/accounts/:id', (req, res) => {
    repo.removeFiles(capturesDir(), repo.deleteAccount(db(), idParam(req)));
    res.json({ ok: true });
  });

  // journées
  api.post('/days', (req, res) => {
    res.json({ id: repo.upsertDay(db(), parse(dayInputSchema, req.body)) });
  });
  api.put('/days/:id', (req, res) => {
    repo.updateDay(db(), idParam(req), parse(dayInputSchema, req.body));
    res.json({ ok: true });
  });
  api.delete('/days', (req, res) => {
    const q = parse(z.object({ accountId: z.coerce.number().int().positive(), date: z.string().refine(isIsoDate, 'Date invalide.'), withTrades: z.enum(['0', '1']).default('0') }), req.query);
    repo.removeFiles(capturesDir(), repo.deleteDay(db(), q.accountId, q.date, q.withTrades === '1'));
    res.json({ ok: true });
  });

  // mouvements
  api.post('/movements', (req, res) => {
    res.status(201).json({ id: repo.createMovement(db(), parse(movementSchema, req.body)) });
  });
  api.put('/movements/:id', (req, res) => {
    repo.updateMovement(db(), idParam(req), parse(movementSchema, req.body));
    res.json({ ok: true });
  });
  api.delete('/movements/:id', (req, res) => {
    repo.deleteMovement(db(), idParam(req));
    res.json({ ok: true });
  });

  // trades
  api.post('/trades', (req, res) => {
    res.status(201).json({ id: repo.createTrade(db(), parse(tradeSchema, req.body)) });
  });
  api.put('/trades/:id', (req, res) => {
    repo.updateTrade(db(), idParam(req), parse(tradeSchema, req.body));
    res.json({ ok: true });
  });
  api.delete('/trades/:id', (req, res) => {
    repo.removeFiles(capturesDir(), repo.deleteTrade(db(), idParam(req)));
    res.json({ ok: true });
  });
  api.post('/trades/:id/attachments', (req, res) => {
    const body = parse(z.object({ name: z.string().max(300).default(''), dataUrl: z.string().min(1, 'Image manquante.') }), req.body);
    res.status(201).json({ id: repo.addAttachment(db(), capturesDir(), idParam(req), body.name, body.dataUrl) });
  });
  api.delete('/attachments/:id', (req, res) => {
    repo.removeFiles(capturesDir(), [repo.deleteAttachment(db(), idParam(req))]);
    res.json({ ok: true });
  });

  // listes personnalisées
  api.post('/lists/:kind', (req, res) => {
    res.status(201).json({ id: repo.createListItem(db(), listKind(req), parse(listItemSchema, req.body)) });
  });
  api.put('/lists/:kind/:id', (req, res) => {
    repo.updateListItem(db(), listKind(req), idParam(req), parse(listItemSchema, req.body));
    res.json({ ok: true });
  });
  api.delete('/lists/:kind/:id', (req, res) => {
    repo.deleteListItem(db(), listKind(req), idParam(req));
    res.json({ ok: true });
  });

  // objectifs, bilans, devises
  api.put('/goals/:id', (req, res) => {
    repo.setGoal(db(), idParam(req), parse(goalSchema, req.body));
    res.json({ ok: true });
  });
  api.put('/reviews', (req, res) => {
    res.json({ id: repo.upsertReview(db(), parse(reviewSchema, req.body)) });
  });
  api.delete('/reviews/:id', (req, res) => {
    repo.deleteReview(db(), idParam(req));
    res.json({ ok: true });
  });
  api.put('/fx', (req, res) => {
    const f = parse(fxSchema, req.body);
    repo.setFx(db(), f.refCurrency, f.rates);
    res.json({ ok: true });
  });

  // import
  api.post('/import', (req, res) => {
    res.json({ imported: repo.importRows(db(), parse(importSchema, req.body)) });
  });

  // export
  api.get('/export/json', (_req, res) => {
    const data = repo.loadAll(db());
    res.setHeader('Content-Disposition', `attachment; filename="tratim-export-${new Date().toISOString().slice(0, 10)}.json"`);
    res.json({ application: 'TraTim', version: VERSION, mode: getMode(), exportedAt: new Date().toISOString(), note: 'Montants en centimes.', ...data });
  });
  api.get('/export/csv/:kind', (req, res) => {
    const data = repo.loadAll(db());
    const accName = (id: number) => data.accounts.find((a) => a.id === id)?.name ?? '';
    const name = (list: { id: number; name: string }[], id: number | null) => list.find((x) => x.id === id)?.name ?? '';
    let csv: string;
    const kind = req.params.kind;
    if (kind === 'journees') {
      const eff = effectiveDays(data.days, data.trades);
      csv = toCsv(
        ['Date', 'Compte', 'Résultat net', 'Frais', 'Nombre de trades', 'Source', 'Note', 'Humeur', 'Discipline', 'Plan respecté'],
        eff.map((d) => [
          d.date, accName(d.accountId), csvMoney(d.netCents), csvMoney(d.feesCents), d.tradeCount, d.fromTrades ? 'trades' : 'saisie',
          d.record?.note ?? '', d.record?.mood ?? '', d.record?.discipline ?? '',
          d.record?.planRespected == null ? '' : d.record.planRespected ? 'oui' : 'non',
        ]),
      );
    } else if (kind === 'trades') {
      csv = toCsv(
        ['Date', 'Compte', 'Heure entrée', 'Heure sortie', 'Actif', 'Sens', 'Prix entrée', 'Prix sortie', 'Taille', 'Stop', 'Objectif',
          'Résultat brut', 'Frais', 'Résultat net', 'R multiple', 'Stratégie', 'Tags', 'Erreurs', 'Commentaire'],
        data.trades.map((t) => {
          const r = tradeR(t);
          return [
            t.date, accName(t.accountId), t.entryTime ?? '', t.exitTime ?? '', t.asset, t.side, csvNum(t.entryPrice), csvNum(t.exitPrice),
            csvNum(t.size), csvNum(t.stopPrice), csvNum(t.targetPrice), csvMoney(t.grossCents), csvMoney(t.feesCents), csvMoney(tradeNetCents(t)),
            r == null ? '' : csvNum(+r.toFixed(2)), name(data.strategies, t.strategyId),
            t.tagIds.map((id) => name(data.tags, id)).join(' | '), t.errorIds.map((id) => name(data.errorTypes, id)).join(' | '), t.comment,
          ];
        }),
      );
    } else if (kind === 'mouvements') {
      csv = toCsv(
        ['Date', 'Compte', 'Type', 'Montant', 'Commentaire'],
        data.movements.map((m) => [m.date, accName(m.accountId), m.kind === 'depot' ? 'dépôt' : 'retrait', csvMoney(m.amountCents), m.comment]),
      );
    } else throw new HttpError(404, 'Export inconnu.');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="tratim-${kind}-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.send(csv);
  });

  // sauvegardes
  api.get('/backups', (_req, res) => {
    res.json(listBackups());
  });
  api.post('/backups', (_req, res) => {
    if (getMode() === 'reel') getDb();
    res.status(201).json(createBackup('manuelle'));
  });
  api.post('/backups/:name/restore', (req, res) => {
    const safety = restoreBackup(String(req.params.name));
    res.json({ ok: true, safetyBackup: safety?.name ?? null });
  });

  // démo
  api.post('/demo/activate', (_req, res) => {
    if (!fs.existsSync(DEMO_DB)) createDemo();
    switchMode('demo');
    res.json({ ok: true });
  });
  api.post('/demo/regenerate', (_req, res) => {
    const wasDemo = getMode() === 'demo';
    if (wasDemo) switchMode('reel');
    createDemo();
    if (wasDemo) switchMode('demo');
    res.json({ ok: true });
  });
  api.post('/demo/deactivate', (_req, res) => {
    switchMode('reel');
    res.json({ ok: true });
  });
  api.delete('/demo', (_req, res) => {
    switchMode('reel');
    deleteDemo();
    res.json({ ok: true });
  });

  api.use((_req, res) => {
    res.status(404).json({ error: 'Adresse inconnue.' });
  });
  app.use('/api', api);

  // captures d'écran du mode courant
  app.get('/captures/:file', (req, res) => {
    const file = path.join(capturesDir(), path.basename(req.params.file));
    if (!fs.existsSync(file)) {
      res.status(404).send('Capture introuvable.');
      return;
    }
    res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
    res.sendFile(file);
  });

  // interface compilée
  const dist = path.join(ROOT, 'dist');
  app.use(express.static(dist, { index: false }));
  app.get('*', (_req, res) => {
    const index = path.join(dist, 'index.html');
    if (fs.existsSync(index)) res.sendFile(index);
    else res.status(503).send("L'interface n'est pas encore compilée. Lancez « npm start ».");
  });

  // erreurs → messages clairs en français
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ZodError) {
      res.status(400).json({ error: zodMessage(err) });
    } else if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
    } else if ((err as { type?: string }).type === 'entity.too.large') {
      res.status(413).json({ error: 'Fichier trop volumineux.' });
    } else if (/UNIQUE constraint/.test(String((err as Error)?.message))) {
      res.status(409).json({ error: 'Cet élément existe déjà.' });
    } else {
      console.error(err);
      res.status(500).json({ error: 'Erreur interne : ' + String((err as Error)?.message ?? err) });
    }
  });
  return app;
}
