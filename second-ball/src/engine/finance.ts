import type { Fixture, LedgerEntry, Save } from './types';
/** The only way to move the user's money: updates the club balance and the ledger. Positive = income. */
export function post(s: Save, kind: LedgerEntry['kind'], amount: number, note: string) { s.clubs[s.clubId].balance += amount; s.ledger.unshift({ day: s.day, kind, amount, note }); if (s.ledger.length > 600) s.ledger.length = 600; }
export function matchIncome(s: Save, f: Fixture) {}
export function weeklyFinance(s: Save) {}
export function seasonFinance(s: Save) {}
