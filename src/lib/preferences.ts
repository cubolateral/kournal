export const deviceDefaults = {
  language: 'system' as 'system' | 'en' | 'pt-BR',
  appearance: 'dark' as 'system' | 'light' | 'dark',
  motion: 'system' as 'system' | 'reduce' | 'full',
  rememberFilters: false
};

export const journalDefaults = {
  dateFormat: 'system' as 'system' | 'dmy' | 'mdy' | 'ymd',
  firstDay: 1 as 0 | 1 | 6,
  startOfDay: '00:00',
  birthDate: '',
  lifeSpan: 90
};

export type DevicePreferences = typeof deviceDefaults;
export type JournalPreferences = typeof journalDefaults;

export function readLocal<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback;
  } catch {
    return fallback;
  }
}

export function writeLocal(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // The preference still applies to the current session.
  }
}

export function displayDate(
  key: string,
  locale: string,
  format: JournalPreferences['dateFormat'],
  options: Intl.DateTimeFormatOptions = { dateStyle: 'medium' }
) {
  const date = new Date(key + 'T00:00:00Z');

  if (
    format !== 'system' &&
    (options.dateStyle || (options.year && options.month && options.day))
  ) {
    const [year, month, day] = key.split('-');

    if (format === 'dmy') return day + '/' + month + '/' + year;
    if (format === 'mdy') return month + '/' + day + '/' + year;

    return key;
  }

  const formatter = new Intl.DateTimeFormat(locale, {
    ...options,
    timeZone: 'UTC'
  });

  if (locale !== 'pt-BR') return formatter.format(date);

  return formatter
    .formatToParts(date)
    .map(({ type, value }) => {
      if (type !== 'weekday' && type !== 'month') return value;

      // Match the title case and punctuation used by the English calendar labels.
      return (
        value.charAt(0).toLocaleUpperCase(locale) +
        value.slice(1).replace(/\.$/, '')
      );
    })
    .join('');
}
