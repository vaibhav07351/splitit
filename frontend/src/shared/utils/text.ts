/** The middle dot between short facts ("Vimal paid - 4 people"), escaped to keep sources ASCII. */
export const SEP = ' \u00B7 ';

/** "1 trip", "3 trips", "4 people". */
export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** "You", "You and Nitin", "You, Nitin and Apoorv". */
export function joinNames(names: readonly string[]): string {
  return names.length < 2
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}
