import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  dateKey,
  dayNumber,
  habitStatistics,
  scoreChange
} from '../src/lib/habits/stats/statistics.ts';

test('daily score reacts gradually to explicit records and ignores future dates', () => {
  const habit = {
    frequency: 'daily',
    records: {
      '2026-01-01': 'done',
      '2026-01-02': 'skipped',
      '2026-01-04': 'missed',
      '2026-01-06': 'done'
    }
  };

  const stats = habitStatistics(habit, '2026-01-05');

  assert.equal(stats.completions.length, 1);
  assert.deepEqual(
    stats.scores.map(({ day }) => dateKey(day)),
    ['2026-01-01', '2026-01-04']
  );
  assert.ok(stats.score > 0 && stats.score < stats.scores[0].score);
  assert.equal(stats.current, undefined);
  assert.equal(scoreChange(stats.scores, dayNumber('2025-12-31')), undefined);
  assert.equal(
    scoreChange(stats.scores, dayNumber('2026-01-03')),
    stats.score - stats.scores[0].score
  );
});

test('three completions per calendar week sustain a streak across rest days', () => {
  const records = {
    '2026-01-05': 'done',
    '2026-01-06': 'missed',
    '2026-01-07': 'done',
    '2026-01-09': 'done',
    '2026-01-10': 'done',
    '2026-01-13': 'done',
    '2026-01-14': 'skipped',
    '2026-01-15': 'done',
    '2026-01-18': 'done'
  };

  const stats = habitStatistics({ frequency: 'three', records }, '2026-01-19');
  const targetOnly = habitStatistics(
    {
      frequency: 'three',
      records: Object.fromEntries(
        Object.entries(records).filter(
          ([key, status]) => key !== '2026-01-10' && status === 'done'
        )
      )
    },
    '2026-01-19'
  );

  assert.equal(stats.completions.length, 7);
  assert.equal(stats.score, targetOnly.score);
  assert.deepEqual(stats.current, {
    start: dayNumber('2026-01-05'),
    end: dayNumber('2026-01-18'),
    duration: 14
  });
  assert.equal(stats.streaks.length, 1);
});

test('unknown periods do not fabricate streaks or lower the score', () => {
  const habit = {
    frequency: 'weekly',
    records: { '2026-01-05': 'done', '2026-01-19': 'done' }
  };

  const stats = habitStatistics(habit, '2026-01-20');

  assert.deepEqual(
    stats.streaks.map(({ duration }) => duration),
    [1, 1]
  );
  assert.equal(stats.scores.length, 2);
  assert.ok(stats.scores[1].score > stats.scores[0].score);
  assert.equal(
    habitStatistics(
      { frequency: 'daily', records: { '2026-01-05': 'skipped' } },
      '2026-01-20'
    ).score,
    undefined
  );
});

test('skips bridge daily streaks and custom quotas honor frequencies above one', () => {
  const daily = habitStatistics(
    {
      frequency: 'daily',
      records: {
        '2026-01-01': 'done',
        '2026-01-02': 'skipped',
        '2026-01-03': 'done'
      }
    },
    '2026-01-04'
  );
  const custom = habitStatistics(
    {
      frequency: 'custom',
      times: 2,
      days: 3,
      records: {
        '2026-01-01': 'done',
        '2026-01-02': 'done',
        '2026-01-04': 'done',
        '2026-01-06': 'done'
      }
    },
    '2026-01-06'
  );

  assert.equal(daily.current.duration, 3);
  assert.equal(custom.current.duration, 6);
});

test('monthly goals follow calendar months across leap day', () => {
  const stats = habitStatistics(
    {
      frequency: 'monthly',
      records: {
        '2024-01-31': 'done',
        '2024-02-28': 'done',
        '2024-02-29': 'done',
        '2024-03-01': 'done'
      }
    },
    '2024-03-01'
  );

  assert.equal(stats.current.duration, 31);
  assert.equal(stats.completions.length, 4);
  assert.equal(stats.scores.length, 3);
});

test('flexible goals only penalize explicit misses after their spare days run out', () => {
  const habit = {
    frequency: 'three',
    records: {
      '2026-01-05': 'done',
      '2026-01-12': 'missed',
      '2026-01-13': 'missed',
      '2026-01-14': 'missed',
      '2026-01-15': 'missed',
      '2026-01-16': 'missed',
      '2026-01-17': 'skipped'
    }
  };

  const stats = habitStatistics(habit, '2026-01-18');

  assert.deepEqual(
    stats.scores.map(({ day }) => dateKey(day)),
    ['2026-01-05', '2026-01-16']
  );
  assert.ok(stats.score < stats.scores[0].score);
});

test('a custom goal equal to its interval behaves like a daily goal', () => {
  const records = { '2026-01-01': 'done', '2026-01-02': 'done' };

  assert.deepEqual(
    habitStatistics(
      { frequency: 'custom', times: 7, days: 7, records },
      '2026-01-02'
    ),
    habitStatistics({ frequency: 'daily', records }, '2026-01-02')
  );
});
