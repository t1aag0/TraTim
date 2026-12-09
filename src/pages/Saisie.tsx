import { useMemo } from 'react';
import { Keyboard, PenLine, History } from 'lucide-react';
import { effectiveDays } from '../../shared/calculs';
import { useApp } from '../lib/store';
import { fmtDateJour, MOOD_EMOJI } from '../lib/format';
import { Card, Money } from '../components/ui';
import { Onboarding, PageTitle } from '../components/common';
import { DayForm } from '../features/DayForm';

export default function Saisie() {
  const { data, openDay } = useApp();
  const recent = useMemo(
    () => (data ? effectiveDays(data.days, data.trades).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 10) : []),
    [data],
  );
  if (!data) return null;
  if (!data.accounts.length) return <Onboarding />;
  const acc = (id: number) => data.accounts.find((a) => a.id === id);

  return (
    <div className="flex flex-col gap-4">
      <PageTitle title="Saisie rapide" subtitle="Enregistrez votre journée en quelques secondes, entièrement au clavier." />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Card title="Ma journée" icon={<PenLine size={16} />}>
          <DayForm />
        </Card>
        <div className="flex flex-col gap-4">
          <Card title="Raccourcis clavier" icon={<Keyboard size={16} />} delay={1}>
            <ul className="space-y-1.5 text-sm text-doux">
              <li><kbd className="rounded border border-bord px-1">N</kbd> ouvre la saisie depuis n’importe quel écran</li>
              <li><kbd className="rounded border border-bord px-1">Tab</kbd> passe au champ suivant</li>
              <li><kbd className="rounded border border-bord px-1">1</kbd>…<kbd className="rounded border border-bord px-1">5</kbd> notent l’humeur et la discipline</li>
              <li><kbd className="rounded border border-bord px-1">Entrée</kbd> enregistre (dans une note : <kbd className="rounded border border-bord px-1">Ctrl</kbd>+<kbd className="rounded border border-bord px-1">Entrée</kbd>)</li>
              <li><kbd className="rounded border border-bord px-1">Échap</kbd> ferme une fenêtre</li>
            </ul>
            <p className="mt-3 text-xs text-doux">
              Montants : « 125,50 », « -80 » ou « 1 234,5 ». Le résultat net s’entend toujours après frais.
            </p>
          </Card>
          <Card title="Dernières saisies" icon={<History size={16} />} delay={2}>
            <ul className="divide-y divide-bord/40 text-sm">
              {recent.map((d) => {
                const a = acc(d.accountId);
                return (
                  <li key={`${d.accountId}-${d.date}`}>
                    <button
                      type="button"
                      onClick={() => openDay({ date: d.date, accountId: d.accountId })}
                      className="focus-anneau flex w-full items-center justify-between gap-2 rounded px-1 py-2 text-left transition hover:bg-bord/20"
                    >
                      <span className="min-w-0">
                        <span className="block">{fmtDateJour(d.date)} {d.record?.mood ? MOOD_EMOJI[d.record.mood - 1] : ''}</span>
                        <span className="block truncate text-xs text-doux">{a?.name}</span>
                      </span>
                      <Money cents={d.netCents} currency={a?.currency ?? 'EUR'} sign colored className="font-medium" />
                    </button>
                  </li>
                );
              })}
              {!recent.length && <li className="py-2 text-doux">Aucune saisie pour l’instant.</li>}
            </ul>
          </Card>
        </div>
      </div>
    </div>
  );
}
