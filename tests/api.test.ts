// Tests d'intégration de l'API sur un dossier de données temporaire.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';
import type { AppData } from '../shared/types';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tratim-test-'));
process.env.TRATIM_DATA_DIR = dir;

let server: Server;
let base = '';

async function call(method: string, url: string, body?: unknown) {
  const res = await fetch(base + url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, json };
}
const data = async () => (await call('GET', '/api/data')).json as AppData;

beforeAll(async () => {
  const { createApp } = await import('../server/app');
  await new Promise<void>((resolve) => {
    server = createApp().listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address() as { port: number };
  base = `http://127.0.0.1:${addr.port}`;
});
afterAll(async () => {
  await new Promise((r) => server.close(r));
  const { closeDb } = await import('../server/db');
  closeDb();
  fs.rmSync(dir, { recursive: true, force: true });
});

const account = { name: 'Principal', broker: 'X', type: 'reel', currency: 'EUR', initialCapitalCents: 1_000_000, archived: false };
const dayBody = (accountId: number, date: string, net: number | null) => ({
  accountId, date, manualNetCents: net, manualFeesCents: null, manualTradeCount: null, note: '', mood: 3, discipline: 4, planRespected: true,
});
const tradeBody = (accountId: number, date: string, gross: number, fees: number) => ({
  accountId, date, entryTime: '09:30', exitTime: null, asset: 'DAX', side: 'long', entryPrice: 100, exitPrice: 104, size: 1,
  stopPrice: 98, targetPrice: null, grossCents: gross, feesCents: fees, manualR: null, strategyId: null, tagIds: [], errorIds: [], comment: '',
});

describe('API', () => {
  let accId = 0;
  it('crée un compte et une base vide', async () => {
    const r = await call('POST', '/api/accounts', account);
    expect(r.status).toBe(201);
    accId = r.json.id;
    const d = await data();
    expect(d.accounts).toHaveLength(1);
    expect(d.strategies.length).toBeGreaterThan(0);
    expect(d.refCurrency).toBe('EUR');
  });
  it('valide les saisies avec des messages en français', async () => {
    const r = await call('POST', '/api/accounts', { ...account, name: '', currency: 'euro' });
    expect(r.status).toBe(400);
    expect(r.json.error).toContain('Le nom du compte est obligatoire.');
    expect(r.json.error).toContain('Devise invalide');
    const r2 = await call('POST', '/api/days', { ...dayBody(accId, '2026-02-30', 100) });
    expect(r2.status).toBe(400);
    expect(r2.json.error).toContain('Date invalide');
    const r3 = await call('POST', '/api/days', dayBody(9999, '2026-02-03', 100));
    expect(r3.status).toBe(400);
  });
  it('enregistre puis met à jour une journée (une seule par date)', async () => {
    await call('POST', '/api/days', dayBody(accId, '2026-03-02', 12_000));
    await call('POST', '/api/days', dayBody(accId, '2026-03-02', 15_000));
    const d = await data();
    expect(d.days).toHaveLength(1);
    expect(d.days[0].manualNetCents).toBe(15_000);
    expect(d.days[0].planRespected).toBe(true);
  });
  it('trades, tags, captures et suppression', async () => {
    const tag = await call('POST', '/api/lists/tags', { name: 'Test', color: '#123456', archived: false });
    expect(tag.status).toBe(201);
    const dup = await call('POST', '/api/lists/tags', { name: 'test', color: '#123456', archived: false });
    expect(dup.status).toBe(409);
    const t = await call('POST', '/api/trades', { ...tradeBody(accId, '2026-03-02', 10_000, 300), tagIds: [tag.json.id] });
    expect(t.status).toBe(201);
    const png = 'data:image/png;base64,' + Buffer.from('89504e470d0a1a0a', 'hex').toString('base64');
    const att = await call('POST', `/api/trades/${t.json.id}/attachments`, { name: 'graph.png', dataUrl: png });
    expect(att.status).toBe(201);
    let d = await data();
    expect(d.trades[0].tagIds).toEqual([tag.json.id]);
    const file = d.trades[0].attachments[0].fileName;
    expect(fs.existsSync(path.join(dir, 'captures', file))).toBe(true);
    const img = await fetch(`${base}/captures/${file}`);
    expect(img.status).toBe(200);
    const del = await call('DELETE', `/api/trades/${t.json.id}`);
    expect(del.status).toBe(200);
    expect(fs.existsSync(path.join(dir, 'captures', file))).toBe(false);
    d = await data();
    expect(d.trades).toHaveLength(0);
  });
  it('mouvements : montant strictement positif', async () => {
    const bad = await call('POST', '/api/movements', { accountId: accId, date: '2026-03-03', kind: 'depot', amountCents: 0, comment: '' });
    expect(bad.status).toBe(400);
    const ok = await call('POST', '/api/movements', { accountId: accId, date: '2026-03-03', kind: 'depot', amountCents: 50_000, comment: 'x' });
    expect(ok.status).toBe(201);
  });
  it('import CSV converti (trades avec création des listes)', async () => {
    const r = await call('POST', '/api/import', {
      kind: 'trades', accountId: accId,
      rows: [{ date: '2026-03-04', entryTime: null, exitTime: null, asset: 'OR', side: 'short', entryPrice: null, exitPrice: null, size: null,
        stopPrice: null, targetPrice: null, grossCents: -2_000, feesCents: 100, manualR: null, strategyName: 'Nouvelle strat',
        tagNames: ['Importé'], errorNames: ['Erreur importée'], comment: '' }],
    });
    expect(r.json).toEqual({ imported: 1 });
    const d = await data();
    expect(d.strategies.some((s) => s.name === 'Nouvelle strat')).toBe(true);
    expect(d.errorTypes.some((s) => s.name === 'Erreur importée')).toBe(true);
  });
  it('exporte en CSV et JSON', async () => {
    const csv = await fetch(`${base}/api/export/csv/journees`).then((r) => r.text());
    expect(csv).toContain('Date;Compte;Résultat net');
    expect(csv).toContain('2026-03-02;Principal;150,00');
    const json = await call('GET', '/api/export/json');
    expect(json.json.application).toBe('TraTim');
  });
  it('sauvegarde puis restaure', async () => {
    const b = await call('POST', '/api/backups');
    expect(b.status).toBe(201);
    await call('POST', '/api/days', dayBody(accId, '2026-03-10', -5_000));
    expect((await data()).days).toHaveLength(2);
    const r = await call('POST', `/api/backups/${b.json.name}/restore`);
    expect(r.status).toBe(200);
    expect((await data()).days).toHaveLength(1);
    const list = (await call('GET', '/api/backups')).json;
    expect(list.some((x: any) => x.kind === 'avant-restauration')).toBe(true);
  });
  it('mode démo séparé puis supprimé', async () => {
    await call('POST', '/api/demo/activate');
    expect((await call('GET', '/api/meta')).json.mode).toBe('demo');
    const demo = await data();
    expect(demo.accounts.some((a) => a.name.includes('démo'))).toBe(true);
    expect(demo.trades.length).toBeGreaterThan(50);
    await call('DELETE', '/api/demo');
    const meta = (await call('GET', '/api/meta')).json;
    expect(meta).toMatchObject({ mode: 'reel', demoExists: false });
    expect((await data()).accounts.map((a) => a.name)).toEqual(['Principal']);
  });
  it("refuse un hôte autre que l'ordinateur local", async () => {
    const http = await import('node:http');
    const port = (server.address() as { port: number }).port;
    const status = await new Promise<number>((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, path: '/api/meta', headers: { Host: 'evil.example.com' } }, (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      });
      req.on('error', reject);
      req.end();
    });
    expect(status).toBe(403);
  });
  it('supprime un compte et ses données', async () => {
    const r = await call('DELETE', `/api/accounts/${accId}`);
    expect(r.status).toBe(200);
    const d = await data();
    expect(d.accounts).toHaveLength(0);
    expect(d.days).toHaveLength(0);
    expect(d.movements).toHaveLength(0);
  });
});
