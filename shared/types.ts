// Types partagés entre le serveur et l'interface.
// Tous les montants sont des entiers en centimes de la devise du compte.

export type AccountType = 'reel' | 'demo' | 'prop';
export type Side = 'long' | 'short';
export type MovementKind = 'depot' | 'retrait';
export type ReviewType = 'semaine' | 'mois';

export interface Account {
  id: number;
  name: string;
  broker: string;
  type: AccountType;
  currency: string;
  initialCapitalCents: number;
  archived: boolean;
}

export interface DayRecord {
  id: number;
  accountId: number;
  date: string; // AAAA-MM-JJ
  manualNetCents: number | null; // résultat net (après frais) saisi à la main
  manualFeesCents: number | null;
  manualTradeCount: number | null;
  note: string;
  mood: number | null; // 1 à 5
  discipline: number | null; // 1 à 5
  planRespected: boolean | null;
}

export interface Movement {
  id: number;
  accountId: number;
  date: string;
  kind: MovementKind;
  amountCents: number; // toujours > 0
  comment: string;
}

export interface Attachment {
  id: number;
  tradeId: number;
  fileName: string;
  originalName: string;
}

export interface Trade {
  id: number;
  accountId: number;
  date: string;
  entryTime: string | null; // HH:MM
  exitTime: string | null;
  asset: string;
  side: Side;
  entryPrice: number | null;
  exitPrice: number | null;
  size: number | null;
  stopPrice: number | null;
  targetPrice: number | null;
  grossCents: number; // résultat brut (avant frais)
  feesCents: number;
  manualR: number | null;
  strategyId: number | null;
  tagIds: number[];
  errorIds: number[];
  comment: string;
  attachments: Attachment[];
}

export interface ListItem {
  id: number;
  name: string;
  color: string;
  archived: boolean;
}

export interface Goal {
  accountId: number;
  monthlyTargetCents: number | null;
  dailyMaxLossCents: number | null;
  totalMaxLossCents: number | null;
}

export interface Review {
  id: number;
  scope: string; // 'tous' ou identifiant du compte
  periodType: ReviewType;
  periodStart: string;
  worked: string;
  notWorked: string;
  nextGoal: string;
}

export interface FxRate {
  currency: string;
  rate: number; // 1 unité de la devise = `rate` unités de la devise de référence
}

export interface AppData {
  accounts: Account[];
  days: DayRecord[];
  movements: Movement[];
  trades: Trade[];
  strategies: ListItem[];
  tags: ListItem[];
  errorTypes: ListItem[];
  goals: Goal[];
  reviews: Review[];
  fxRates: FxRate[];
  refCurrency: string;
}

export interface Preferences {
  theme: 'sombre' | 'clair';
  background: 'normale' | 'discrete' | 'desactivee';
  maskAmounts: boolean;
  lastAccountId: number | null;
}

export interface Meta {
  mode: 'reel' | 'demo';
  demoExists: boolean;
  version: string;
}

export interface BackupInfo {
  name: string;
  date: string;
  kind: 'auto' | 'manuelle' | 'avant-restauration';
  sizeBytes: number;
  captures: number;
}
