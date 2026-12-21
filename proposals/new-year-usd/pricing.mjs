// Isolated proposal. Intentionally not imported by the production Worker.
export const NEW_YEAR_2027 = Date.parse('2027-01-01T00:00:00+02:00');
export const INTRO_CENTS = 100;
const DAY = 86_400_000;
const int = Number.isSafeInteger;

// No timer starts until the operator supplies the verified opening time.
// At least 48 hours at $1. These steps are a proposal, not active pricing.
export function previewTiers(openedAt) {
  if (!int(openedAt) || openedAt <= 0 || openedAt > NEW_YEAR_2027 - 2 * DAY) return null;
  const tier2 = Date.parse('2026-12-28T00:00:00+02:00');
  const tier3 = Date.parse('2026-12-31T00:00:00+02:00');
  const steps = [{ at: openedAt, cents: INTRO_CENTS }];
  if (tier2 >= openedAt + 2 * DAY) steps.push({ at: tier2, cents: 200 });
  if (tier3 >= steps.at(-1).at + 2 * DAY) steps.push({ at: tier3, cents: steps.at(-1).cents + 100 });
  return steps;
}

export function quotePreview({ openedAt = null, now = Date.now() } = {}) {
  const steps = previewTiers(openedAt);
  const base = { currency: 'USD', checkoutEnabled: false };
  if (!int(now) || !steps) return { ...base, state: 'not-scheduled', opensAt: null, cents: null, next: null };
  if (now < openedAt) return { ...base, state: 'upcoming', opensAt: openedAt, cents: null, next: null };
  if (now >= NEW_YEAR_2027) return { ...base, state: 'promotion-ended', opensAt: openedAt, cents: null, next: null };
  let i = steps.findIndex(s => s.at > now);
  if (i === -1) i = steps.length;
  return { ...base, state: 'pricing-preview', opensAt: openedAt, cents: steps[i - 1].cents, next: steps[i] ?? null, endsAt: NEW_YEAR_2027 };
}

// Do not call this from public code with an estimated or invented number.
// Inputs must be queried from a real, enforced allocation ledger.
export function availabilityPreview({ cap, paid, held } = {}) {
  if (![cap, paid, held].every(int) || cap < 1 || paid < 0 || held < 0 || paid > cap || held > cap - paid) return null;
  return { remaining: cap - paid - held };
}
