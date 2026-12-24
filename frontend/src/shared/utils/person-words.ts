export type Names = Readonly<Record<string, string>>;

/** How a screen speaks about whoever it is showing: you, or a friend by name. */
export interface PersonWords {
  readonly isYou: boolean;
  /** "you" or "Nitin", inside a sentence. */
  readonly name: string;
  /** "your" or "Nitin's". */
  readonly possessive: string;
}

export function personWords(member: string, names: Names): PersonWords {
  const name = names[member] ?? 'Former member';
  return name === 'You'
    ? { isYou: true, name: 'you', possessive: 'your' }
    : { isYou: false, name, possessive: `${name}'s` };
}
