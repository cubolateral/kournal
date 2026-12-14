import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  applyHabitChange,
  journalDay,
  recentDays,
  recordStatus,
  sampleHabits
} from '../src/lib/habits/model.ts';

test('daily history starts today and crosses month and year boundaries', () => {
  assert.deepEqual(
    recentDays('2026-01-02', 4).map(({ key }) => key),
    ['2026-01-02', '2026-01-01', '2025-12-31', '2025-12-30']
  );
});

test('archiving and restoring keeps daily records, and unknown clears only one date', () => {
  const today = '2026-12-09';
  const yesterday = '2026-12-08';
  let habits = sampleHabits(today);
  const { id } = habits[0];

  habits = applyHabitChange(habits, {
    type: 'record',
    id,
    day: today,
    status: 'skipped'
  });
  habits = applyHabitChange(habits, { type: 'archive', id, archived: true });
  assert.equal(habits[0].archived, true);
  habits = applyHabitChange(habits, { type: 'archive', id, archived: false });
  assert.equal(recordStatus(habits[0], today), 'skipped');

  habits = applyHabitChange(habits, {
    type: 'record',
    id,
    day: today,
    status: 'unknown'
  });
  assert.equal(recordStatus(habits[0], today), 'unknown');
  assert.equal(recordStatus(habits[0], yesterday), 'done');
});

test('manual movement swaps order without replacing habit data', () => {
  const habits = sampleHabits('2026-12-09');
  const [first, second] = habits;
  const moved = applyHabitChange(habits, {
    type: 'move',
    id: first.id,
    otherId: second.id
  });

  assert.deepEqual(moved[0], { ...first, order: second.order });
  assert.deepEqual(moved[1], { ...second, order: first.order });
});

test('a custom day boundary uses local time and can cross into the previous year', () => {
  const before = new Date(2026, 0, 1, 3, 59);
  const atBoundary = new Date(2026, 0, 1, 4, 0);

  assert.equal(journalDay(before, '04:00'), '2025-12-31');
  assert.equal(journalDay(atBoundary, '04:00'), '2026-01-01');
  assert.equal(journalDay(before, '00:00'), '2026-01-01');
  assert.equal(before.getDate(), 1);
});
