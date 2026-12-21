import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NEW_YEAR_2027, previewTiers, quotePreview, availabilityPreview } from './pricing.mjs';
const local = day => Date.parse('2026-12-' + day + 'T00:00:00+02:00');
test('unknown approval date is not a live checkout or a running timer', () => {
  assert.equal(quotePreview().next, null);
  assert.equal(quotePreview().checkoutEnabled, false);
  assert.equal(quotePreview({openedAt: NaN}).state, 'not-scheduled');
});
test('48-hour minimum intro and Palestine timestamps', () => {
  assert.deepEqual(previewTiers(local(22)), [{at: local(22), cents: 100},{at:local(28), cents:200},{at:local(31),cents:300}]);
  assert.equal(quotePreview({openedAt: local(22), now: local(28) - 1}).cents, 100);
  assert.equal(quotePreview({openedAt: local(22), now: local(28)}).cents, 200);
  assert.equal(quotePreview({openedAt: local(22), now: local(31)}).cents, 300);
});
test('late opening skips stale tiers rather than starting above $1', () => {
  assert.deepEqual(previewTiers(local(28)), [{at:local(28),cents:100},{at:local(31),cents:200}]);
  assert.deepEqual(previewTiers(local(30)), [{at:local(30),cents:100}]);
  assert.equal(previewTiers(local(30) + 1), null);
});
test('opening and end boundaries do not invent demand or prices', () => {
  assert.equal(quotePreview({openedAt:local(22), now:local(22)-1}).state,'upcoming');
  assert.equal(quotePreview({openedAt:local(22), now:NEW_YEAR_2027}).state,'promotion-ended');
  assert.equal(quotePreview({openedAt:local(22), now:Number.NaN}).cents,null);
});
test('availability only from a validated inventory snapshot', () => {
  assert.equal(availabilityPreview(),null);
  assert.equal(availabilityPreview({cap:10,paid:9,held:2}),null);
  assert.deepEqual(availabilityPreview({cap:10,paid:8,held:1}),{remaining:1});
  assert.deepEqual(availabilityPreview({cap:10,paid:10,held:0}),{remaining:0});
});
