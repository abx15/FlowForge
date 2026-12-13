import test from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException } from '@nestjs/common';
import { nextOccurrence } from './schedules.service';

test('computes the next cron occurrence in the requested timezone', () => {
  const next = nextOccurrence('0 9 * * 1-5', 'Asia/Kolkata', new Date('2026-12-08T00:00:00.000Z'));
  assert.equal(next.toISOString(), '2026-12-08T03:30:00.000Z');
});

test('rejects malformed cron expressions', () => {
  assert.throws(() => nextOccurrence('not a cron', 'UTC', new Date()), BadRequestException);
});

test('rejects invalid IANA timezones', () => {
  assert.throws(() => nextOccurrence('0 9 * * *', 'Mars/Olympus', new Date()), BadRequestException);
});
