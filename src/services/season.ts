/**
 * Seasonal look. Winter Season 02: 1 December – 10 January (Tashkent time) the app wears the winter theme
 * (navy night, ice glass, gold). Outside those dates everything is the usual purple DAMEO — nothing to switch.
 * The original purple design is also kept as the `purple-original` branch of this repo.
 */
export function isWinter(now = Date.now()): boolean {
  const d = new Date(now + 5 * 3_600_000); // Tashkent, UTC+5
  const m = d.getUTCMonth(); // 0 = Jan, 11 = Dec
  return m === 11 || (m === 0 && d.getUTCDate() <= 10);
}
