<script lang="ts">
  import { invoke, isTauri } from '@tauri-apps/api/core';
  import { onMount, tick } from 'svelte';
  import { afterNavigate, beforeNavigate } from '$app/navigation';
  import type { User } from 'firebase/auth';
  import { asset, resolve } from '$app/paths';
  import { page } from '$app/state';
  import { setJournal } from '$lib/habits/journal';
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
  const desktop = isTauri();
  let client: typeof import('$lib/firebase') | undefined = $state();
  let account = $state.raw<User | null>(null);
  let habits = $state.raw<Habit[]>([]);
  let habitTitle = $state('');
  let now = $state<Date>();
  let device = $state(deviceDefaults);
  let journalPreferences = $state(journalDefaults);
  let systemLanguage = $state<'pt-BR' | 'en'>('en');
  let windowRequested = false;
  let loadingSession = $state(!visualMode);
  let habitsStatus = $state<LoadStatus>('ready');
  let preferencesStatus = $state<LoadStatus>('ready');
  let googleConfigured = $state(false);
  let authPending = $state(false);
  let error = $state('');
  let openHabitId = $state<string | null>(null);
  const scrollPositions = new Map<string, { top: number; left: number }>();

  const locale = $derived(
    device.language === 'system' ? systemLanguage : device.language
  );
  const systemDark = new MediaQuery('prefers-color-scheme: dark');
  const reducedMotion = $derived(device.reduceMotion);
  const today = $derived(
    now ? journalDay(now, journalPreferences.startOfDay) : ''
  );
  const mounted = $derived(now !== undefined);

  const showNavigation = $derived(visualMode || Boolean(account));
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
  const startupReady = $derived(
    mounted &&
      !loadingSession &&
      habitsStatus !== 'loading' &&
      preferencesStatus !== 'loading'
  );

  $effect(() => {
    if (!mounted) return;

    const root = document.documentElement;

    root.lang = locale;
    root.dataset.theme =
      device.appearance === 'system'
        ? systemDark.current
          ? 'dark'
          : 'light'
        : device.appearance;
    root.dataset.motion = reducedMotion ? 'reduce' : 'full';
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
          if (!wasHidden) return;

          // The compositor can resize the viewport when the window is mapped.
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              requestAnimationFrame(() =>
                body.style.removeProperty('visibility')
              );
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
    // Desktop navigation uses the app controls, even if the WebView handles Back itself.
    if (desktop) document.body.dataset.sveltekitReplacestate = 'true';

    now = new Date();
    systemLanguage = navigator.language.toLowerCase().startsWith('pt')
      ? 'pt-BR'
      : 'en';
    const saved = readLocal<
      Partial<typeof deviceDefaults> & { motion?: 'system' | 'reduce' | 'full' }
    >('kournal-device', {});
    const appearance = saved.appearance;
    const { motion, ...savedPreferences } = saved;

    device = {
      ...deviceDefaults,
      ...savedPreferences,
      appearance:
        appearance === 'system' ||
        appearance === 'dark' ||
        appearance === 'light'
          ? appearance
          : localStorageTheme(),
      reduceMotion:
        typeof saved.reduceMotion === 'boolean'
          ? saved.reduceMotion
          : motion === 'reduce'
    };
    if (visualMode)
      habits = sampleHabits(journalDay(now, journalDefaults.startOfDay));

    const timer = window.setInterval(() => (now = new Date()), 1000);

    let active = true;
    let unsubscribeAuth: (() => void) | undefined;

    if (!visualMode) {
      import('$lib/firebase')
        .then(async (firebase) => {
          if (!active) return;

          client = firebase;
          if (!firebase.auth) {
            loadingSession = false;

            return;
          }

          googleConfigured = await firebase.googleSignInConfigured();
          if (!active) return;

          unsubscribeAuth = firebase.onAuthStateChanged(
            firebase.auth,
            (user) => {
              scrollPositions.clear();
              openHabitId = null;
              habits = [];
              habitTitle = '';
              journalPreferences = journalDefaults;
              preferencesStatus = user ? 'loading' : 'ready';
              habitsStatus = user ? 'loading' : 'ready';
              error = '';
              account = user;
              loadingSession = false;
            }
          );
        })
        .catch(() => {
          if (!active) return;

          error = 'Could not start Google sign-in.';
          loadingSession = false;
        });
    }

    return () => {
      if (desktop) delete document.body.dataset.sveltekitReplacestate;

      active = false;
      unsubscribeAuth?.();
      window.clearInterval(timer);
    };
  });

  $effect(() => {
    const uid = account?.uid;

    if (!uid) return;

    let active = true;
    let unsubscribeHabits: (() => void) | undefined;
    let unsubscribePreferences: (() => void) | undefined;

    function failHabits() {
      if (!active || account?.uid !== uid) return;

      habitsStatus = 'failed';
      error = 'Could not load your habits. Reopen Kournal to try again.';
    }

    function failPreferences() {
      if (!active || account?.uid !== uid) return;

      preferencesStatus = 'failed';
      error = 'Could not load your settings. Reopen Kournal to try again.';
    }

    import('$lib/habits/firestore')
      .then(({ watchHabits, watchPreferences }) => {
        if (!active || account?.uid !== uid) return;

        unsubscribeHabits = watchHabits(
          uid,
          (entries) => {
            if (!active || account?.uid !== uid) return;

            habits = entries;
            habitsStatus = 'ready';
          },
          failHabits
        );
        unsubscribePreferences = watchPreferences(
          uid,
          ({ habitTitle: title, ...preferences }) => {
            if (!active || account?.uid !== uid) return;

            habitTitle = title;
            journalPreferences = preferences;
            preferencesStatus = 'ready';
          },
          failPreferences
        );
      })
      .catch(() => {
        if (!active || account?.uid !== uid) return;

        preferencesStatus = 'failed';
        failHabits();
      });

    return () => {
      active = false;
      unsubscribeHabits?.();
      unsubscribePreferences?.();
    };
  });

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
    if (patch.rememberFilters === false) writeLocal(filterStorageKey(), null);
  }

  async function changeJournal(patch: Partial<JournalPreferences>) {
    if (visualMode) {
      journalPreferences = { ...journalPreferences, ...patch };

      return;
    }

    const uid = account?.uid;

    if (!uid || preferencesStatus !== 'ready') return;

    error = '';
    try {
      const { writePreferences } = await import('$lib/habits/firestore');

      if (account?.uid === uid) await writePreferences(uid, patch);
    } catch {
      if (account?.uid === uid)
        error = 'Could not save your settings. Try again.';
    }
  }

  function filterStorageKey() {
    return 'kournal-filters-' + (account?.uid ?? 'preview');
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
    get account() {
      return account;
    },
    get authPending() {
      return authPending;
    },
    get canEditJournal() {
      return visualMode || Boolean(account && preferencesStatus === 'ready');
    },
    get canExport() {
      return (
        visualMode ||
        Boolean(
          account && habitsStatus === 'ready' && preferencesStatus === 'ready'
        )
      );
    },
    get filterStorageKey() {
      return filterStorageKey();
    },
    changeDevice,
    changeJournal,
    signOut: changeSession,
    t,
    date: (key, options) =>
      displayDate(key, locale, journalPreferences.dateFormat, options)
  });

  async function changeSession() {
    if (!client?.auth || authPending) return;

    authPending = true;
    error = '';
    try {
      if (account) {
        await client.signOut(client.auth);
      } else {
        await client.signInWithGoogle(client.auth);
      }
    } catch (cause) {
      error = account
        ? 'Could not sign out.'
        : typeof cause === 'string'
          ? cause
          : 'Could not sign in with Google.';
    } finally {
      authPending = false;
    }
  }

  async function changeHabit(change: HabitChange) {
    error = '';
    if (visualMode) {
      habits = applyHabitChange(habits, change);

      return true;
    }

    const uid = account?.uid;

    if (!uid) return false;

    try {
      const { writeHabit } = await import('$lib/habits/firestore');

      if (account?.uid !== uid) return false;

      await writeHabit(uid, change);

      return account?.uid === uid;
    } catch {
      if (account?.uid === uid)
        error = 'Could not save your changes. Try again.';
      return false;
    }
  }

  async function renameHabitTitle(value: string) {
    if (visualMode) {
      habitTitle = value;

      return true;
    }

    const uid = account?.uid;

    if (!uid) return false;

    try {
      const { writeHabitTitle } = await import('$lib/habits/firestore');

      if (account?.uid !== uid) return false;

      await writeHabitTitle(uid, value);
      if (account?.uid !== uid) return false;

      habitTitle = value;

      return true;
    } catch {
      if (account?.uid === uid)
        error = 'Could not save your changes. Try again.';
      return false;
    }
  }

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
    if (desktop && (event.button === 1 || event.button >= 3))
      event.preventDefault();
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

  function preventDesktopHistoryKey(event: KeyboardEvent) {
    if (
      desktop &&
      (event.key === 'BrowserBack' || event.key === 'BrowserForward')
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
  onkeydown={preventDesktopHistoryKey}
/>

<main
  class="shell page-frame"
  class:with-navigation={showNavigation}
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

  {#if loadingSession || (!onSettings && (habitsStatus !== 'ready' || (preferencesStatus === 'loading' && !error)))}
    {#if !error}
      <p class="text-sm text-muted" role="status">{t('Loading habits…')}</p>
    {/if}
  {:else if visualMode || account}
    {#key account?.uid}
      {@render children()}
    {/key}
  {:else}
    <h1 class="text-3xl font-bold tracking-tight">{t('Habits')}</h1>
    {#if client?.auth && googleConfigured}
      <button
        type="button"
        class="primary-button mt-6"
        onclick={changeSession}
        disabled={authPending}
      >
        {t(authPending ? 'Signing in…' : 'Continue with Google')}
      </button>
    {:else if !error}
      <p class="mt-4 text-sm text-muted">
        {t(
          client?.auth
            ? 'Configure Google desktop sign-in to sync your habits.'
            : 'Configure Firebase to sign in and sync your habits.'
        )}
      </p>
    {/if}
  {/if}
</main>

{#if showNavigation}
  <nav
    class="bottom-navigation fixed inset-x-0 bottom-0 z-10 flex justify-center bg-page pb-[env(safe-area-inset-bottom)]"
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
