// Schémas de validation (zod) partagés : mêmes règles côté interface et serveur.
import { z } from 'zod';
import { isIsoDate } from './dates';

const date = z.string({ required_error: 'La date est obligatoire.' }).refine(isIsoDate, 'Date invalide (format attendu : AAAA-MM-JJ).');
const cents = z.number({ invalid_type_error: 'Montant invalide.' }).int('Montant invalide (centimes entiers attendus).').safe('Montant trop grand.');
const optCents = cents.nullable();
const score = z.number().int().min(1, 'Valeur entre 1 et 5.').max(5, 'Valeur entre 1 et 5.').nullable();
const time = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Heure invalide (format HH:MM).')
  .nullable();
const price = z.number().finite('Nombre invalide.').nullable();
const text = (max: number) => z.string().max(max, `Texte trop long (${max} caractères maximum).`);

export const accountSchema = z.object({
  name: text(80).trim().min(1, 'Le nom du compte est obligatoire.'),
  broker: text(80).trim().default(''),
  type: z.enum(['reel', 'demo', 'prop'], { errorMap: () => ({ message: 'Type de compte invalide.' }) }),
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, 'Devise invalide (3 lettres, ex. EUR).'),
  initialCapitalCents: cents.min(0, 'Le capital initial ne peut pas être négatif.'),
  archived: z.boolean().default(false),
});

export const dayInputSchema = z.object({
  accountId: z.number().int().positive('Choisissez un compte.'),
  date,
  manualNetCents: optCents,
  manualFeesCents: cents.min(0, 'Les frais ne peuvent pas être négatifs.').nullable(),
  manualTradeCount: z.number().int().min(0, 'Nombre de trades invalide.').max(10000).nullable(),
  note: text(5000).default(''),
  mood: score,
  discipline: score,
  planRespected: z.boolean().nullable(),
});

export const movementSchema = z.object({
  accountId: z.number().int().positive('Choisissez un compte.'),
  date,
  kind: z.enum(['depot', 'retrait'], { errorMap: () => ({ message: 'Type de mouvement invalide.' }) }),
  amountCents: cents.positive('Le montant doit être supérieur à zéro.'),
  comment: text(500).default(''),
});

export const tradeSchema = z.object({
  accountId: z.number().int().positive('Choisissez un compte.'),
  date,
  entryTime: time,
  exitTime: time,
  asset: text(40).trim().min(1, "L'actif est obligatoire."),
  side: z.enum(['long', 'short'], { errorMap: () => ({ message: 'Sens invalide (long ou short).' }) }),
  entryPrice: price,
  exitPrice: price,
  size: z.number().finite().positive('La taille doit être positive.').nullable(),
  stopPrice: price,
  targetPrice: price,
  grossCents: cents,
  feesCents: cents.min(0, 'Les frais ne peuvent pas être négatifs.'),
  manualR: z.number().finite('R invalide.').nullable(),
  strategyId: z.number().int().positive().nullable(),
  tagIds: z.array(z.number().int().positive()).default([]),
  errorIds: z.array(z.number().int().positive()).default([]),
  comment: text(5000).default(''),
});

export const listItemSchema = z.object({
  name: text(60).trim().min(1, 'Le nom est obligatoire.'),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Couleur invalide.').default('#7c5cff'),
  archived: z.boolean().default(false),
});

export const goalSchema = z.object({
  monthlyTargetCents: cents.positive("L'objectif doit être positif.").nullable(),
  dailyMaxLossCents: cents.positive('La limite doit être positive.').nullable(),
  totalMaxLossCents: cents.positive('La limite doit être positive.').nullable(),
});

export const reviewSchema = z.object({
  scope: z.string().regex(/^(tous|\d+)$/),
  periodType: z.enum(['semaine', 'mois']),
  periodStart: date,
  worked: text(10000).default(''),
  notWorked: text(10000).default(''),
  nextGoal: text(10000).default(''),
});

export const fxSchema = z.object({
  refCurrency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, 'Devise invalide.'),
  rates: z.array(
    z.object({
      currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, 'Devise invalide.'),
      rate: z.number().finite().positive('Le taux doit être positif.'),
    }),
  ),
});

export const prefsSchema = z.object({
  theme: z.enum(['sombre', 'clair']),
  background: z.enum(['normale', 'discrete', 'desactivee']),
  maskAmounts: z.boolean(),
  lastAccountId: z.number().int().positive().nullable(),
});

export const dayImportSchema = z.object({
  date,
  netCents: cents,
  feesCents: cents.min(0).nullable(),
  tradeCount: z.number().int().min(0).nullable(),
  note: text(5000),
  mood: score,
  discipline: score,
  planRespected: z.boolean().nullable(),
});

export const tradeImportSchema = tradeSchema
  .omit({ accountId: true, strategyId: true, tagIds: true, errorIds: true })
  .extend({
    strategyName: z.string().trim().max(60).nullable(),
    tagNames: z.array(z.string().trim().min(1).max(60)),
    errorNames: z.array(z.string().trim().min(1).max(60)),
  });

export const movementImportSchema = movementSchema.omit({ accountId: true });

export const importSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('journees'), accountId: z.number().int().positive(), rows: z.array(dayImportSchema).max(20000) }),
  z.object({ kind: z.literal('trades'), accountId: z.number().int().positive(), rows: z.array(tradeImportSchema).max(20000) }),
  z.object({ kind: z.literal('mouvements'), accountId: z.number().int().positive(), rows: z.array(movementImportSchema).max(20000) }),
]);

export type AccountInput = z.infer<typeof accountSchema>;
export type DayInput = z.infer<typeof dayInputSchema>;
export type MovementInput = z.infer<typeof movementSchema>;
export type TradeInput = z.infer<typeof tradeSchema>;
export type ListItemInput = z.infer<typeof listItemSchema>;
export type GoalInput = z.infer<typeof goalSchema>;
export type ReviewInput = z.infer<typeof reviewSchema>;
export type DayImport = z.infer<typeof dayImportSchema>;
export type TradeImport = z.infer<typeof tradeImportSchema>;
export type MovementImport = z.infer<typeof movementImportSchema>;
export type ImportPayload = z.infer<typeof importSchema>;

/** Transforme une erreur zod en message lisible. */
export function zodMessage(err: z.ZodError): string {
  return err.issues.map((i) => i.message).filter((m, idx, arr) => arr.indexOf(m) === idx).join(' ');
}
