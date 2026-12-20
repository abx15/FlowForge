import test from 'node:test';
import assert from 'node:assert/strict';
import { nextOccurrence } from './scheduler';

test('computes a scheduled occurrence in the requested IANA timezone', () => {
  const next = nextOccurrence('0 9 * * 1-5', 'Asia/Kolkata', new Date('2026-12-08T00:00:00.000Z'));
  assert.equal(next.toISOString(), '2026-12-08T03:30:00.000Z');
});

test('applies daylight-saving transitions using the configured timezone', () => {
  // New York moves to daylight time on 2026-03-08; 09:00 local is 13:00 UTC.
  const next = nextOccurrence('0 9 * * *', 'America/New_York', new Date('2026-03-08T05:00:00.000Z'));
  assert.equal(next.toISOString(), '2026-03-08T13:00:00.000Z');
});

test('rejects malformed cron expressions and invalid timezones', () => {
  assert.throws(() => nextOccurrence('not a cron', 'UTC', new Date()), /cron/i);
  assert.throws(() => nextOccurrence('0 9 * * *', 'Mars/Olympus', new Date()), RangeError);
});
