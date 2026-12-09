import { describe, expect, it } from 'vitest';
import { centsToInput, parseDecimal, parseMoneyToCents } from '../shared/money';
import { addMonths, endOfMonth, isoWeekNumber, isIsoDate, parseFlexibleDate, startOfWeek, weekdayIndex } from '../shared/dates';
import { parseCsv, toCsv } from '../shared/csv';
import { convertRows, guessMapping } from '../shared/importer';
import type { DayRecord } from '../shared/types';

describe('Montants', () => {
  it.each([
    ['1 234,56', 123_456], ['1234.56', 123_456], ['-12,5', -1_250], ['+12 €', 1_200], ['(45,00)', -4_500],
    ['1.234,56', 123_456], ['1,234.56', 123_456], ['1.234.567', 123_456_700], ['0,07', 7], ['−3,2', -320],
    ['12-', -1_200], ['1 000,00 €', 100_000], [',5', 50],
  ])('« %s » → %i centimes', (raw, cents) => expect(parseMoneyToCents(raw)).toBe(cents));
  it.each(['', 'abc', '1,234', '12,345', '1.2.3', '--'].map((s) => [s]))('rejette « %s »', (raw) => {
    // « 1,234 » = 3 décimales : refusé plutôt que deviné
    expect(parseMoneyToCents(raw)).toBeNull();
  });
  it('retour vers un champ', () => {
    expect(centsToInput(-123_450)).toBe('-1234,50');
    expect(centsToInput(1_200)).toBe('12');
    expect(centsToInput(null)).toBe('');
  });
  it('nombres décimaux', () => {
    expect(parseDecimal('1,2345')).toBe(1.2345);
    expect(parseDecimal('18 000.5')).toBe(18000.5);
    expect(parseDecimal('x')).toBeNull();
  });
});

describe('Dates', () => {
  it('valide les dates ISO', () => {
    expect(isIsoDate('2026-02-29')).toBe(false);
    expect(isIsoDate('2028-02-29')).toBe(true);
  });
  it('lit les formats français', () => {
    expect(parseFlexibleDate('09/12/2026')).toBe('2026-12-09');
    expect(parseFlexibleDate('9.1.26')).toBe('2026-01-09');
    expect(parseFlexibleDate('2026-12-09T10:00:00')).toBe('2026-12-09');
    expect(parseFlexibleDate('31/02/2026')).toBeNull();
  });
  it('semaines et mois', () => {
    expect(weekdayIndex('2026-12-07')).toBe(0); // lundi
    expect(startOfWeek('2026-12-13')).toBe('2026-12-07');
    expect(endOfMonth('2028-02-10')).toBe('2028-02-29');
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(isoWeekNumber('2026-12-09')).toBe(50);
    expect(isoWeekNumber('2027-01-01')).toBe(53);
  });
});

describe('CSV', () => {
  it('lit séparateur, guillemets et retours à la ligne', () => {
    const rows = parseCsv('﻿date;note\r\n2026-01-01;"a;b ""c""\nd"\n\n');
    expect(rows).toEqual([['date', 'note'], ['2026-01-01', 'a;b "c"\nd']]);
  });
  it('détecte la virgule', () => {
    expect(parseCsv('a,b\n1,2')).toEqual([['a', 'b'], ['1', '2']]);
  });
  it('aller-retour', () => {
    const csv = toCsv(['x', 'y'], [['1;2', 'il dit "oui"']]);
    expect(parseCsv(csv)).toEqual([['x', 'y'], ['1;2', 'il dit "oui"']]);
  });
});

describe('Import', () => {
  const existing: DayRecord = {
    id: 1, accountId: 1, date: '2026-01-02', manualNetCents: 0, manualFeesCents: null, manualTradeCount: null,
    note: '', mood: null, discipline: null, planRespected: null,
  };
  it('devine les colonnes', () => {
    const m = guessMapping(['Date', 'Résultat net', 'Frais', 'Humeur'], 'journees');
    expect(m).toMatchObject({ date: 0, net: 1, fees: 2, mood: 3, discipline: null });
  });
  it('convertit, signale erreurs et doublons', () => {
    const rows = [
      ['01/01/2026', '120,50', '2', '4'],
      ['02/01/2026', '-30', '', ''], // doublon avec la base
      ['03/01/2026', 'abc', '', '9'], // erreurs
      ['01/01/2026', '10', '', ''], // doublon dans le fichier
    ];
    const res = convertRows('journees', rows, { date: 0, net: 1, fees: 2, mood: 3 }, 1, { days: [existing], trades: [], movements: [] });
    expect(res[0]).toMatchObject({ line: 2, duplicate: false, errors: [] });
    expect(res[0].value).toMatchObject({ date: '2026-01-01', netCents: 12_050, feesCents: 200, mood: 4 });
    expect(res[1].duplicate).toBe(true);
    expect(res[2].errors.length).toBe(2);
    expect(res[2].value).toBeNull();
    expect(res[3].duplicate).toBe(true);
  });
  it('mouvements : le signe donne le type', () => {
    const res = convertRows('mouvements', [['2026-01-01', '-500']], { date: 0, amount: 1 }, 1, { days: [], trades: [], movements: [] });
    expect(res[0].value).toMatchObject({ kind: 'retrait', amountCents: 50_000 });
  });
  it('trades : sens achat/vente et listes', () => {
    const res = convertRows(
      'trades',
      [['2026-01-01', 'DAX', 'vente', '150', '4,5', 'Breakout', 'a | b', '9h30']],
      { date: 0, asset: 1, side: 2, gross: 3, fees: 4, strategy: 5, tags: 6, entryTime: 7 },
      1,
      { days: [], trades: [], movements: [] },
    );
    expect(res[0].value).toMatchObject({ side: 'short', grossCents: 15_000, feesCents: 450, strategyName: 'Breakout', tagNames: ['a', 'b'], entryTime: '09:30' });
  });
});
