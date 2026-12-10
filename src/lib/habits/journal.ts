import { createContext } from 'svelte';
import type { Habit, HabitChange } from './model';

export const [getJournal, setJournal] = createContext<{
  readonly habits: Habit[];
  readonly today: string;
  readonly title: string;
  changeHabit: (change: HabitChange) => Promise<boolean>;
  renameHabitTitle: (title: string) => Promise<boolean>;
}>();
