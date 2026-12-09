import { useMemo } from 'react';
import { effectiveDays, goalStatus, type GoalStatus } from '../../shared/calculs';
import { todayLocal } from '../../shared/dates';
import type { Account, Goal } from '../../shared/types';
import { useApp } from './store';

export interface AccountGoalView {
  account: Account;
  goal: Goal | undefined;
  status: GoalStatus;
}

export interface LimitAlert {
  account: Account;
  kind: 'jour' | 'total';
  level: 'attention' | 'depasse';
  used: number;
}

/** Objectifs et limites des comptes du filtre courant (dans la devise de chaque compte). */
export function useGoalViews(): AccountGoalView[] {
  const { data, filter } = useApp();
  return useMemo(() => {
    if (!data) return [];
    const today = todayLocal();
    const eff = effectiveDays(data.days, data.trades);
    return data.accounts
      .filter((a) => (filter.account === 'tous' ? !a.archived : a.id === filter.account))
      .map((account) => {
        const goal = data.goals.find((g) => g.accountId === account.id);
        return { account, goal, status: goalStatus(goal, eff, today) };
      });
  }, [data, filter.account]);
}

export function useAlerts(): LimitAlert[] {
  const views = useGoalViews();
  return useMemo(() => {
    const out: LimitAlert[] = [];
    for (const v of views) {
      if (v.status.dailyLevel !== 'ok') out.push({ account: v.account, kind: 'jour', level: v.status.dailyLevel, used: v.status.dailyLossUsed ?? 0 });
      if (v.status.totalLevel !== 'ok') out.push({ account: v.account, kind: 'total', level: v.status.totalLevel, used: v.status.totalLossUsed ?? 0 });
    }
    return out;
  }, [views]);
}
