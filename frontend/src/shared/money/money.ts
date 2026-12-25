/**
 * Money in SplitOuting is always an integer number of paise (Rs 1,230.33 = 123033). This module is
 * the one place that turns paise into text and typed text into paise, so the app never adds
 * floats or rounds two different ways.
 */

/** The Indian rupee sign, written as an escape to keep source files plain ASCII. */
export const RUPEE = '\u20B9';

/** The largest single expense or payment: Rs 10,00,000 (same limit as the server). */
export const MAX_AMOUNT_PAISE = 10_00_000 * 100;

/** Indian digit grouping: the last three digits, then pairs (12,34,567). */
function groupIndian(rupees: string): string {
  if (rupees.length <= 3) {
    return rupees;
  }
  const groups = [rupees.slice(-3)];
  let rest = rupees.slice(0, -3);
  while (rest.length > 2) {
    groups.unshift(rest.slice(-2));
    rest = rest.slice(0, -2);
  }
  if (rest) {
    groups.unshift(rest);
  }
  return groups.join(',');
}

/**
 * "Rs 1,262.33" with the rupee sign, no ".00" for whole rupees, a leading "-" for negatives.
 * Pass `{ sign: 'always' }` for a leading "+" on positives.
 */
export function formatRupees(paise: number, options: { sign?: 'auto' | 'always' } = {}): string {
  const negative = paise < 0;
  const abs = Math.abs(Math.trunc(paise));
  const rupees = groupIndian(String(Math.floor(abs / 100)));
  const rest = abs % 100;
  const body =
    rest === 0 ? `${RUPEE}${rupees}` : `${RUPEE}${rupees}.${String(rest).padStart(2, '0')}`;
  if (negative) {
    return `-${body}`;
  }
  return options.sign === 'always' && abs > 0 ? `+${body}` : body;
}

/** Rounded to whole rupees, for dense tables and tiles where the exact figure is a tap away. */
export function formatRupeesRounded(paise: number): string {
  return formatRupees(Math.round(paise / 100) * 100);
}

/** An amount without the rupee sign, for table cells under a "Rs" heading. */
export function formatPlain(paise: number): string {
  return formatRupees(paise).replace(RUPEE, '');
}

/**
 * Reads what a person typed as rupees ("1300", "1,300", "1300.5", "Rs 45.75", with or without
 * the rupee sign) into paise.
 * Returns null for anything that is not a positive amount with at most 2 decimals, or that is
 * over the limit. Works on the digits as text, so 1.005 can never round the wrong way.
 */
export function parseRupees(text: string): number | null {
  const cleaned = text.replace(/[\u20B9,\s]/g, '').replace(/^rs\.?/i, '');
  const [wholeText = '', fractionText = '', ...extra] = cleaned.split('.');
  const digitsOnly = (part: string): boolean => /^\d+$/.test(part);
  const fractionOk = fractionText === '' ? !cleaned.endsWith('.') : digitsOnly(fractionText);
  if (extra.length > 0 || !digitsOnly(wholeText) || wholeText.length > 9 || !fractionOk) {
    return null;
  }
  if (fractionText.length > 2) {
    return null;
  }
  const whole = Number(wholeText);
  const fraction = Number(fractionText.padEnd(2, '0'));
  const paise = whole * 100 + fraction;
  return paise > 0 && paise <= MAX_AMOUNT_PAISE ? paise : null;
}

/** Paise as the plain number a person would type back ("1300", "45.75"), for edit fields. */
export function paiseToInput(paise: number): string {
  const whole = Math.floor(paise / 100);
  const rest = paise % 100;
  return rest === 0 ? String(whole) : `${whole}.${String(rest).padStart(2, '0')}`;
}

/** Whole-number percent of a part in a total, for labels ("39%"). 0 when total is 0. */
export function percentOf(part: number, total: number): number {
  return total === 0 ? 0 : Math.round((part / total) * 100);
}
