<script lang="ts">
  import { invoke, isTauri } from '@tauri-apps/api/core';
  import { onMount, tick } from 'svelte';
  import { afterNavigate, beforeNavigate } from '$app/navigation';
  import { asset, resolve } from '$app/paths';
  import { page } from '$app/state';
  import { createBackNavigation } from './back-navigation.svelte';
  import {
    decodeJournal,
    emptyJournal,
    encodeJournal,
    type JournalBackup
  } from '$lib/habits/backup';
  import { setJournal } from '$lib/habits/journal';
  import Notifications from '$lib/Notifications.svelte';
  import {
    createNotifications,
    setNotifications
  } from '$lib/notifications.svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { setSettings } from '$lib/settings';
  import {
    deviceDefaults,
    journalDefaults,
    readLocal,
    writeLocal,
    displayDate,
    type JournalPreferences
  } from '$lib/preferences';
  import { translate } from '$lib/translations';
  import '../app.css';
  import {
    applyHabitChange,
    journalDay,
    sampleHabits,
    type Habit,
    type HabitChange
  } from '$lib/habits/model';

  type LoadStatus = 'loading' | 'ready' | 'failed';

  let { children } = $props();

  const visualMode = import.meta.env.DEV && import.meta.env.MODE === 'ui';
  const native = isTauri();
  const android = native && /Android/i.test(navigator.userAgent);
  const desktop = native && !/Android|iPhone|iPad/i.test(navigator.userAgent);
  let habits = $state.raw<Habit[]>([]);
  let habitTitle = $state('');
  let now = $state<Date>();
  let device = $state(deviceDefaults);
  let journalPreferences = $state(journalDefaults);
  let systemLanguage = $state<'pt-BR' | 'en'>('en');
  let windowRequested = false;
  let androidStartupRequested = false;
  let desktopRevealed = $state(false);
  let habitsStatus = $state<LoadStatus>('loading');
  let journalWrites = Promise.resolve();
  let deviceWrites = Promise.resolve();
  let error = $state('');
  let openHabitId = $state<string | null>(null);
  const notifications = setNotifications(createNotifications());
  const back = createBackNavigation({
    android,
    desktop,
    flushWrites: () => Promise.all([journalWrites, deviceWrites]),
    showExitPrompt: (duration) =>
      notifications.show(t('Press Back again to exit Kournal.'), duration)
  });
  const scrollPositions = new Map<string, { top: number; left: number }>();

  const locale = $derived(
    device.language === 'system' ? systemLanguage : device.language
  );
  const systemDark = new MediaQuery('prefers-color-scheme: dark');
  const appearance = $derived(device.appearance);
  const theme = $derived(
    appearance === 'system'
      ? systemDark.current
        ? 'dark'
        : 'light'
      : appearance
  );
  const reducedMotion = $derived(device.reduceMotion);
  const today = $derived(
    now ? journalDay(now, journalPreferences.startOfDay) : ''
  );
  const mounted = $derived(now !== undefined);

  const onCalendar = $derived(page.route.id === '/calendar');
  const onSettings = $derived(page.route.id === '/settings');
  const onLife = $derived(page.route.id === '/life');
  const onTimeline = $derived(onCalendar || onLife);
  const onHome = $derived(
    !onTimeline && (page.route.id === '/' || page.route.id === '/habits')
  );
  const homeHref = $derived(
    !onHome && openHabitId && habits.some((habit) => habit.id === openHabitId)
      ? resolve('/habits') + '/?' + new URLSearchParams({ id: openHabitId })
      : resolve('/')
  );
  const startupReady = $derived(mounted && habitsStatus !== 'loading');
  const startupVisible = $derived(!desktop || desktopRevealed);

  $effect(() => {
    if (!mounted) return;

    const root = document.documentElement;

    root.lang = locale;
    root.dataset.theme = android && !startupReady ? 'dark' : theme;
    root.dataset.motion = reducedMotion ? 'reduce' : 'full';
  });

  $effect(() => {
    if (!android || !startupReady || androidStartupRequested) return;

    androidStartupRequested = true;
    void Promise.allSettled([
      document.fonts.load('400 1em Hack'),
      document.fonts.load('700 1em Hack')
    ]).then(() =>
      invoke('android_startup_content_ready', {
        animate: !reducedMotion
      }).catch(console.error)
    );
  });

  $effect(() => {
    if (!desktop || !startupReady || windowRequested) return;

    let active = true;
    let frame = 0;
    let timer = 0;

    function showWindow() {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      windowRequested = true;

      const body = document.body;
      const wasHidden = document.hidden;

      if (wasHidden) body.style.visibility = 'hidden';

      void invoke('show_main_window', {
        light: document.documentElement.dataset.theme === 'light'
      })
        .catch(console.error)
        .finally(() => {
          if (!wasHidden) {
            desktopRevealed = true;
            return;
          }

          // The compositor can resize the viewport when the window is mapped.
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              requestAnimationFrame(() => {
                body.style.removeProperty('visibility');
                desktopRevealed = true;
              });
            });
          });
        });
    }

    void Promise.allSettled([
      document.fonts.load('400 1em Hack'),
      document.fonts.load('700 1em Hack')
    ]).then(() => {
      if (!active) return;

      // Give the canvas time to paint, even if the hidden WebView defers frames.
      timer = window.setTimeout(showWindow, 150);
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(showWindow);
      });
    });

    return () => {
      active = false;
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  });

  function t(message: string, values?: Record<string, string | number>) {
    return translate(locale, message, values);
  }

  function homeKey(route: string | null | undefined, url: URL | undefined) {
    if (route === '/') return '';

    if (route === '/habits') return url?.searchParams.get('id') ?? undefined;
  }

  beforeNavigate(({ from }) => {
    back.clearExitPrompt();
    const key = homeKey(from?.route.id, from?.url);

    if (key === undefined) return;

    openHabitId = key || null;
    scrollPositions.set(key, {
      top: window.scrollY,
      left:
        document.querySelector<HTMLElement>('main [data-history-scroll]')
          ?.scrollLeft ?? 0
    });
  });

  afterNavigate(async ({ to, type }) => {
    const key = homeKey(to?.route.id, to?.url);

    if (key === undefined) return;

    openHabitId = key || null;
    const position = scrollPositions.get(key);

    if (!position || type === 'popstate') return;

    await tick();
    requestAnimationFrame(() => {
      if (
        homeKey(page.route.id, page.url) === key &&
        scrollPositions.get(key) === position
      )
        window.scrollTo({ top: position.top, behavior: 'instant' });
    });
  });

  onMount(() => {
    // The native app navigates to destinations instead of traversing WebView history.
    if (native) document.body.dataset.sveltekitReplacestate = 'true';
    const stopBack = back.mount();

    now = new Date();
    systemLanguage = navigator.language.toLowerCase().startsWith('pt')
      ? 'pt-BR'
      : 'en';
    restoreDevice(readLocal('kournal-device', {}));

    const timer = window.setInterval(() => (now = new Date()), 1000);

    if (native && !visualMode) void loadLocalData();
    else {
      if (visualMode)
        habits = sampleHabits(journalDay(now, journalDefaults.startOfDay));
      habitsStatus = 'ready';
    }

    return () => {
      if (native) delete document.body.dataset.sveltekitReplacestate;
      stopBack();
      notifications.clear();

      window.clearInterval(timer);
    };
  });

  function restoreDevice(
    saved: Partial<typeof deviceDefaults> & {
      motion?: 'system' | 'reduce' | 'full';
    }
  ) {
    const { motion, ...savedPreferences } = saved;

    device = {
      ...deviceDefaults,
      ...savedPreferences,
      appearance: saved.appearance ?? localStorageTheme(),
      reduceMotion: saved.reduceMotion ?? motion === 'reduce'
    };
  }

  async function loadLocalData() {
    const [savedDevice, savedJournal] = await Promise.allSettled([
      invoke<string | null>('load_device_preferences'),
      invoke<string | null>('load_journal')
    ]);

    try {
      if (savedDevice.status === 'rejected') throw savedDevice.reason;
      if (savedDevice.value) {
        restoreDevice(JSON.parse(savedDevice.value));
        writeLocal('kournal-device', device);
      }
    } catch {
      error = 'Could not load your settings. Reopen Kournal to try again.';
    }

    try {
      if (savedJournal.status === 'rejected') throw savedJournal.reason;
      if (savedJournal.value !== null)
        applyJournal(decodeJournal(savedJournal.value));

      habitsStatus = 'ready';
    } catch {
      habitsStatus = 'failed';
      error = 'Could not load your journal. You can restore it in Settings.';
    }
  }

  function localStorageTheme() {
    try {
      return localStorage.getItem('kournal-theme') === 'light'
        ? 'light'
        : 'dark';
    } catch {
      return 'dark';
    }
  }

  function changeDevice(patch: Partial<typeof deviceDefaults>) {
    device = { ...device, ...patch };
    writeLocal('kournal-device', device);
    if (patch.rememberFilters === false) writeLocal('kournal-filters', null);
    if (!native || visualMode) return;

    const contents = JSON.stringify(device);

    deviceWrites = deviceWrites
      .then(() => invoke<void>('save_device_preferences', { contents }))
      .catch(() => {
        error = 'Could not save your settings. Try again.';
      });
  }

  function currentJournal(): JournalBackup {
    return {
      ...emptyJournal,
      title: habitTitle,
      habits,
      preferences: journalPreferences
    };
  }

  function applyJournal(backup: JournalBackup) {
    habits = backup.habits;
    habitTitle = backup.title;
    journalPreferences = backup.preferences;
  }

  function updateJournal(
    update: (backup: JournalBackup) => JournalBackup,
    importing = false
  ) {
    const write = journalWrites.then(async () => {
      if (!importing && habitsStatus !== 'ready') return false;

      try {
        const backup = update(currentJournal());

        if (native && !visualMode)
          await invoke('save_journal', {
            contents: encodeJournal(backup),
            importing
          });

        applyJournal(backup);
        habitsStatus = 'ready';
        error = '';

        return true;
      } catch {
        if (!importing) error = 'Could not save your changes. Try again.';

        return false;
      }
    });

    journalWrites = write.then(() => {});

    return write;
  }

  function changeJournal(patch: Partial<JournalPreferences>) {
    return updateJournal((backup) => ({
      ...backup,
      preferences: { ...backup.preferences, ...patch }
    }));
  }

  function changeHabit(change: HabitChange) {
    return updateJournal((backup) => ({
      ...backup,
      habits: applyHabitChange(backup.habits, change)
    }));
  }

  function renameHabitTitle(title: string) {
    return updateJournal((backup) => ({ ...backup, title }));
  }

  setSettings({
    get device() {
      return device;
    },
    get journal() {
      return journalPreferences;
    },
    get locale() {
      return locale;
    },
    get reducedMotion() {
      return reducedMotion;
    },
    get canEditJournal() {
      return habitsStatus === 'ready';
    },
    get canExport() {
      return habitsStatus === 'ready';
    },
    filterStorageKey: 'kournal-filters',
    changeDevice,
    changeJournal,
    exportJournal: async () => {
      await journalWrites;

      return encodeJournal(currentJournal());
    },
    importJournal: (backup) => updateJournal(() => backup, true),
    t,
    date: (key, options) =>
      displayDate(key, locale, journalPreferences.dateFormat, options)
  });

  setJournal({
    get habits() {
      return habits;
    },
    get today() {
      return today;
    },
    get title() {
      return habitTitle || t('Habits');
    },
    historyScroll: (habitId = '') => scrollPositions.get(habitId)?.left ?? 0,
    changeHabit,
    renameHabitTitle
  });

  function preventBrowserAction(event: Event) {
    event.preventDefault();
  }

  function rejectDrop(event: DragEvent) {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'none';
  }

  function preventDesktopMouseAction(event: MouseEvent) {
    // Wry checks mouseup cancellation before handling the side buttons.
    if (!desktop || (event.button !== 1 && event.button < 3)) return;

    event.preventDefault();
    if (event.type === 'mouseup' && event.button === 3)
      back.handleAppBack('desktop');
  }

  function preventDesktopLinkAction(event: MouseEvent) {
    if (
      desktop &&
      (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) &&
      event.target instanceof Element &&
      event.target.closest('a[href]')
    )
      event.preventDefault();
  }
</script>

<svelte:head>
  <title>Kournal</title>
  <link rel="icon" type="image/png" href={asset('/icon.png')} />
  <meta
    name="description"
    content="A personal bullet journal and habit tracker."
  />
</svelte:head>

<svelte:window
  oncontextmenu={preventBrowserAction}
  ondragstart={preventBrowserAction}
  ondragover={rejectDrop}
  ondrop={preventBrowserAction}
  onmousedown={preventDesktopMouseAction}
  onmouseup={preventDesktopMouseAction}
  onauxclick={preventDesktopMouseAction}
  onclick={preventDesktopLinkAction}
  onkeydown={back.handleNavigationKey}
/>

{#if startupReady}
  <main
    class="shell page-frame with-navigation startup-content"
    class:startup-visible={startupVisible}
    class:timeline-frame={onTimeline}
  >
    {#if error}
      <p
        class="mb-4 rounded-(--ui-radius) border border-line bg-panel px-4 py-3 text-sm text-missed"
        role="alert"
      >
        {t(error)}
      </p>
    {/if}

    {#if habitsStatus === 'ready' || onSettings}
      {@render children()}
    {/if}
  </main>

  <Notifications {notifications} />

  <nav
    class="bottom-navigation startup-content fixed inset-x-0 bottom-0 z-10 flex justify-center bg-page pb-[env(safe-area-inset-bottom)]"
    class:startup-visible={startupVisible}
    aria-label={t('Main navigation')}
  >
    <a
      class="nav-link hover:text-ink"
      class:text-ink={onHome}
      class:text-muted={!onHome}
      href={homeHref}
      aria-current={onHome ? 'page' : undefined}
    >
      <span>{t('Journal')}</span>
    </a>
    <a
      class="nav-link hover:text-ink"
      class:text-ink={onCalendar}
      class:text-muted={!onCalendar}
      href={resolve('/calendar') + '/'}
      aria-current={onCalendar ? 'page' : undefined}
    >
      <span>{t('Year')}</span>
    </a>
    <a
      class="nav-link hover:text-ink"
      class:text-ink={onLife}
      class:text-muted={!onLife}
      href={resolve('/life') + '/'}
      aria-current={onLife ? 'page' : undefined}
    >
      <span>{t('Life')}</span>
    </a>
    <a
      class="nav-link hover:text-ink"
      class:text-ink={onSettings}
      class:text-muted={!onSettings}
      href={resolve('/settings') + '/'}
      aria-current={onSettings ? 'page' : undefined}
    >
      <span>{t('Settings')}</span>
    </a>
  </nav>
{/if}

<style>
  .startup-content:not(.startup-visible) {
    opacity: 0;
    visibility: hidden;
  }

  .startup-visible {
    animation: startup-fade var(--motion-settle);
  }

  @keyframes startup-fade {
    from {
      opacity: 0;
    }
  }

  .bottom-navigation::before {
    content: '';
    position: absolute;
    inset-inline: 0;
    inset-block-end: 100%;
    block-size: 1.125rem;
    background: linear-gradient(to top, var(--page), transparent);
    pointer-events: none;
  }

  .nav-link {
    display: inline-flex;
    flex-grow: 1;
    align-items: center;
    justify-content: center;
    block-size: 3.5rem;
    min-inline-size: 0;
    padding-inline: clamp(0.125rem, 1vw, 0.5rem);
    font-size: 0.875rem;
    text-align: center;
    overflow-wrap: anywhere;
    transition: color var(--motion-feedback);
  }

  @media (min-width: 40rem) {
    .nav-link {
      flex: 1;
    }
  }

  .with-navigation {
    padding-bottom: calc(
      3.5rem + env(safe-area-inset-bottom) + var(--page-block-gutter)
    );
  }

  .timeline-frame {
    display: flex;
    flex-direction: column;
  }
</style>
