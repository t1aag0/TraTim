import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, CalendarDays, BarChart3 } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { dailyTotals, outcomeStats } from '../../shared/calculs';
import {
  addDays, addMonths, endOfMonth, endOfWeek, isoWeekNumber, MONTHS_FR, startOfMonth, startOfWeek,
} from '../../shared/dates';
import { useApp } from '../lib/store';
import { fmtDateJour, fmtMois, fmtMoney } from '../lib/format';
import { Button, Card, IconButton, Money, cx } from '../components/ui';
import { MonthBars } from '../components/charts';
import { PageTitle, ScopeGuard, type ScopedView } from '../components/common';

const HEAD = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

export default function Calendrier() {
  return <ScopeGuard>{(v) => <Inner {...v} />}</ScopeGuard>;
}

function Inner({ scope, today }: ScopedView) {
  const { openDay, filter, prefs } = useApp();
  const [month, setMonth] = useState(startOfMonth(today));
  const [dir, setDir] = useState(0);
  const cur = scope.currency;
  const masked = prefs.maskAmounts;

  const monthEnd = endOfMonth(month);
  const gridStart = startOfWeek(month);
  const gridEnd = endOfWeek(monthEnd);
  const totals = useMemo(() => new Map(dailyTotals(scope.days, gridStart, gridEnd).map((d) => [d.date, d])), [scope, gridStart, gridEnd]);
  const monthTotals = useMemo(() => dailyTotals(scope.days, month, monthEnd), [scope, month, monthEnd]);
  const stats = outcomeStats(monthTotals.map((d) => d.netCents));
  const monthFees = monthTotals.reduce((s, d) => s + d.feesCents, 0);
  const monthTrades = monthTotals.reduce((s, d) => s + d.tradeCount, 0);

  const weeks: string[][] = [];
  for (let d = gridStart; d <= gridEnd; d = addDays(d, 7)) weeks.push(Array.from({ length: 7 }, (_, i) => addDays(d, i)));

  const year = month.slice(0, 4);
  const yearRows = useMemo(
    () =>
      MONTHS_FR.map((m, i) => {
        const s = `${year}-${String(i + 1).padStart(2, '0')}-01`;
        return { key: s, label: m.slice(0, 3) + '.', value: dailyTotals(scope.days, s, endOfMonth(s)).reduce((a, d) => a + d.netCents, 0) };
      }),
    [scope, year],
  );
  const yearTotal = yearRows.reduce((s, r) => s + r.value, 0);

  const go = (n: number) => {
    setDir(n);
    setMonth((m) => addMonths(m, n));
  };
  const open = (date: string) => {
    const accountId =
      filter.account !== 'tous'
        ? filter.account
        : scope.days.find((d) => d.date === date)?.accountId ?? (scope.accounts.length === 1 ? scope.accounts[0].id : undefined);
    openDay({ date, accountId });
  };

  return (
    <div className="flex flex-col gap-4">
      <PageTitle
        title="Calendrier"
        subtitle={scope.converted ? `Montants convertis en ${cur}` : undefined}
        actions={
          <div className="flex items-center gap-1">
            <IconButton label="Mois précédent" icon={<ChevronLeft size={18} />} onClick={() => go(-1)} />
            <span className="min-w-[9.5rem] text-center font-medium capitalize">{fmtMois(month)}</span>
            <IconButton label="Mois suivant" icon={<ChevronRight size={18} />} onClick={() => go(1)} />
            <Button size="sm" variant="fantome" onClick={() => {
                setDir(0);
                setMonth(startOfMonth(today));
              }}>
              Aujourd’hui
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card className="!p-3">
          <div className="text-xs text-doux">Résultat du mois</div>
          <Money cents={stats.totalCents} currency={cur} sign colored animated className="text-lg font-semibold" />
        </Card>
        <Card className="!p-3" delay={1}>
          <div className="text-xs text-doux">Jours tradés</div>
          <div className="text-lg font-semibold">
            {stats.count} <span className="text-sm font-normal text-doux">({stats.wins} + / {stats.losses} −)</span>
          </div>
        </Card>
        <Card className="!p-3" delay={2}>
          <div className="text-xs text-doux">Trades · frais</div>
          <div className="text-lg font-semibold">
            {monthTrades} · <Money cents={monthFees} currency={cur} className="text-base" />
          </div>
        </Card>
        <Card className="!p-3" delay={3}>
          <div className="text-xs text-doux">Total {year}</div>
          <Money cents={yearTotal} currency={cur} sign colored className="text-lg font-semibold" />
        </Card>
      </div>

      <Card icon={<CalendarDays size={16} />} title="Vue mensuelle" padded={false} className="overflow-hidden p-2 sm:p-4">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={month}
            initial={{ opacity: 0, x: dir * 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: dir * -24 }}
            transition={{ duration: 0.2 }}
          >
            <div className="grid grid-cols-[repeat(7,minmax(0,1fr))_minmax(0,1.1fr)] gap-1 sm:gap-1.5">
              {HEAD.map((h) => (
                <div key={h} className="px-1 pb-1 text-center text-[11px] font-medium uppercase text-doux">
                  {h}
                </div>
              ))}
              <div className="px-1 pb-1 text-center text-[11px] font-medium uppercase text-doux">Semaine</div>
              {weeks.map((week) => {
                const wk = week.map((d) => totals.get(d)).filter(Boolean);
                const wNet = wk.reduce((s, d) => s + d!.netCents, 0);
                return (
                  <div key={week[0]} className="contents">
                    {week.map((d) => {
                      const t = totals.get(d);
                      const inMonth = d >= month && d <= monthEnd;
                      const isToday = d === today;
                      return (
                        <button
                          key={d}
                          type="button"
                          onClick={() => open(d)}
                          aria-label={`${fmtDateJour(d)}${t ? ` : ${fmtMoney(t.netCents, cur, { sign: true, masked })}, ${t.tradeCount} trade(s)` : ' : aucune saisie'}`}
                          className={cx(
                            'focus-anneau group flex min-h-[64px] flex-col rounded-lg border p-1 text-left transition sm:min-h-[84px] sm:p-2',
                            inMonth ? 'opacity-100' : 'opacity-40',
                            t ? (t.netCents > 0 ? 'border-pos/40 bg-pos/15 hover:bg-pos/25' : t.netCents < 0 ? 'border-neg/40 bg-neg/15 hover:bg-neg/25' : 'border-bord/60 bg-bord/15') : 'border-bord/30 hover:border-accent/50 hover:bg-bord/15',
                            isToday && 'ring-2 ring-accent/70',
                          )}
                        >
                          <span className={cx('text-[11px] sm:text-xs', isToday ? 'font-bold text-accent' : 'text-doux')}>{Number(d.slice(8))}</span>
                          {t && (
                            <>
                              <span className={cx('chiffres mt-auto truncate text-[11px] font-semibold sm:text-sm', t.netCents > 0 ? 'text-pos' : t.netCents < 0 ? 'text-neg' : '')}>
                                <span className="sm:hidden">{fmtMoney(t.netCents, cur, { sign: true, masked, decimals: false })}</span>
                                <span className="hidden sm:inline">{fmtMoney(t.netCents, cur, { sign: true, masked })}</span>
                              </span>
                              <span className="hidden text-[11px] text-doux sm:block">{t.tradeCount} trade{t.tradeCount > 1 ? 's' : ''}</span>
                            </>
                          )}
                        </button>
                      );
                    })}
                    <div className="flex flex-col justify-center rounded-lg border border-bord/40 bg-champ/40 p-1 text-right sm:p-2">
                      <span className="text-[10px] text-doux sm:text-[11px]">S{isoWeekNumber(week[0])}</span>
                      <span className={cx('chiffres truncate text-[11px] font-semibold sm:text-sm', wNet > 0 ? 'text-pos' : wNet < 0 ? 'text-neg' : 'text-doux')}>
                        {wk.length ? fmtMoney(wNet, cur, { sign: true, masked, decimals: false }) : '—'}
                      </span>
                      <span className="hidden text-[11px] text-doux sm:block">{wk.length} j.</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </motion.div>
        </AnimatePresence>
        <p className="mt-3 px-1 text-xs text-doux">Cliquez sur un jour pour voir, saisir ou modifier la journée.</p>
      </Card>

      <Card title={`Totaux par mois — ${year}`} icon={<BarChart3 size={16} />} delay={2}>
        <MonthBars rows={yearRows} currency={cur} />
        <div className="mt-2 grid grid-cols-3 gap-1 text-xs sm:grid-cols-6 lg:grid-cols-12">
          {yearRows.map((r) => (
            <button
              key={r.key}
              type="button"
              onClick={() => {
                setDir(r.key > month ? 1 : -1);
                setMonth(r.key);
              }}
              className={cx('focus-anneau rounded-md px-1 py-1 text-center transition hover:bg-bord/25', r.key === month && 'bg-accent/15')}
            >
              <div className="capitalize text-doux">{r.label}</div>
              <div className={cx('chiffres font-medium', r.value > 0 ? 'text-pos' : r.value < 0 ? 'text-neg' : 'text-doux')}>
                {r.value ? fmtMoney(r.value, cur, { sign: true, masked, decimals: false }) : '—'}
              </div>
            </button>
          ))}
        </div>
      </Card>
    </div>
  );
}
