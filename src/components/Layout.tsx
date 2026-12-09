// Structure de l'application : navigation, barre de filtres, transitions, fenêtres globales.
import { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate, useOutlet } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeftRight, BarChart3, Bell, CalendarDays, CandlestickChart, Eye, EyeOff, FlaskConical, LayoutDashboard,
  Menu, Moon, NotebookPen, PenLine, Plus, Settings, Sun, Target, X,
} from 'lucide-react';
import { useApp } from '../lib/store';
import { PERIODS, type PeriodPreset } from '../lib/store';
import { useAlerts } from '../lib/alerts';
import { fmtPct } from '../lib/format';
import { Aurora } from './Aurora';
import { Button, IconButton, Modal, anyModalOpen, cx } from './ui';
import { DayForm } from '../features/DayForm';
import { TradeForm } from '../features/TradeForm';

const NAV = [
  { to: '/', label: 'Tableau de bord', icon: LayoutDashboard },
  { to: '/saisie', label: 'Saisie rapide', icon: PenLine },
  { to: '/calendrier', label: 'Calendrier', icon: CalendarDays },
  { to: '/trades', label: 'Trades', icon: CandlestickChart },
  { to: '/analyses', label: 'Analyses', icon: BarChart3 },
  { to: '/objectifs', label: 'Objectifs et limites', icon: Target },
  { to: '/bilans', label: 'Bilans', icon: NotebookPen },
  { to: '/mouvements', label: 'Dépôts et retraits', icon: ArrowLeftRight },
  { to: '/reglages', label: 'Réglages', icon: Settings },
];
const USES_PERIOD = ['/', '/trades', '/analyses', '/mouvements'];
const USES_ACCOUNT = ['/', '/calendrier', '/trades', '/analyses', '/objectifs', '/bilans', '/mouvements'];

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { meta } = useApp();
  return (
    <nav aria-label="Navigation principale" className="flex h-full flex-col gap-1 p-3">
      <div className="mb-4 flex items-center gap-2.5 px-2 pt-1">
        <img src="/icone.svg" alt="" className="h-8 w-8" />
        <div>
          <div className="text-base font-semibold leading-tight">TraTim</div>
          <div className="text-[11px] text-doux">Journal de trading</div>
        </div>
      </div>
      {NAV.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          end={to === '/'}
          onClick={onNavigate}
          className={({ isActive }) =>
            cx(
              'focus-anneau relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition',
              isActive ? 'text-texte' : 'text-doux hover:bg-bord/25 hover:text-texte',
            )
          }
        >
          {({ isActive }) => (
            <>
              {isActive && <motion.span layoutId="nav-actif" className="absolute inset-0 rounded-lg bg-accent/20 ring-1 ring-accent/40" transition={{ duration: 0.25 }} />}
              <Icon size={18} className="relative" />
              <span className="relative">{label}</span>
            </>
          )}
        </NavLink>
      ))}
      <div className="mt-auto px-2 pt-4 text-[11px] text-doux/80">
        {meta?.mode === 'demo' ? (
          <span className="inline-flex items-center gap-1 text-alerte">
            <FlaskConical size={12} /> Données de démonstration
          </span>
        ) : (
          <>Données locales · v{meta?.version ?? ''}</>
        )}
        <div className="mt-1">Raccourci : <kbd className="rounded border border-bord px-1">N</kbd> nouvelle journée</div>
      </div>
    </nav>
  );
}

function FilterBar() {
  const { data, filter, setFilter } = useApp();
  const { pathname } = useLocation();
  const usesPeriod = USES_PERIOD.includes(pathname);
  const usesAccount = USES_ACCOUNT.includes(pathname);
  if (!data) return null;
  const accounts = data.accounts.filter((a) => !a.archived || a.id === filter.account);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {usesAccount && (
        <select
          aria-label="Compte"
          className="champ w-auto max-w-[14rem] py-1.5"
          value={filter.account}
          onChange={(e) => setFilter({ account: e.target.value === 'tous' ? 'tous' : Number(e.target.value) })}
        >
          <option value="tous">Tous les comptes</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      )}
      {usesPeriod && (
        <>
          <select aria-label="Période" className="champ w-auto py-1.5" value={filter.preset} onChange={(e) => setFilter({ preset: e.target.value as PeriodPreset })}>
            {PERIODS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
          {filter.preset === 'perso' && (
            <span className="flex items-center gap-1 text-xs text-doux">
              du
              <input type="date" aria-label="Début de période" className="champ w-auto py-1" value={filter.from} onChange={(e) => setFilter({ from: e.target.value })} />
              au
              <input type="date" aria-label="Fin de période" className="champ w-auto py-1" value={filter.to} onChange={(e) => setFilter({ to: e.target.value })} />
            </span>
          )}
        </>
      )}
    </div>
  );
}

function AlertsBell() {
  const alerts = useAlerts();
  const navigate = useNavigate();
  if (!alerts.length) return null;
  const worst = alerts.some((a) => a.level === 'depasse') ? 'depasse' : 'attention';
  const title = alerts
    .map((a) => `${a.account.name} : ${a.kind === 'jour' ? 'perte du jour' : 'perte totale'} à ${fmtPct(a.used, { decimals: 0 })} de la limite`)
    .join('\n');
  return (
    <button
      type="button"
      onClick={() => navigate('/objectifs')}
      title={title}
      aria-label={`Alertes de limites : ${alerts.length}. ${title}`}
      className={cx('focus-anneau relative rounded-lg p-2 transition hover:bg-bord/30', worst === 'depasse' ? 'text-neg' : 'text-alerte')}
    >
      <motion.span animate={{ rotate: [0, -12, 12, -6, 0] }} transition={{ duration: 0.6, repeat: 2, repeatDelay: 4 }} className="inline-flex">
        <Bell size={18} />
      </motion.span>
      <span className={cx('absolute -right-0.5 -top-0.5 rounded-full px-1 text-[10px] font-bold text-white', worst === 'depasse' ? 'bg-neg' : 'bg-alerte')}>{alerts.length}</span>
    </button>
  );
}

function Toasts() {
  const { toasts, dismissToast } = useApp();
  return (
    <div aria-live="polite" className="pointer-events-none fixed bottom-4 right-4 z-[80] flex w-[min(92vw,380px)] flex-col gap-2">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, x: 40 }}
            transition={{ duration: 0.22 }}
            className={cx(
              'verre pointer-events-auto flex items-start gap-2 rounded-xl px-3 py-2.5 text-sm',
              t.kind === 'succes' && 'border-pos/50',
              t.kind === 'erreur' && 'border-neg/60',
            )}
            role={t.kind === 'erreur' ? 'alert' : 'status'}
          >
            <span className={cx('mt-1 h-2 w-2 shrink-0 rounded-full', t.kind === 'succes' ? 'bg-pos' : t.kind === 'erreur' ? 'bg-neg' : 'bg-accent')} />
            <span className="flex-1">{t.text}</span>
            <button type="button" aria-label="Fermer" className="text-doux hover:text-texte" onClick={() => dismissToast(t.id)}>
              <X size={14} />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

function ConfirmDialog() {
  const { confirmState, closeConfirm } = useApp();
  return (
    <Modal open={!!confirmState} onClose={() => closeConfirm(false)} title={confirmState?.title ?? ''} width="max-w-md">
      <div className="text-sm text-doux">{confirmState?.message}</div>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="fantome" onClick={() => closeConfirm(false)}>
          Annuler
        </Button>
        <Button data-autofocus="" variant={confirmState?.danger ? 'danger' : 'primaire'} onClick={() => closeConfirm(true)}>
          {confirmState?.confirmLabel ?? 'Confirmer'}
        </Button>
      </div>
    </Modal>
  );
}

export function Layout() {
  const { prefs, setPrefs, meta, loadError, data, dayModal, openDay, closeDay, tradeModal, closeTrade, reload } = useApp();
  const location = useLocation();
  const outlet = useOutlet();
  const [menuOpen, setMenuOpen] = useState(false);

  // raccourci global « N » : nouvelle journée
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName);
      if (typing || e.ctrlKey || e.metaKey || e.altKey || anyModalOpen()) return;
      if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        openDay();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openDay]);

  useEffect(() => setMenuOpen(false), [location.pathname]);

  return (
    <div className="min-h-screen">
      <Aurora theme={prefs.theme} level={prefs.background} />
      <a href="#contenu" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-[90] focus:rounded focus:bg-carte focus:p-2">
        Aller au contenu
      </a>
      <aside className="verre fixed inset-y-3 left-3 z-30 hidden w-60 rounded-xl2 lg:block">
        <Sidebar />
      </aside>
      <AnimatePresence>
        {menuOpen && (
          <>
            <motion.div className="fixed inset-0 z-40 bg-black/40 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMenuOpen(false)} />
            <motion.aside
              className="verre fixed inset-y-0 left-0 z-50 w-64 rounded-r-xl2 lg:hidden"
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ duration: 0.22, ease: 'easeOut' }}
            >
              <Sidebar onNavigate={() => setMenuOpen(false)} />
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <div className="lg:pl-[16.5rem]">
        <header className="sticky top-0 z-20 px-3 pt-3 sm:px-4">
          <div className="verre flex flex-wrap items-center gap-2 rounded-xl2 px-3 py-2">
            <IconButton className="lg:hidden" label="Menu" icon={<Menu size={20} />} onClick={() => setMenuOpen(true)} />
            <FilterBar />
            <div className="ml-auto flex items-center gap-1">
              {meta?.mode === 'demo' && (
                <span className="mr-1 hidden items-center gap-1 rounded-full bg-alerte/15 px-2 py-1 text-xs font-medium text-alerte sm:inline-flex">
                  <FlaskConical size={12} /> Démo
                </span>
              )}
              <AlertsBell />
              <IconButton
                label={prefs.maskAmounts ? 'Afficher les montants' : 'Masquer les montants'}
                icon={prefs.maskAmounts ? <EyeOff size={18} /> : <Eye size={18} />}
                onClick={() => setPrefs({ maskAmounts: !prefs.maskAmounts })}
                aria-pressed={prefs.maskAmounts}
              />
              <IconButton
                label={prefs.theme === 'sombre' ? 'Passer au thème clair' : 'Passer au thème sombre'}
                icon={prefs.theme === 'sombre' ? <Sun size={18} /> : <Moon size={18} />}
                onClick={() => setPrefs({ theme: prefs.theme === 'sombre' ? 'clair' : 'sombre' })}
              />
              <Button variant="primaire" size="sm" icon={<Plus size={16} />} onClick={() => openDay()} title="Nouvelle journée (N)" disabled={!data?.accounts.length}>
                <span className="hidden sm:inline">Journée</span>
                <kbd className="hidden rounded bg-white/20 px-1 text-[10px] sm:inline">N</kbd>
              </Button>
            </div>
          </div>
        </header>

        <main id="contenu" className="mx-auto max-w-[1400px] px-3 pb-16 pt-4 sm:px-4">
          {loadError ? (
            <div className="verre mx-auto mt-10 max-w-lg rounded-xl2 p-6 text-center">
              <p className="font-medium text-neg">{loadError}</p>
              <Button className="mt-4" onClick={() => reload()}>
                Réessayer
              </Button>
            </div>
          ) : !data ? (
            <div className="mt-20 text-center text-sm text-doux">Chargement…</div>
          ) : (
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={location.pathname}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: 'easeOut' }}
              >
                {outlet}
              </motion.div>
            </AnimatePresence>
          )}
        </main>
      </div>

      <Modal open={!!dayModal} onClose={closeDay} title={dayModal?.date ? 'Journée' : 'Saisie rapide'} width="max-w-2xl">
        {dayModal && <DayForm initialDate={dayModal.date} initialAccountId={dayModal.accountId} onDone={closeDay} />}
      </Modal>
      <Modal open={!!tradeModal} onClose={closeTrade} title={tradeModal?.trade ? 'Modifier le trade' : 'Nouveau trade'} width="max-w-3xl">
        {tradeModal && <TradeForm key={tradeModal.trade?.id ?? 'nouveau'} state={tradeModal} onDone={closeTrade} />}
      </Modal>
      <ConfirmDialog />
      <Toasts />
    </div>
  );
}
