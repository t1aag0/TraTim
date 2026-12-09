// Composants d'interface réutilisables.
import {
  useEffect, useId, useLayoutEffect, useRef, useState,
  type ButtonHTMLAttributes, type KeyboardEvent, type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, animate, motion, useReducedMotion } from 'framer-motion';
import { AlertTriangle, Info, X } from 'lucide-react';
import { useApp } from '../lib/store';
import { fmtMoney, fmtPct, signClass } from '../lib/format';

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ');
}

// ---------------------------------------------------------------------------
export function Card({
  title, icon, info, actions, children, className, delay = 0, hover = false, padded = true,
}: {
  title?: ReactNode; icon?: ReactNode; info?: string; actions?: ReactNode; children?: ReactNode;
  className?: string; delay?: number; hover?: boolean; padded?: boolean;
}) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: Math.min(delay, 8) * 0.04, ease: 'easeOut' }}
      className={cx('verre rounded-xl2', hover && 'verre-survol', padded && 'p-4 sm:p-5', className)}
    >
      {(title || actions) && (
        <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-texte">
            {icon && <span className="text-accent">{icon}</span>}
            {title}
            {info && <InfoTip text={info} />}
          </h2>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      {children}
    </motion.section>
  );
}

// ---------------------------------------------------------------------------
type Variant = 'primaire' | 'secondaire' | 'fantome' | 'danger';
export function Button({
  variant = 'secondaire', icon, children, className, size = 'md', ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; icon?: ReactNode; size?: 'sm' | 'md' }) {
  const styles: Record<Variant, string> = {
    primaire: 'bg-accent text-white hover:brightness-110 shadow-lg shadow-accent/25',
    secondaire: 'bg-champ/70 text-texte border border-bord/70 hover:border-accent/60',
    fantome: 'text-doux hover:text-texte hover:bg-bord/30',
    danger: 'bg-neg/90 text-white hover:bg-neg',
  };
  return (
    <motion.button
      whileTap={rest.disabled ? undefined : { scale: 0.97 }}
      transition={{ duration: 0.15 }}
      className={cx(
        'focus-anneau inline-flex select-none items-center justify-center gap-2 rounded-lg font-medium transition disabled:cursor-not-allowed disabled:opacity-50',
        size === 'sm' ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-sm',
        styles[variant],
        className,
      )}
      {...(rest as object)}
    >
      {icon}
      {children}
    </motion.button>
  );
}

export function IconButton({ label, icon, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; icon: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx('focus-anneau rounded-lg p-2 text-doux transition hover:bg-bord/30 hover:text-texte disabled:opacity-40', className)}
      {...rest}
    >
      {icon}
    </button>
  );
}

// ---------------------------------------------------------------------------
export function Field({ label, error, hint, children, htmlFor, className }: {
  label: ReactNode; error?: string | null; hint?: ReactNode; children: ReactNode; htmlFor?: string; className?: string;
}) {
  return (
    <div className={cx('flex flex-col gap-1', className)}>
      <label htmlFor={htmlFor} className="text-xs font-medium text-doux">
        {label}
      </label>
      {children}
      {error ? (
        <p role="alert" className="text-xs text-neg">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-doux/80">{hint}</p>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
export function Segmented<T extends string | number | boolean | null>({
  options, value, onChange, ariaLabel, size = 'md',
}: {
  options: { value: T; label: ReactNode; title?: string }[];
  value: T;
  onChange: (v: T) => void;
  ariaLabel: string;
  size?: 'sm' | 'md';
}) {
  const id = useId();
  return (
    <div role="radiogroup" aria-label={ariaLabel} className="inline-flex w-fit flex-wrap self-start rounded-lg border border-bord/70 bg-champ/70 p-0.5">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={active}
            title={o.title}
            onClick={() => onChange(o.value)}
            className={cx(
              'focus-anneau relative rounded-md font-medium transition',
              size === 'sm' ? 'px-2 py-1 text-xs' : 'px-3 py-1.5 text-sm',
              active ? 'text-white' : 'text-doux hover:text-texte',
            )}
          >
            {active && (
              <motion.span layoutId={`seg-${id}`} className="absolute inset-0 rounded-md bg-accent" transition={{ duration: 0.2 }} />
            )}
            <span className="relative">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Note de 1 à 5 utilisable au clavier : touches 1 à 5, flèches, Suppr pour effacer. */
export function ScoreInput({ value, onChange, label, labels, id }: {
  value: number | null; onChange: (v: number | null) => void; label: string; labels?: string[]; id?: string;
}) {
  const onKey = (e: KeyboardEvent) => {
    if (/^[1-5]$/.test(e.key)) {
      onChange(Number(e.key));
      e.preventDefault();
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      onChange(Math.min(5, (value ?? 0) + 1));
      e.preventDefault();
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      onChange(Math.max(1, (value ?? 2) - 1));
      e.preventDefault();
    } else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') {
      onChange(null);
      e.preventDefault();
    } else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
      // Entrée enregistre le formulaire, comme dans un champ texte
      e.preventDefault();
      (e.currentTarget as HTMLElement).closest('form')?.requestSubmit();
    }
  };
  return (
    <div
      id={id}
      role="radiogroup"
      aria-label={`${label} (touches 1 à 5)`}
      tabIndex={0}
      onKeyDown={onKey}
      className="focus-anneau inline-flex w-fit gap-1 self-start rounded-lg"
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          tabIndex={-1}
          role="radio"
          aria-checked={value === n}
          title={labels ? `${n} — ${labels[n - 1]}` : String(n)}
          onClick={() => onChange(value === n ? null : n)}
          className={cx(
            'h-9 min-w-9 rounded-lg border px-2 text-sm font-semibold transition',
            value === n ? 'border-accent bg-accent text-white' : 'border-bord/70 bg-champ/70 text-doux hover:border-accent/60 hover:text-texte',
          )}
        >
          {n}
        </button>
      ))}
    </div>
  );
}

export function Chip({ active, color, children, onClick }: { active: boolean; color?: string; children: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cx(
        'focus-anneau inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition',
        active ? 'border-accent bg-accent/20 text-texte' : 'border-bord/70 text-doux hover:text-texte',
      )}
    >
      {color && <span className="h-2 w-2 rounded-full" style={{ background: color }} />}
      {children}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Pile des fenêtres ouvertes : Échap ne ferme que celle du dessus.
const modalStack: number[] = [];
let modalSeq = 0;
export const anyModalOpen = () => modalStack.length > 0;

export function Modal({ open, onClose, title, children, width = 'max-w-lg' }: {
  open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; width?: string;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const myId = ++modalSeq;
    modalStack.push(myId);
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape' && modalStack[modalStack.length - 1] === myId) {
        e.stopPropagation();
        closeRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    // focus sur le premier champ marqué autofocus, sinon sur le panneau
    requestAnimationFrame(() => {
      const target = panel.current?.querySelector<HTMLElement>('[data-autofocus]') ?? panel.current;
      target?.focus();
    });
    return () => {
      window.removeEventListener('keydown', onKey);
      modalStack.splice(modalStack.indexOf(myId), 1);
      prev?.focus?.();
    };
  }, [open]);
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-3 pt-[6vh] backdrop-blur-sm sm:p-6 sm:pt-[8vh]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-label={typeof title === 'string' ? title : undefined}
            tabIndex={-1}
            initial={{ opacity: 0, y: 14, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className={cx('verre w-full rounded-xl2 p-4 outline-none sm:p-6', width)}
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <h2 className="text-base font-semibold">{title}</h2>
              <IconButton label="Fermer (Échap)" icon={<X size={18} />} onClick={onClose} className="-m-1" />
            </div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

// ---------------------------------------------------------------------------
/** Infobulle expliquant une formule ; s'ouvre au survol et au focus clavier. */
export function InfoTip({ text }: { text: string }) {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const ref = useRef<HTMLButtonElement>(null);
  const show = () => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const w = 288;
    setPos({ top: r.bottom + 8, left: Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2)) });
  };
  useLayoutEffect(() => {
    if (!pos) return;
    const hide = () => setPos(null);
    window.addEventListener('scroll', hide, true);
    return () => window.removeEventListener('scroll', hide, true);
  }, [pos]);
  return (
    <>
      <button
        ref={ref}
        type="button"
        aria-label={`Explication : ${text}`}
        onMouseEnter={show}
        onMouseLeave={() => setPos(null)}
        onFocus={show}
        onBlur={() => setPos(null)}
        onClick={(e) => {
          e.stopPropagation();
          if (pos) setPos(null);
          else show();
        }}
        className="focus-anneau inline-flex rounded-full text-doux/70 transition hover:text-accent"
      >
        <Info size={14} />
      </button>
      {pos &&
        createPortal(
          <motion.div
            role="tooltip"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.15 }}
            style={{ top: pos.top, left: pos.left, width: 288 }}
            className="pointer-events-none fixed z-[70] whitespace-pre-line rounded-lg border border-bord/70 bg-carte p-3 text-xs font-normal leading-relaxed text-texte shadow-xl"
          >
            {text}
          </motion.div>,
          document.body,
        )}
    </>
  );
}

export function SampleBadge({ n, min, unit }: { n: number; min: number; unit: 'trades' | 'jours' }) {
  const small = n < min;
  return (
    <span
      title={small ? `Échantillon trop petit : moins de ${min} ${unit}. Le chiffre peut être trompeur.` : `Calculé sur ${n} ${unit}.`}
      className={cx(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium',
        small ? 'bg-alerte/15 text-alerte' : 'bg-bord/30 text-doux',
      )}
    >
      {small && <AlertTriangle size={11} />}
      {n} {n === 1 ? unit.replace(/s$/, '') : unit}
      {small && n > 0 && ' · faible'}
    </span>
  );
}

// ---------------------------------------------------------------------------
export function AnimatedNumber({ value, format }: { value: number; format: (v: number) => string }) {
  const reduce = useReducedMotion();
  const [display, setDisplay] = useState(reduce ? value : 0);
  const prev = useRef(reduce ? value : 0);
  useEffect(() => {
    if (reduce) {
      setDisplay(value);
      prev.current = value;
      return;
    }
    const ctrl = animate(prev.current, value, { duration: 0.4, ease: 'easeOut', onUpdate: (v) => setDisplay(v) });
    prev.current = value;
    return () => ctrl.stop();
  }, [value, reduce]);
  return <span className="chiffres">{format(display)}</span>;
}

export function Money({ cents, currency, sign = false, colored = false, animated = false, className }: {
  cents: number | null | undefined; currency: string; sign?: boolean; colored?: boolean; animated?: boolean; className?: string;
}) {
  const { prefs } = useApp();
  const masked = prefs.maskAmounts;
  const cls = cx('chiffres whitespace-nowrap', colored && !masked && signClass(cents), className);
  if (animated && cents != null && !masked)
    return (
      <span className={cls}>
        <AnimatedNumber value={cents} format={(v) => fmtMoney(Math.round(v), currency, { sign })} />
      </span>
    );
  return <span className={cls}>{fmtMoney(cents, currency, { sign, masked })}</span>;
}

export function Pct({ value, sign = true, colored = true, className }: { value: number | null | undefined; sign?: boolean; colored?: boolean; className?: string }) {
  return <span className={cx('chiffres whitespace-nowrap', colored && signClass(value), className)}>{fmtPct(value, { sign })}</span>;
}

export function EmptyState({ icon, title, text, action }: { icon?: ReactNode; title: string; text?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-10 text-center">
      {icon && <div className="mb-1 text-doux/60">{icon}</div>}
      <p className="font-medium">{title}</p>
      {text && <p className="max-w-md text-sm text-doux">{text}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function Stat({ label, info, children, sub, badge, delay = 0 }: {
  label: string; info?: string; children: ReactNode; sub?: ReactNode; badge?: ReactNode; delay?: number;
}) {
  return (
    <Card delay={delay} hover className="flex min-w-0 flex-col gap-1">
      <div className="flex items-center gap-1.5 text-xs font-medium text-doux">
        <span className="truncate">{label}</span>
        {info && <InfoTip text={info} />}
      </div>
      <div className="truncate text-lg font-semibold tracking-tight sm:text-xl 2xl:text-2xl">{children}</div>
      {(sub || badge) && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-doux">
          {sub}
          {badge}
        </div>
      )}
    </Card>
  );
}

export function ProgressBar({ value, level, label }: { value: number | null; level?: 'ok' | 'attention' | 'depasse' | 'objectif'; label: string }) {
  const v = Math.max(0, Math.min(1, value ?? 0));
  const color = level === 'depasse' ? 'bg-neg' : level === 'attention' ? 'bg-alerte' : level === 'objectif' ? 'bg-pos' : 'bg-accent';
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)} className="h-2.5 w-full overflow-hidden rounded-full bg-bord/40">
      <motion.div className={cx('h-full rounded-full', color)} initial={{ width: 0 }} animate={{ width: `${v * 100}%` }} transition={{ duration: 0.4, ease: 'easeOut' }} />
    </div>
  );
}
