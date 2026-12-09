import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Camera, Copy, Pencil, Plus, Search, Trash2, CandlestickChart } from 'lucide-react';
import type { Trade } from '../../shared/types';
import { outcomeStats, tradeNetCents, tradeR } from '../../shared/calculs';
import { api, errorMessage } from '../lib/api';
import { useApp } from '../lib/store';
import { fmtDate, fmtNum, fmtPct, fmtPrice } from '../lib/format';
import { Button, Card, EmptyState, IconButton, Money, cx } from '../components/ui';
import { PageTitle, ScopeGuard, periodLabel, type ScopedView } from '../components/common';

type SortKey = 'date' | 'asset' | 'side' | 'net' | 'fees' | 'r' | 'size' | 'strategy';
const PAGE = 100;

export default function Trades() {
  return <ScopeGuard>{(v) => <Inner {...v} />}</ScopeGuard>;
}

function Inner({ scope, from, to }: ScopedView) {
  const { openTrade, confirm, reload, toast } = useApp();
  const data = useApp().data!;
  const [q, setQ] = useState('');
  const [side, setSide] = useState<'' | 'long' | 'short'>('');
  const [strategy, setStrategy] = useState('');
  const [tag, setTag] = useState('');
  const [error, setError] = useState('');
  const [outcome, setOutcome] = useState<'' | 'gagnant' | 'perdant' | 'nul'>('');
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'date', dir: -1 });
  const [limit, setLimit] = useState(PAGE);
  const cur = scope.currency;
  const multi = scope.accounts.length > 1;
  const name = (list: { id: number; name: string }[], id: number | null) => list.find((x) => x.id === id)?.name ?? '';
  const accName = (id: number) => name(data.accounts, id);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = scope.trades.filter((t) => {
      if (from && t.date < from) return false;
      if (to && t.date > to) return false;
      if (side && t.side !== side) return false;
      if (strategy && String(t.strategyId) !== strategy) return false;
      if (tag && !t.tagIds.includes(Number(tag))) return false;
      if (error && !t.errorIds.includes(Number(error))) return false;
      const net = tradeNetCents(t);
      if (outcome === 'gagnant' && net <= 0) return false;
      if (outcome === 'perdant' && net >= 0) return false;
      if (outcome === 'nul' && net !== 0) return false;
      if (needle) {
        const hay = [t.asset, t.comment, name(data.strategies, t.strategyId), ...t.tagIds.map((i) => name(data.tags, i)), ...t.errorIds.map((i) => name(data.errorTypes, i)), accName(t.accountId)]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
    const val = (t: Trade): string | number => {
      switch (sort.key) {
        case 'date':
          return `${t.date} ${t.entryTime ?? ''} ${String(t.id).padStart(8, '0')}`;
        case 'asset':
          return t.asset.toLowerCase();
        case 'side':
          return t.side;
        case 'net':
          return tradeNetCents(t);
        case 'fees':
          return t.feesCents;
        case 'r':
          return tradeR(t) ?? -Infinity;
        case 'size':
          return t.size ?? -Infinity;
        case 'strategy':
          return name(data.strategies, t.strategyId).toLowerCase();
      }
    };
    return list.sort((a, b) => {
      const va = val(a), vb = val(b);
      return (va < vb ? -1 : va > vb ? 1 : 0) * sort.dir;
    });
  }, [scope, data, q, side, strategy, tag, error, outcome, sort, from, to]);

  const stats = outcomeStats(rows.map(tradeNetCents));
  const raw = (id: number) => data.trades.find((t) => t.id === id)!;

  const duplicate = (t: Trade) => {
    const { id: _id, attachments: _a, ...rest } = raw(t.id);
    openTrade({ template: rest });
  };
  const remove = async (t: Trade) => {
    const ok = await confirm({
      title: 'Supprimer ce trade ?',
      message: `${t.asset} du ${fmtDate(t.date)}${t.attachments.length ? ` et ses ${t.attachments.length} capture(s)` : ''} seront supprimés définitivement.`,
      confirmLabel: 'Supprimer',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.del(`/trades/${t.id}`);
      await reload();
      toast('Trade supprimé.', 'info');
    } catch (e) {
      toast(errorMessage(e), 'erreur');
    }
  };

  const Th = ({ k, children, right }: { k: SortKey; children: string; right?: boolean }) => (
    <th className={cx('px-2 py-2 font-medium', right && 'text-right')} aria-sort={sort.key === k ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
      <button
        type="button"
        onClick={() => setSort((s) => ({ key: k, dir: s.key === k ? ((-s.dir) as 1 | -1) : k === 'date' || k === 'net' ? -1 : 1 }))}
        className={cx('focus-anneau inline-flex items-center gap-1 rounded hover:text-texte', sort.key === k && 'text-texte')}
      >
        {children}
        {sort.key === k && (sort.dir === 1 ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
      </button>
    </th>
  );

  const filtersActive = q || side || strategy || tag || error || outcome;
  return (
    <div className="flex flex-col gap-4">
      <PageTitle
        title="Trades"
        subtitle={periodLabel(from, to, fmtDate) + (scope.converted ? ` · montants convertis en ${cur}` : '')}
        actions={
          <Button variant="primaire" icon={<Plus size={16} />} onClick={() => openTrade()}>
            Nouveau trade
          </Button>
        }
      />
      <Card padded={false} className="p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[12rem] flex-1">
            <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-doux" />
            <input aria-label="Rechercher" className="champ pl-8" placeholder="Rechercher (actif, commentaire, tag…)" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <select aria-label="Sens" className="champ w-auto" value={side} onChange={(e) => setSide(e.target.value as typeof side)}>
            <option value="">Long et short</option>
            <option value="long">Long</option>
            <option value="short">Short</option>
          </select>
          <select aria-label="Résultat" className="champ w-auto" value={outcome} onChange={(e) => setOutcome(e.target.value as typeof outcome)}>
            <option value="">Tous résultats</option>
            <option value="gagnant">Gagnants</option>
            <option value="perdant">Perdants</option>
            <option value="nul">Nuls</option>
          </select>
          <select aria-label="Stratégie" className="champ w-auto" value={strategy} onChange={(e) => setStrategy(e.target.value)}>
            <option value="">Toutes stratégies</option>
            {data.strategies.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <select aria-label="Tag" className="champ w-auto" value={tag} onChange={(e) => setTag(e.target.value)}>
            <option value="">Tous tags</option>
            {data.tags.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <select aria-label="Erreur" className="champ w-auto" value={error} onChange={(e) => setError(e.target.value)}>
            <option value="">Toutes erreurs</option>
            {data.errorTypes.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          {filtersActive && (
            <Button variant="fantome" size="sm" onClick={() => { setQ(''); setSide(''); setStrategy(''); setTag(''); setError(''); setOutcome(''); }}>
              Effacer les filtres
            </Button>
          )}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-doux">
          <span><strong className="text-texte">{rows.length}</strong> trade(s)</span>
          <span>Net : <Money cents={stats.totalCents} currency={cur} sign colored className="font-semibold" /></span>
          <span>Taux de réussite : <strong className="text-texte">{fmtPct(stats.winRate, { decimals: 1 })}</strong></span>
          <span>Profit factor : <strong className="text-texte">{fmtNum(stats.profitFactor, 2)}</strong></span>
        </div>
      </Card>

      <Card padded={false} className="overflow-hidden" delay={1}>
        {rows.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1080px] text-sm">
              <thead className="bg-champ/50 text-left text-xs text-doux">
                <tr>
                  <Th k="date">Date</Th>
                  {multi && <th className="px-2 py-2 font-medium">Compte</th>}
                  <Th k="asset">Actif</Th>
                  <Th k="side">Sens</Th>
                  <th className="px-2 py-2 text-right font-medium">Entrée → sortie</th>
                  <Th k="size" right>Taille</Th>
                  <Th k="net" right>Net</Th>
                  <Th k="fees" right>Frais</Th>
                  <Th k="r" right>R</Th>
                  <Th k="strategy">Stratégie</Th>
                  <th className="whitespace-nowrap px-2 py-2 font-medium">Tags / erreurs</th>
                  <th className="px-2 py-2 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, limit).map((t) => {
                  const net = tradeNetCents(t);
                  const r = tradeR(t);
                  return (
                    <tr key={t.id} className="border-t border-bord/40 transition hover:bg-bord/15">
                      <td className="whitespace-nowrap px-2 py-2">
                        {fmtDate(t.date)}
                        {t.entryTime && <span className="ml-1 text-xs text-doux">{t.entryTime}</span>}
                      </td>
                      {multi && <td className="max-w-[7.5rem] truncate px-2 py-2 text-doux" title={accName(t.accountId)}>{accName(t.accountId)}</td>}
                      <td className="px-2 py-2 font-medium">{t.asset}</td>
                      <td className="px-2 py-2">
                        <span className={cx('rounded px-1.5 py-0.5 text-xs font-medium', t.side === 'long' ? 'bg-pos/15 text-pos' : 'bg-neg/15 text-neg')}>
                          {t.side === 'long' ? 'Long' : 'Short'}
                        </span>
                      </td>
                      <td className="chiffres whitespace-nowrap px-2 py-2 text-right text-doux">
                        {t.entryPrice != null || t.exitPrice != null ? `${fmtPrice(t.entryPrice) || '—'} → ${fmtPrice(t.exitPrice) || '—'}` : '—'}
                      </td>
                      <td className="chiffres px-2 py-2 text-right">{t.size != null ? fmtNum(t.size, 4) : '—'}</td>
                      <td className="px-2 py-2 text-right font-semibold">
                        <Money cents={net} currency={cur} sign colored />
                      </td>
                      <td className="px-2 py-2 text-right text-doux">
                        <Money cents={t.feesCents} currency={cur} />
                      </td>
                      <td className={cx('chiffres px-2 py-2 text-right', r != null && (r > 0 ? 'text-pos' : r < 0 ? 'text-neg' : ''))}>{r != null ? fmtNum(r, 2, true) : '—'}</td>
                      <td className="max-w-[8rem] truncate px-2 py-2" title={name(data.strategies, t.strategyId)}>{name(data.strategies, t.strategyId) || <span className="text-doux">—</span>}</td>
                      <td className="min-w-[9rem] max-w-[13rem] px-2 py-2">
                        <div className="flex flex-wrap gap-1">
                          {t.tagIds.map((i) => (
                            <span key={`t${i}`} className="whitespace-nowrap rounded-full bg-accent/15 px-1.5 py-0.5 text-[11px]">{name(data.tags, i)}</span>
                          ))}
                          {t.errorIds.map((i) => (
                            <span key={`e${i}`} className="whitespace-nowrap rounded-full bg-neg/15 px-1.5 py-0.5 text-[11px] text-neg">{name(data.errorTypes, i)}</span>
                          ))}
                          {t.attachments.length > 0 && (
                            <span className="inline-flex items-center gap-0.5 text-[11px] text-doux" title={`${t.attachments.length} capture(s)`}>
                              <Camera size={12} />
                              {t.attachments.length}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-1 py-1 text-right">
                        <IconButton label="Modifier" icon={<Pencil size={15} />} onClick={() => openTrade({ trade: raw(t.id) })} />
                        <IconButton label="Dupliquer" icon={<Copy size={15} />} onClick={() => duplicate(t)} />
                        <IconButton label="Supprimer" icon={<Trash2 size={15} />} onClick={() => remove(t)} className="hover:text-neg" />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {rows.length > limit && (
              <div className="p-3 text-center">
                <Button size="sm" onClick={() => setLimit((l) => l + PAGE)}>
                  Afficher {Math.min(PAGE, rows.length - limit)} de plus ({rows.length - limit} restants)
                </Button>
              </div>
            )}
          </div>
        ) : (
          <EmptyState
            icon={<CandlestickChart size={32} />}
            title={scope.trades.length ? 'Aucun trade ne correspond aux filtres' : 'Aucun trade détaillé'}
            text={scope.trades.length ? 'Modifiez la recherche ou la période.' : 'Les trades détaillés sont facultatifs : vous pouvez saisir seulement le total de vos journées.'}
            action={<Button icon={<Plus size={16} />} onClick={() => openTrade()}>Ajouter un trade</Button>}
          />
        )}
      </Card>
    </div>
  );
}
