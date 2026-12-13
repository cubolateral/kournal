import type { Habit } from '../model.ts';

const dayMs = 86_400_000;

export function dayNumber(key: string) {
  return Date.parse(key + 'T00:00:00Z') / dayMs;
}

export function dateKey(day: number) {
  return new Date(day * dayMs).toISOString().slice(0, 10);
}

export function formatDate(
  day: number,
  options: Intl.DateTimeFormatOptions = { dateStyle: 'medium' }
) {
  return new Date(day * dayMs).toLocaleDateString('en', {
    ...options,
    timeZone: 'UTC'
  });
}

export function weekdayIndex(day: number) {
  return (((day + 3) % 7) + 7) % 7;
}

const presets = {
  daily: [1, 1],
  alternate: [1, 2],
  weekly: [1, 7],
  twice: [2, 7],
  three: [3, 7],
  five: [5, 7],
  monthly: [1, 31]
} as const;

function schedule(habit: Habit, day: number, anchor: number) {
  const [goal, days] =
    habit.frequency === 'custom'
      ? [habit.times, habit.days]
      : presets[habit.frequency];
  if (goal === days) return { start: day, end: day, goal: 1 };

  if (habit.frequency === 'monthly') {
    return { start: monthStart(day), end: monthStart(day, 1) - 1, goal };
  }

  const start =
    habit.frequency === 'custom' || habit.frequency === 'alternate'
      ? day - ((day - anchor) % days)
      : days === 7
        ? day - weekdayIndex(day)
        : day;
  return { start, end: start + days - 1, goal };
}

export type Streak = { start: number; end: number; duration: number };
export type ScorePoint = { day: number; score: number };

export function habitStatistics(habit: Habit, today: string) {
  const last = dayNumber(today);
  const records = Object.entries(habit.records)
    .flatMap(([key, status]) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return [];

      const day = dayNumber(key);

      if (!(day <= last) || dateKey(day) !== key) return [];

      return status === 'done' || status === 'missed' || status === 'skipped'
        ? [{ day, status }]
        : [];
    })
    .sort((a, b) => a.day - b.day);
  const anchor = records.find(({ status }) => status !== 'skipped')?.day;
  const completions: number[] = [];
  const scores: ScorePoint[] = [];
  const streaks: Streak[] = [];
  // Use Loop's 13-repetition half-life for each credited completion or required miss.
  const weight = 1 - 0.5 ** (1 / 13);

  let score = 0;
  let current: Streak | undefined;
  let period:
    | (ReturnType<typeof schedule> & {
        done: number;
        missed: number;
        skipped: number;
        firstDone?: number;
        lastDone?: number;
      })
    | undefined;

  function finishPeriod() {
    if (!period) return;

    const length = period.end - period.start + 1;
    const goal = Math.min(period.goal, length - period.skipped);
    if (period.firstDone !== undefined && period.done >= goal) {
      const start = current?.start ?? period.firstDone;
      const end = period.lastDone!;
      current = { start, end, duration: end - start + 1 };
    } else if (
      (period.done || period.missed || !period.skipped) &&
      (period.end < last || period.missed > length - period.goal)
    ) {
      closeStreak();
    }
  }

  function closeStreak() {
    if (current) streaks.push(current);
    current = undefined;
  }

  for (const { day, status } of records) {
    if (anchor === undefined || day < anchor) continue;

    if (!period || day > period.end) {
      const previousEnd = period?.end;

      finishPeriod();
      const next = schedule(habit, day, anchor);

      if (previousEnd !== undefined && next.start > previousEnd + 1)
        closeStreak();
      period = { ...next, done: 0, missed: 0, skipped: 0 };
    }

    if (status === 'skipped') {
      period.skipped++;
      continue;
    }
    if (status === 'done') {
      completions.push(day);
      period.firstDone ??= day;
      period.lastDone = day;
      if (++period.done > period.goal) continue;

      score += (1 - score) * weight;
    } else {
      // A recorded miss costs a target slot only after the period's spare days run out.
      if (++period.missed <= period.end - period.start + 1 - period.goal)
        continue;
      score *= 1 - weight;
    }
    if (scores.at(-1)?.score !== score) scores.push({ day, score });
  }

  finishPeriod();
  if (
    period &&
    last > period.end &&
    schedule(habit, last, anchor!).start > period.end + 1
  ) {
    closeStreak();
  }
  if (current) streaks.push(current);
  streaks.sort((a, b) => b.duration - a.duration || b.end - a.end);

  return {
    scores,
    score: scores.at(-1)?.score,
    completions,
    streaks,
    current,
    firstRecord: records[0]?.day
  };
}

export function scoreChange(scores: ScorePoint[], since: number) {
  const baseline = scores.findLast(({ day }) => day <= since);

  return baseline && scores.at(-1)!.score - baseline.score;
}

export function percent(score: number | undefined) {
  return score === undefined
    ? '—'
    : new Intl.NumberFormat('en', {
        style: 'percent',
        maximumFractionDigits: 1
      }).format(score);
}

export function monthStart(day: number, offset = 0) {
  const date = new Date(day * dayMs);

  date.setUTCMonth(date.getUTCMonth() + offset, 1);

  return date.getTime() / dayMs;
}
