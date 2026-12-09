// État global : données, préférences, filtres, notifications, confirmations, fenêtres de saisie.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AppData, Meta, Preferences, Trade } from '../../shared/types';
import { addDays, addMonths, endOfMonth, startOfMonth, todayLocal } from '../../shared/dates';
import { buildScope, buildSeries, type ScopeResult, type SeriesPoint } from '../../shared/calculs';
import { api, errorMessage } from './api';

export type PeriodPreset = 'tout' | '30j' | '90j' | 'mois' | 'mois-prec' | 'annee' | 'annee-prec' | '12m' | 'perso';
export const PERIODS: { value: PeriodPreset; label: string }[] = [
  { value: 'tout', label: 'Tout' },
  { value: 'mois', label: 'Ce mois' },
  { value: 'mois-prec', label: 'Mois précédent' },
  { value: '30j', label: '30 derniers jours' },
  { value: '90j', label: '90 derniers jours' },
  { value: 'annee', label: 'Cette année' },
  { value: 'annee-prec', label: 'Année précédente' },
  { value: '12m', label: '12 derniers mois' },
  { value: 'perso', label: 'Personnalisée…' },
];

export interface Filter {
  account: 'tous' | number;
  preset: PeriodPreset;
  from: string;
  to: string;
}

export function periodRange(f: Filter, today: string): [string | null, string | null] {
  switch (f.preset) {
    case 'tout':
      return [null, null];
    case '30j':
      return [addDays(today, -29), today];
    case '90j':
      return [addDays(today, -89), today];
    case 'mois':
      return [startOfMonth(today), endOfMonth(today)];
    case 'mois-prec': {
      const d = addMonths(startOfMonth(today), -1);
      return [d, endOfMonth(d)];
    }
    case 'annee':
      return [today.slice(0, 4) + '-01-01', today.slice(0, 4) + '-12-31'];
    case 'annee-prec': {
      const y = String(Number(today.slice(0, 4)) - 1);
      return [y + '-01-01', y + '-12-31'];
    }
    case '12m':
      return [addDays(addMonths(today, -12), 1), today];
    case 'perso':
      return [f.from || null, f.to || null];
  }
}

const DEFAULT_PREFS: Preferences = { theme: 'sombre', background: 'normale', maskAmounts: false, lastAccountId: null };
const FILTER_KEY = 'tratim.filtre';

function loadFilter(): Filter {
  const def: Filter = { account: 'tous', preset: 'tout', from: '', to: '' };
  try {
    const raw = localStorage.getItem(FILTER_KEY);
    if (!raw) return def;
    const f = JSON.parse(raw);
    return { ...def, ...f };
  } catch {
    return def;
  }
}

export interface Toast {
  id: number;
  kind: 'succes' | 'erreur' | 'info';
  text: string;
}
export interface ConfirmOptions {
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
}
export interface DayModalState {
  date?: string;
  accountId?: number;
}
export interface TradeModalState {
  trade?: Trade; // modification
  template?: Partial<Trade>; // nouveau trade pré-rempli (duplication, date, compte)
}

interface AppContextValue {
  data: AppData | null;
  meta: Meta | null;
  loadError: string | null;
  reload: () => Promise<void>;
  prefs: Preferences;
  setPrefs: (p: Partial<Preferences>) => void;
  filter: Filter;
  setFilter: (f: Partial<Filter>) => void;
  toasts: Toast[];
  toast: (text: string, kind?: Toast['kind']) => void;
  dismissToast: (id: number) => void;
  confirmState: (ConfirmOptions & { resolve: (v: boolean) => void }) | null;
  confirm: (o: ConfirmOptions) => Promise<boolean>;
  closeConfirm: (v: boolean) => void;
  dayModal: DayModalState | null;
  openDay: (s?: DayModalState) => void;
  closeDay: () => void;
  tradeModal: TradeModalState | null;
  openTrade: (s?: TradeModalState) => void;
  closeTrade: () => void;
}

const Ctx = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AppData | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [prefs, setPrefsState] = useState<Preferences>(DEFAULT_PREFS);
  const [filter, setFilterState] = useState<Filter>(loadFilter);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [confirmState, setConfirmState] = useState<AppContextValue['confirmState']>(null);
  const [dayModal, setDayModal] = useState<DayModalState | null>(null);
  const [tradeModal, setTradeModal] = useState<TradeModalState | null>(null);
  const toastId = useRef(1);

  const toast = useCallback((text: string, kind: Toast['kind'] = 'succes') => {
    const id = toastId.current++;
    setToasts((t) => [...t, { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'erreur' ? 6000 : 3200);
  }, []);
  const dismissToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  const reload = useCallback(async () => {
    try {
      const [d, m] = await Promise.all([api.get<AppData>('/data'), api.get<Meta>('/meta')]);
      setData(d);
      setMeta(m);
      setLoadError(null);
    } catch (e) {
      setLoadError(errorMessage(e));
    }
  }, []);

  useEffect(() => {
    reload();
    api.get<Preferences>('/preferences').then(setPrefsState).catch(() => undefined);
  }, [reload]);

  useEffect(() => {
    document.documentElement.dataset.theme = prefs.theme;
  }, [prefs.theme]);

  const setPrefs = useCallback(
    (p: Partial<Preferences>) => {
      setPrefsState((cur) => {
        const next = { ...cur, ...p };
        api.put('/preferences', next).catch((e) => toast(errorMessage(e), 'erreur'));
        return next;
      });
    },
    [toast],
  );

  const setFilter = useCallback((f: Partial<Filter>) => {
    setFilterState((cur) => {
      const next = { ...cur, ...f };
      try {
        localStorage.setItem(FILTER_KEY, JSON.stringify(next));
      } catch {
        /* stockage indisponible : le filtre restera valable pour la session */
      }
      return next;
    });
  }, []);

  // si le compte filtré n'existe plus (suppression, passage en démo), revenir à « tous »
  useEffect(() => {
    if (data && filter.account !== 'tous' && !data.accounts.some((a) => a.id === filter.account)) setFilter({ account: 'tous' });
  }, [data, filter.account, setFilter]);

  const confirm = useCallback((o: ConfirmOptions) => new Promise<boolean>((resolve) => setConfirmState({ ...o, resolve })), []);
  const closeConfirm = useCallback(
    (v: boolean) => {
      setConfirmState((s) => {
        s?.resolve(v);
        return null;
      });
    },
    [],
  );

  const value: AppContextValue = {
    data, meta, loadError, reload, prefs, setPrefs, filter, setFilter, toasts, toast, dismissToast,
    confirmState, confirm, closeConfirm,
    dayModal, openDay: (s = {}) => setDayModal(s), closeDay: () => setDayModal(null),
    tradeModal, openTrade: (s = {}) => setTradeModal(s), closeTrade: () => setTradeModal(null),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppContextValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp hors AppProvider');
  return v;
}

export interface ScopeView {
  res: ScopeResult;
  series: SeriesPoint[];
  from: string | null;
  to: string | null;
  today: string;
}

/** Périmètre courant (compte + période) avec la série recalculée. */
export function useScope(): ScopeView | null {
  const { data, filter } = useApp();
  return useMemo(() => {
    if (!data) return null;
    const ids = filter.account === 'tous' ? 'tous' : [filter.account];
    const res = buildScope(data, ids, data.refCurrency, data.fxRates);
    const series = res.ok ? buildSeries(res.scope) : [];
    const today = todayLocal();
    const [from, to] = periodRange(filter, today);
    return { res, series, from, to, today };
  }, [data, filter]);
}

/** Compte par défaut pour une nouvelle saisie. */
export function useDefaultAccountId(): number | null {
  const { data, filter, prefs } = useApp();
  if (!data) return null;
  const active = data.accounts.filter((a) => !a.archived);
  if (filter.account !== 'tous' && active.some((a) => a.id === filter.account)) return filter.account;
  if (prefs.lastAccountId && active.some((a) => a.id === prefs.lastAccountId)) return prefs.lastAccountId;
  return active[0]?.id ?? null;
}
