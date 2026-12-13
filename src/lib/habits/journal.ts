import { createContext } from 'svelte';
import type { Habit, HabitChange } from './model';

export const [getJournal, setJournal] = createContext<{
  readonly habits: Habit[];
  readonly today: string;
  readonly title: string;
  historyScroll: (habitId?: string) => number;
  changeHabit: (change: HabitChange) => Promise<boolean>;
  renameHabitTitle: (title: string) => Promise<boolean>;
}>();
