import * as Crypto from 'expo-crypto';

/**
 * A new random id made on the phone, e.g. "e_3f9a...". Expenses and payments get their id here
 * (not on the server) so a retried upload finds the row it already made instead of adding a
 * second one.
 */
export function createId(prefix: string): string {
  return `${prefix}_${Crypto.randomUUID().replace(/-/g, '')}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}
