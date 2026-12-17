import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { page } from '$app/state';
import { exit, onBackButtonPress } from '@tauri-apps/api/app';

function dismissBackLayer() {
  const focused = document.activeElement;
  const modal = Array.from(
    document.querySelectorAll<HTMLDialogElement>('dialog:modal')
  ).at(-1);
  const popover = Array.from(
    (modal ?? document).querySelectorAll<HTMLElement>(':popover-open')
  ).at(-1);

  if (popover) {
    if (popover.dispatchEvent(new Event('cancel', { cancelable: true })))
      popover.hidePopover();

    return true;
  }

  if (
    focused instanceof HTMLElement &&
    (focused.isContentEditable ||
      focused.matches('input:read-write, textarea, select'))
  ) {
    focused.blur();

    return true;
  }

  if (!modal) return false;

  if (typeof modal.requestClose === 'function') modal.requestClose();
  else if (modal.dispatchEvent(new Event('cancel', { cancelable: true })))
    modal.close();

  return true;
}

export function createBackNavigation({
  android,
  desktop,
  flushWrites,
  showExitPrompt
}: {
  android: boolean;
  desktop: boolean;
  flushWrites: () => Promise<unknown>;
  showExitPrompt: (duration: number) => () => void;
}) {
  const exitDelay = 2000;
  let exitDeadline = 0;
  let dismissExitPrompt: (() => void) | undefined;
  let backPending = false;

  function mount() {
    let disposed = false;
    const listener = android
      ? onBackButtonPress(() => {
          if (!disposed) handleAppBack('android');
        })
      : undefined;

    void listener?.catch((error) =>
      console.error('Could not handle Android Back', error)
    );

    return () => {
      disposed = true;
      clearExitPrompt();
      void listener?.then(
        (subscription) =>
          subscription
            .unregister()
            .catch((error) =>
              console.error('Could not remove Android Back listener', error)
            ),
        () => {}
      );
    };
  }

  function clearExitPrompt() {
    exitDeadline = 0;
    dismissExitPrompt?.();
    dismissExitPrompt = undefined;
  }

  async function exitAfterSaving() {
    clearExitPrompt();
    backPending = true;

    try {
      await flushWrites();
      await exit();
    } catch (error) {
      console.error('Could not exit Kournal', error);
    } finally {
      backPending = false;
    }
  }

  function handleAppBack(source: 'android' | 'desktop' | 'escape') {
    if (backPending) return true;

    if (dismissBackLayer()) {
      clearExitPrompt();
      return true;
    }

    const route = page.route.id;
    if (route !== '/' && (source !== 'escape' || route === '/habits')) {
      clearExitPrompt();
      backPending = true;
      void goto(resolve('/'), { replaceState: true })
        .catch((error) =>
          console.error('Could not return to the journal', error)
        )
        .finally(() => (backPending = false));

      return true;
    }

    if (source !== 'android') return false;

    const now = performance.now();
    if (now < exitDeadline) void exitAfterSaving();
    else {
      clearExitPrompt();
      exitDeadline = now + exitDelay;
      dismissExitPrompt = showExitPrompt(exitDelay);
    }

    return true;
  }

  function handleNavigationKey(event: KeyboardEvent) {
    if (!desktop || event.defaultPrevented || event.isComposing) return;

    const alt =
      event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
    const back =
      event.key === 'BrowserBack' || (alt && event.key === 'ArrowLeft');
    const forward =
      event.key === 'BrowserForward' || (alt && event.key === 'ArrowRight');

    if (back || forward) {
      event.preventDefault();
      if (back && !event.repeat) handleAppBack('desktop');
    } else if (
      event.key === 'Escape' &&
      (event.repeat || handleAppBack('escape'))
    ) {
      event.preventDefault();
    }
  }

  return {
    mount,
    clearExitPrompt,
    handleAppBack,
    handleNavigationKey
  };
}
