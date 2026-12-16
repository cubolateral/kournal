import { journalDefaults, type JournalPreferences } from '../preferences.ts';
import {
  defaultHabitColor,
  frequencies,
  habitColors,
  type Habit
} from './model.ts';

export type JournalBackup = {
  version: 1;
  title: string;
  habits: Habit[];
  preferences: JournalPreferences;
};

export const emptyJournal: JournalBackup = {
  version: 1,
  title: '',
  habits: [],
  preferences: journalDefaults
};

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function isDate(value: unknown): boolean {
  if (typeof value !== 'string' || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value))
    return false;

  const date = new Date(value + 'T00:00:00Z');

  return (
    Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}

export function encodeJournal(backup: JournalBackup) {
  return JSON.stringify(backup, null, 2) + '\n';
}

export function decodeJournal(contents: string): JournalBackup {
  const data: unknown = JSON.parse(contents.replace(/^\uFEFF/, ''));
  const invalid = 'Choose a valid Kournal JSON file.';

  if (
    !isObject(data) ||
    data.version !== 1 ||
    typeof data.title !== 'string' ||
    !Array.isArray(data.habits) ||
    !isObject(data.preferences)
  )
    throw new Error(invalid);

  const { dateFormat, firstDay, startOfDay, birthDate, lifeSpan } = {
    ...journalDefaults,
    ...data.preferences
  };

  if (
    !['system', 'dmy', 'mdy', 'ymd'].includes(dateFormat) ||
    ![0, 1, 6].includes(firstDay) ||
    typeof startOfDay !== 'string' ||
    !/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(startOfDay) ||
    (birthDate !== '' && !isDate(birthDate)) ||
    !Number.isInteger(lifeSpan) ||
    lifeSpan < 1 ||
    lifeSpan > 150
  )
    throw new Error(invalid);

  const ids = new Set<string>();
  const habits = data.habits.map((habit: unknown) => {
    if (
      !isObject(habit) ||
      typeof habit.id !== 'string' ||
      !habit.id ||
      ids.has(habit.id) ||
      typeof habit.name !== 'string' ||
      !habit.name.trim() ||
      typeof habit.description !== 'string' ||
      typeof habit.frequency !== 'string' ||
      !Object.hasOwn(frequencies, habit.frequency) ||
      typeof habit.times !== 'number' ||
      typeof habit.days !== 'number' ||
      !Number.isInteger(habit.times) ||
      !Number.isInteger(habit.days) ||
      habit.times < 1 ||
      habit.days < habit.times ||
      habit.days > 2147483647 ||
      typeof habit.order !== 'string' ||
      typeof habit.archived !== 'boolean' ||
      !isObject(habit.records) ||
      Object.entries(habit.records).some(
        ([day, status]) =>
          !isDate(day) ||
          !['done', 'missed', 'skipped'].some((value) => value === status)
      )
    )
      throw new Error(invalid);

    ids.add(habit.id);

    return {
      id: habit.id,
      name: habit.name,
      description: habit.description,
      color:
        typeof habit.color === 'string' &&
        Object.hasOwn(habitColors, habit.color)
          ? (habit.color as Habit['color'])
          : defaultHabitColor,
      frequency: habit.frequency as Habit['frequency'],
      times: habit.times,
      days: habit.days,
      order: habit.order,
      archived: habit.archived,
      records: habit.records as Habit['records']
    };
  });

  return {
    version: 1,
    title: data.title,
    habits,
    preferences: { dateFormat, firstDay, startOfDay, birthDate, lifeSpan }
  };
}
