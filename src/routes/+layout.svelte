<script lang="ts">
  import LogOut from '@lucide/svelte/icons/log-out';
  import Moon from '@lucide/svelte/icons/moon';
  import Sun from '@lucide/svelte/icons/sun';
  import { isTauri } from '@tauri-apps/api/core';
  import { onMount, tick } from 'svelte';
  import { afterNavigate, beforeNavigate } from '$app/navigation';
  import type { User } from 'firebase/auth';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { setJournal } from '$lib/habits/journal';
  import '../app.css';

  let { children } = $props();

  import {
    applyHabitChange,
    dayKey,
    sampleHabits,
    type Habit,
    type HabitChange
  } from '$lib/habits/model';

  const visualMode = import.meta.env.DEV && import.meta.env.MODE === 'ui';
  const desktop = isTauri();
  let client: typeof import('$lib/firebase') | undefined = $state();
  let account = $state.raw<User | null>(null);
  let habits = $state.raw<Habit[]>([]);
  let habitTitle = $state('Habits');
  let today = $state('');
  let theme = $state<'dark' | 'light'>('dark');
  let loading = $state(!visualMode);
  let loadingHabits = $state(false);
  let googleConfigured = $state(false);
  let authPending = $state(false);
  let error = $state('');
  const showNavigation = $derived(visualMode || Boolean(account));
  const onCalendar = $derived(page.route.id === '/calendar');
  const onLife = $derived(page.route.id === '/life');
  const onTimeline = $derived(onCalendar || onLife);

  const scrollPositions = new Map<string, { top: number; left: number }>();
  let openHabitId = $state<string | null>(null);
  const onHome = $derived(
    !onTimeline && (page.route.id === '/' || page.route.id === '/habits')
  );
  const homeHref = $derived(
    onTimeline &&
      openHabitId &&
      habits.some((habit) => habit.id === openHabitId)
      ? resolve('/habits') + '/?' + new URLSearchParams({ id: openHabitId })
      : resolve('/')
  );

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

    today = dayKey(new Date());
    if (visualMode) {
      habits = sampleHabits(today);
    } else {
      try {
        if (localStorage.getItem('kournal-theme') === 'light')
          setTheme('light');
      } catch {
        // The switch still works when browser storage is unavailable.
      }
    }

    const timer = window.setInterval(
      () => (today = dayKey(new Date())),
      30_000
    );

    let active = true;
    let unsubscribeAuth: (() => void) | undefined;

    if (!visualMode) {
      import('$lib/firebase')
        .then(async (firebase) => {
          if (!active) return;

          client = firebase;
          if (!firebase.auth) {
            loading = false;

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
              habitTitle = 'Habits';
              error = '';
              account = user;
              loading = false;
              loadingHabits = Boolean(user);
            }
          );
        })
        .catch(() => {
          if (!active) return;

          error = 'Could not start Google sign-in.';
          loading = false;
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
    let unsubscribeTitle: (() => void) | undefined;
    const fail = () => {
      if (!active || account?.uid !== uid) return;

      loadingHabits = true;
      error = 'Could not load your habits. Reopen Kournal to try again.';
    };

    import('$lib/habits/firestore')
      .then(({ watchHabits, watchHabitTitle }) => {
        if (!active || account?.uid !== uid) return;

        unsubscribeHabits = watchHabits(
          uid,
          (entries) => {
            if (!active || account?.uid !== uid) return;

            habits = entries;
            loadingHabits = false;
          },
          fail
        );
        unsubscribeTitle = watchHabitTitle(
          uid,
          (value) => {
            if (!active || account?.uid !== uid) return;

            habitTitle = value;
          },
          fail
        );
      })
      .catch(fail);

    return () => {
      active = false;
      unsubscribeHabits?.();
      unsubscribeTitle?.();
    };
  });

  function setTheme(value: 'dark' | 'light') {
    theme = value;
    document.documentElement.dataset.theme = value;
    if (visualMode) return;

    try {
      localStorage.setItem('kournal-theme', value);
    } catch {
      // The theme still applies to the current page.
    }
  }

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
      return habitTitle;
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

<header class="bg-page">
  <div class="shell flex min-h-16 items-center justify-between gap-3">
    <span class="text-base font-bold tracking-tight">Kournal</span>

    <div class="flex items-center gap-2">
      {#if visualMode}
        <span class="mr-1 text-xs text-muted">Offline preview</span>
      {/if}
      <button
        type="button"
        class="icon-button"
        aria-label={theme === 'dark'
          ? 'Switch to light theme'
          : 'Switch to dark theme'}
        title={theme === 'dark'
          ? 'Switch to light theme'
          : 'Switch to dark theme'}
        onclick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
      >
        {#if theme === 'dark'}
          <Sun size={18} />
        {:else}
          <Moon size={18} />
        {/if}
      </button>
      {#if account}
        <button
          type="button"
          class="icon-button"
          aria-label="Sign out"
          title="Sign out"
          onclick={changeSession}
          disabled={authPending}
        >
          <LogOut size={17} />
        </button>
      {/if}
    </div>
  </div>
</header>

<main
  class="shell page-frame"
  class:with-navigation={showNavigation}
  class:timeline-frame={onTimeline}
>
  {#if error}
    <p
      class="mb-4 rounded-lg border border-line bg-panel px-4 py-3 text-sm text-missed"
      role="alert"
    >
      {error}
    </p>
  {/if}

  {#if loading || loadingHabits}
    {#if !error}
      <p class="text-sm text-muted" role="status">Loading habits…</p>
    {/if}
  {:else if visualMode || account}
    {#key account?.uid}
      {@render children()}
    {/key}
  {:else}
    <h1 class="text-3xl font-bold tracking-tight">Habits</h1>
    {#if client?.auth && googleConfigured}
      <button
        type="button"
        class="primary-button mt-6"
        onclick={changeSession}
        disabled={authPending}
      >
        {authPending ? 'Signing in…' : 'Continue with Google'}
      </button>
    {:else if !error}
      <p class="mt-4 text-sm text-muted">
        {client?.auth
          ? 'Configure Google desktop sign-in to sync your habits.'
          : 'Configure Firebase to sign in and sync your habits.'}
      </p>
    {/if}
  {/if}
</main>

{#if showNavigation}
  <nav
    class="bottom-navigation fixed inset-x-0 bottom-0 z-10 flex justify-center bg-page pb-[env(safe-area-inset-bottom)]"
    aria-label="Main navigation"
  >
    <a
      class="inline-flex h-14 flex-1 items-center justify-center px-3 text-sm hover:text-ink"
      class:text-ink={onHome}
      class:text-muted={!onHome}
      href={homeHref}
      aria-current={onHome ? 'page' : undefined}
    >
      <span>Home</span>
    </a>
    <a
      class="inline-flex h-14 flex-1 items-center justify-center px-3 text-sm hover:text-ink"
      class:text-ink={onCalendar}
      class:text-muted={!onCalendar}
      href={resolve('/calendar') + '/'}
      aria-current={onCalendar ? 'page' : undefined}
    >
      <span>Year</span>
    </a>
    <a
      class="inline-flex h-14 flex-1 items-center justify-center px-3 text-sm hover:text-ink"
      class:text-ink={onLife}
      class:text-muted={!onLife}
      href={resolve('/life') + '/'}
      aria-current={onLife ? 'page' : undefined}
    >
      <span>Life</span>
    </a>
  </nav>
{/if}

<style>
  .bottom-navigation a {
    transition: color 240ms ease;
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

  @media (prefers-reduced-motion: reduce) {
    .bottom-navigation a {
      transition: none;
    }
  }
</style>
