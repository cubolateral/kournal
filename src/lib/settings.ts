import { createContext } from 'svelte';
import type { JournalBackup } from './habits/backup';
import type { DevicePreferences, JournalPreferences } from './preferences';

export const [getSettings, setSettings] = createContext<{
  readonly device: DevicePreferences;
  readonly journal: JournalPreferences;
  readonly locale: 'en' | 'pt-BR';
  readonly reducedMotion: boolean;
  readonly canEditJournal: boolean;
  readonly canExport: boolean;
  readonly filterStorageKey: string;
  changeDevice: (patch: Partial<DevicePreferences>) => void;
  changeJournal: (patch: Partial<JournalPreferences>) => void;
  exportJournal: () => Promise<string>;
  importJournal: (backup: JournalBackup) => Promise<boolean>;
  t: (message: string, values?: Record<string, string | number>) => string;
  date: (key: string, options?: Intl.DateTimeFormatOptions) => string;
}>();
