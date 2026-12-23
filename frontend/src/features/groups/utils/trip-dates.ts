/** Why these trip dates can't be saved, or null when they can (both are optional). */
export function tripDatesProblem(startsOn: string | null, endsOn: string | null): string | null {
  if (startsOn && endsOn && endsOn < startsOn) {
    return "The trip can't end before it starts.";
  }
  return null;
}
