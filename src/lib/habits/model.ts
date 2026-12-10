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
export type HabitDetails = {
  name: string;
  description: string;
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
      name: 'Read',
      frequency: 'daily',
      pattern: 'ddddsdmdudud',
      description: 'Read a few pages.'
    },
    { name: 'Walk outside', frequency: 'daily', pattern: 'dmdsddudduud' },
    { name: 'Write in journal', frequency: 'five', pattern: 'udddmdduusud' },
    { name: 'Stretch', frequency: 'alternate', pattern: 'ududsdududud' },
    { name: 'Review the week', frequency: 'weekly', pattern: 'uusuuuduuuuu' },
    { name: 'Practice a language', frequency: 'twice', pattern: 'umuduuuduudu' }
  ] as const;

  const days = recentDays(today, 12);
  const marks = { d: 'done', m: 'missed', s: 'skipped' } as const;

  return samples.map(({ name, frequency, pattern, ...sample }, index) => {
    const records: Habit['records'] = {};
    days.forEach(({ key }, dayIndex) => {
      const mark = pattern[dayIndex];
      if (mark === 'd' || mark === 'm' || mark === 's')
        records[key] = marks[mark];
    });

    return {
      id: `sample-${index}`,
      name,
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
