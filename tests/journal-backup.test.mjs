import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodeJournal, encodeJournal } from '../src/lib/habits/backup.ts';
import { sampleHabits } from '../src/lib/habits/model.ts';
import { journalDefaults } from '../src/lib/preferences.ts';

test('restores a version 1 export with journal preferences and archived history', () => {
  const [habit] = sampleHabits('2026-12-15');
  const backup = {
    version: 1,
    title: 'My journal',
    habits: [
      { ...habit, archived: true, records: { '2024-02-29': 'skipped' } }
    ],
    preferences: { ...journalDefaults, startOfDay: '04:00' }
  };

  const result = decodeJournal(encodeJournal(backup));

  assert.deepEqual(result, backup);
});

test('rejects unsupported versions, malformed history, and duplicate habits', () => {
  const [habit] = sampleHabits('2026-12-15');
  const backup = {
    version: 1,
    title: '',
    habits: [habit],
    preferences: journalDefaults
  };

  for (const invalid of [
    { ...backup, version: 2 },
    { ...backup, habits: [habit, habit] },
    { ...backup, habits: [{ ...habit, records: { '2026-02-29': 'done' } }] },
    { ...backup, habits: [{ ...habit, records: { '2026-02-28': 'unknown' } }] }
  ]) {
    assert.throws(() => decodeJournal(JSON.stringify(invalid)));
  }
});
