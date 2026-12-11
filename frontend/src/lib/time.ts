/**
 * Returns a timestamp strictly after every provided timestamp, and never
 * before `now`. Used as the lesson CAS token, so a save can never move the
 * stored `updatedAt` backwards (including after an overwrite rebases onto
 * another tab's newer version).
 */
export function nextUpdatedAt(
  previous: Array<string | null | undefined>,
  now = Date.now(),
): string {
  let ms = now;
  for (const value of previous) {
    const parsed = value ? Date.parse(value) : Number.NaN;
    if (Number.isFinite(parsed)) ms = Math.max(ms, parsed + 1);
  }
  return new Date(ms).toISOString();
}
