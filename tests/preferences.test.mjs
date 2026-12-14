import assert from 'node:assert/strict';
import { test } from 'node:test';
import { displayDate } from '../src/lib/preferences.ts';

test('calendar abbreviations use a capital letter and no trailing period', () => {
  const monday = '2026-12-14';

  assert.equal(
    displayDate(monday, 'en', 'system', { weekday: 'short' }),
    'Mon'
  );
  assert.equal(
    displayDate(monday, 'pt-BR', 'system', { weekday: 'short' }),
    'Seg'
  );
  assert.equal(
    displayDate(monday, 'pt-BR', 'system', { month: 'short' }),
    'Dez'
  );
  assert.equal(
    displayDate(monday, 'pt-BR', 'system', { weekday: 'long' }),
    'Segunda-feira'
  );
});

test('an explicit date format changes full dates and keeps translated calendar labels', () => {
  const monday = '2026-12-14';

  assert.equal(displayDate(monday, 'pt-BR', 'dmy'), '14/12/2026');
  assert.equal(
    displayDate(monday, 'pt-BR', 'dmy', { weekday: 'short' }),
    'Seg'
  );
});
