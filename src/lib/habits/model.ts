export const statuses = {
  unknown: 'Unknown',
  done: 'Done',
  missed: 'Not done',
  skipped: 'Skipped'
} as const;

export type Status = keyof typeof statuses;
type RecordedStatus = Exclude<Status, 'unknown'>;

export const frequencies = {
  daily: 'Every day',
  alternate: 'Every other day',
  weekly: 'Once a week',
  twice: 'Twice a week',
  three: 'Three times a week',
  five: 'Five times a week',
  monthly: 'Once a month',
  custom: 'Custom frequency'
} as const;

export type Frequency = keyof typeof frequencies;

export const habitColors = {
  Red: '#EF4444',
  Orange: '#F97316',
  Yellow: '#EAB308',
  Green: '#22C55E',
  Blue: '#3B82F6',
  Indigo: '#6366F1',
  Violet: '#8B5CF6'
} as const;

export type HabitColor = keyof typeof habitColors;
export const defaultHabitColor: HabitColor = 'Blue';

export type HabitDetails = {
  name: string;
  description: string;
  color: HabitColor;
  frequency: Frequency;
  times: number;
  days: number;
};

export type Habit = HabitDetails & {
  id: string;
  order: string;
  archived: boolean;
  records: Partial<Record<string, RecordedStatus>>;
};

export type HabitChange =
  | { type: 'create'; habit: Habit }
  | { type: 'edit'; id: string; details: HabitDetails }
  | { type: 'archive'; id: string; archived: boolean }
  | { type: 'delete'; id: string }
  | { type: 'record'; id: string; day: string; status: Status }
  | { type: 'move'; id: string; otherId: string };

export function frequencyLabel(habit: HabitDetails) {
  if (habit.frequency !== 'custom') return frequencies[habit.frequency];

  const unit = habit.times === 1 ? 'time' : 'times';

  return habit.days === 1
    ? `${habit.times} ${unit} per day`
    : `${habit.times} ${unit} every ${habit.days} days`;
}

export function dayKey(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${date.getFullYear()}-${month}-${day}`;
}

const weekday = new Intl.DateTimeFormat('en', { weekday: 'short' });
const fullDate = new Intl.DateTimeFormat('en', { dateStyle: 'full' });

export function recentDays(today: string, count: number, offset = 0) {
  const date = new Date(`${today}T12:00:00`);

  date.setDate(date.getDate() - offset);

  return Array.from({ length: count }, () => {
    const day = {
      key: dayKey(date),
      number: date.getDate(),
      weekday: weekday.format(date),
      label: fullDate.format(date)
    };

    date.setDate(date.getDate() - 1);

    return day;
  });
}

export function recordStatus(habit: Habit, day: string): Status {
  const status = habit.records[day];

  return status && Object.hasOwn(statuses, status) ? status : 'unknown';
}

const millisecondsPerDay = 86_400_000;

function goalTarget(habit: Habit) {
  switch (habit.frequency) {
    case 'daily':
      return 7;
    case 'alternate':
      return 4;
    case 'weekly':
      return 1;
    case 'twice':
      return 2;
    case 'three':
      return 3;
    case 'five':
      return 5;
    case 'monthly':
      return 1;
    case 'custom':
      return Math.max(
        1,
        Math.ceil((Math.max(1, habit.times) * 7) / Math.max(1, habit.days))
      );
  }
}

function goalDayNumber(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return undefined;

  const date = Date.parse(`${day}T00:00:00Z`);

  if (
    !Number.isFinite(date) ||
    new Date(date).toISOString().slice(0, 10) !== day
  )
    return undefined;
  return date / millisecondsPerDay;
}

function goalPeriodKey(habit: Habit, day: string) {
  const dayNumber = goalDayNumber(day);

  if (dayNumber === undefined) return undefined;

  if (habit.frequency === 'monthly') return `month:${day.slice(0, 7)}`;

  const weekday = new Date(dayNumber * millisecondsPerDay).getUTCDay();
  const mondayOffset = (weekday + 6) % 7;

  return `week:${dayNumber - mondayOffset}`;
}

function goalPeriodLabel(habit: Habit) {
  return habit.frequency === 'monthly' ? 'this month' : 'this week';
}

export function habitGoalProgress(habit: Habit, today: string) {
  const period = goalPeriodKey(habit, today);
  const target = goalTarget(habit);
  const completed = Object.entries(habit.records).filter(
    ([day, status]) =>
      period !== undefined &&
      status === 'done' &&
      goalPeriodKey(habit, day) === period
  ).length;

  return {
    completed,
    target,
    scale: Math.min(1, completed / target),
    period: goalPeriodLabel(habit)
  };
}

export function automaticCompletionDays(habit: Habit, days: string[]) {
  const completed = new Map<string, number>();

  for (const [day, status] of Object.entries(habit.records)) {
    if (status !== 'done') continue;

    const period = goalPeriodKey(habit, day);

    if (period) completed.set(period, (completed.get(period) ?? 0) + 1);
  }

  const target = goalTarget(habit);

  return new Set(
    days.filter((day) => {
      if (recordStatus(habit, day) !== 'unknown') return false;

      const period = goalPeriodKey(habit, day);

      return period !== undefined && (completed.get(period) ?? 0) >= target;
    })
  );
}

const statusCycle = ['unknown', 'done', 'missed', 'skipped'] as const;

export function nextStatus(status: Status): Status {
  return statusCycle[(statusCycle.indexOf(status) + 1) % statusCycle.length];
}

export function applyHabitChange(
  habits: Habit[],
  change: HabitChange
): Habit[] {
  if (change.type === 'create') return [...habits, change.habit];

  if (change.type === 'delete')
    return habits.filter((habit) => habit.id !== change.id);

  if (change.type === 'move') {
    const first = habits.find((habit) => habit.id === change.id);
    const second = habits.find((habit) => habit.id === change.otherId);
    if (!first || !second) return habits;

    return habits.map((habit) => {
      if (habit.id === first.id) return { ...habit, order: second.order };

      if (habit.id === second.id) return { ...habit, order: first.order };

      return habit;
    });
  }

  return habits.map((habit) => {
    if (habit.id !== change.id) return habit;

    if (change.type === 'edit') return { ...habit, ...change.details };

    if (change.type === 'archive')
      return { ...habit, archived: change.archived };

    const records = { ...habit.records };

    if (change.status === 'unknown') {
      delete records[change.day];
    } else {
      records[change.day] = change.status;
    }

    return { ...habit, records };
  });
}

export function sampleHabits(today: string): Habit[] {
  const samples = [
    {
      name: 'Solve a math problem',
      frequency: 'daily',
      pattern: 'ddddsdmdudud',
      description: 'Solve one math problem.'
    },
    {
      name: 'Go for a short walk',
      frequency: 'daily',
      pattern: 'dmdsddudduud'
    },
    { name: 'Take a screen break', frequency: 'five', pattern: 'udddmdduusud' },
    {
      name: 'Write some code',
      frequency: 'alternate',
      pattern: 'ududsdududud'
    },
    {
      name: 'Practice an instrument',
      frequency: 'weekly',
      pattern: 'uusuuuduuuuu'
    },
    { name: 'Draw something', frequency: 'twice', pattern: 'umuduuuduudu' }
  ] as const;

  const days = recentDays(today, 366);
  const marks = { d: 'done', m: 'missed', s: 'skipped' } as const;
  const completionRates = [84, 78, 72, 60, 45, 53];
  const colors: HabitColor[] = [
    'Red',
    'Orange',
    'Yellow',
    'Green',
    'Blue',
    'Violet'
  ];

  return samples.map(({ name, frequency, pattern, ...sample }, index) => {
    const records: Habit['records'] = {};

    days.forEach(({ key }, dayIndex) => {
      const mark = pattern[dayIndex];

      if (dayIndex < pattern.length) {
        if (mark === 'd' || mark === 'm' || mark === 's')
          records[key] = marks[mark];
        return;
      }

      // Seed the example with the date and habit so older records stay consistent.
      const daySeed = Number(key.replaceAll('-', ''));
      const dayHash = Math.imul(daySeed ^ (daySeed >>> 16), 0x45d9f3b);
      const dayRoll = ((dayHash ^ (dayHash >>> 16)) >>> 0) % 100;

      if (dayRoll >= 50) return;

      const seed = daySeed * samples.length + index;
      const mixed = Math.imul(seed ^ (seed >>> 16), 0x45d9f3b);
      const roll = ((mixed ^ (mixed >>> 16)) >>> 0) % 100;

      if (index === dayRoll % samples.length || roll < completionRates[index])
        records[key] = 'done';
      else if (roll < 90) records[key] = 'missed';
      else if (roll < 95) records[key] = 'skipped';
    });

    return {
      id: `sample-${index}`,
      name,
      color: colors[index] ?? defaultHabitColor,
      frequency,
      description: 'description' in sample ? sample.description : '',
      times: 1,
      days: 1,
      archived: false,
      order: `2000:${index}`,
      records
    };
  });
}
