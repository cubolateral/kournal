<script lang="ts">
  import { browser } from '$app/environment';
  import { getSettings } from '$lib/settings';
  import X from '@lucide/svelte/icons/x';
  import { onMount, tick, type Snippet } from 'svelte';

  const { t } = getSettings();
  const android = browser && /Android/i.test(navigator.userAgent);
  const titleId = $props.id();

  let {
    title,
    busy = false,
    initialFocus,
    onClose,
    children
  }: {
    title: string;
    busy?: boolean;
    initialFocus?: HTMLElement;
    onClose: () => void;
    children: Snippet<[boolean]>;
  } = $props();

  let dialog: HTMLDialogElement;
  let heading: HTMLHeadingElement;
  let keyboardInset = $state(0);
  let dragStart:
    { id: number; x: number; y: number; target: Element } | undefined;
  let dragging = $state(false);
  let dragOffset = $state(0);
  let springBack = $state(false);
  let closing = $state(false);
  let pressedOutside = false;
  let pressedOutsideOptions = false;
  let suppressClick = false;

  onMount(() => {
    dialog.showModal();
    (android ? heading : (initialFocus ?? heading)).focus();

    const viewport = android ? window.visualViewport : null;
    if (!viewport) return;

    const updateKeyboardInset = () => {
      keyboardInset = Math.max(
        0,
        window.innerHeight - viewport.height - viewport.offsetTop
      );
    };

    updateKeyboardInset();
    viewport.addEventListener('resize', updateKeyboardInset);
    viewport.addEventListener('scroll', updateKeyboardInset);

    return () => {
      viewport.removeEventListener('resize', updateKeyboardInset);
      viewport.removeEventListener('scroll', updateKeyboardInset);
    };
  });

  export async function close() {
    if (busy || closing) return false;

    dialog.querySelector<HTMLElement>(':popover-open')?.hidePopover();
    closing = true;
    await tick();

    const transition = dialog
      .getAnimations()
      .find(
        (animation) =>
          animation instanceof CSSTransition &&
          animation.transitionProperty === (android ? 'translate' : 'opacity')
      );
    await transition?.finished.catch(() => {});

    dialog.close();
    onClose();

    return true;
  }

  function isOutside(event: MouseEvent) {
    if (event.target !== dialog) return false;

    const { left, right, top, bottom } = dialog.getBoundingClientRect();
    return (
      event.clientX < left ||
      event.clientX >= right ||
      event.clientY < top ||
      event.clientY >= bottom
    );
  }

  function rememberPointerDown(event: PointerEvent) {
    if (!event.isPrimary || event.button !== 0) return;

    const options = dialog.querySelector(':popover-open');

    suppressClick = false;
    dragStart = undefined;
    pressedOutside = isOutside(event);
    pressedOutsideOptions =
      !!options && !event.composedPath().includes(options);
    if (pressedOutsideOptions) event.preventDefault();

    if (android && !busy && !closing && !pressedOutside && !options) {
      dragStart = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        target: event.target as Element
      };
    }
  }

  function dismissOnClick(event: MouseEvent) {
    if (event.detail === 0) return;

    if (suppressClick || pressedOutsideOptions) {
      // The browser may have already hidden the popover on pointerup.
      event.preventDefault();
      event.stopPropagation();
      dialog.querySelector<HTMLElement>(':popover-open')?.hidePopover();
    } else if (pressedOutside && isOutside(event)) {
      void close();
    }
  }

  function cancel(event: Event) {
    event.preventDefault();

    const options = dialog.querySelector<HTMLElement>(':popover-open');
    if (options) options.hidePopover();
    else void close();
  }

  function canScroll(element: Element | null, distance: number) {
    if (!element) return false;

    return distance > 0
      ? element.scrollTop > 1
      : element.scrollTop + element.clientHeight < element.scrollHeight - 1;
  }

  function updateDrag(x: number, y: number, touch: boolean) {
    const start = dragStart;
    if (!start) return;

    const distance = y - start.y;
    if (!dragging) {
      const horizontal = Math.abs(x - start.x);
      if (Math.max(horizontal, Math.abs(distance)) < 6) return;

      // Give scrollable content and textareas priority while they can scroll in this direction.
      if (
        horizontal > Math.abs(distance) ||
        (touch &&
          (canScroll(start.target.closest('textarea'), distance) ||
            canScroll(start.target.closest('.dialog-body'), distance)))
      ) {
        dragStart = undefined;
        return;
      }

      dialog.setPointerCapture(start.id);
      dragging = true;
      suppressClick = true;
      springBack = false;
    }

    dragOffset = distance < 0 ? (36 * distance) / (72 - distance) : distance;
  }

  function moveDrag(event: PointerEvent) {
    if (event.pointerType !== 'touch' && dragStart?.id === event.pointerId) {
      updateDrag(event.clientX, event.clientY, false);
    }
  }

  function trackTouch(node: HTMLDialogElement) {
    if (!android) return;

    function moveTouch(event: TouchEvent) {
      const finger = event.touches[0];
      if (event.touches.length !== 1 || !event.cancelable) return;

      updateDrag(finger.clientX, finger.clientY, true);
      if (dragging) event.preventDefault();
    }

    node.addEventListener('touchmove', moveTouch, { passive: false });
    return () => node.removeEventListener('touchmove', moveTouch);
  }

  function endDrag(event: PointerEvent) {
    if (dragStart?.id !== event.pointerId) return;
    if (event.type === 'lostpointercapture' && event.target !== dialog) return;

    const dismiss =
      dragging &&
      event.type === 'pointerup' &&
      event.clientY - dragStart.y >= 64;
    dragStart = undefined;
    dragging = false;

    if (dismiss && !busy) void close();
    else {
      springBack = dragOffset < 0;
      dragOffset = 0;
    }
  }
</script>

<dialog
  class="modal"
  class:bottom-sheet={android}
  class:dragging
  class:spring-back={springBack}
  class:closing
  style:--keyboard-inset={`${keyboardInset}px`}
  style:--sheet-lift={`${Math.max(0, -dragOffset)}px`}
  style:--sheet-slide={`${Math.max(0, dragOffset)}px`}
  bind:this={dialog}
  {@attach trackTouch}
  aria-labelledby={titleId}
  oncancel={cancel}
  onpointerdowncapture={rememberPointerDown}
  onpointermove={moveDrag}
  onpointerup={endDrag}
  onpointercancel={endDrag}
  onlostpointercapture={endDrag}
  onclickcapture={dismissOnClick}
>
  <div class="dialog-header">
    <h2 id={titleId} bind:this={heading} tabindex="-1">{title}</h2>
    {#if !android}
      <button
        type="button"
        class="icon-button"
        aria-label={t('Close')}
        disabled={busy || closing}
        onclick={() => void close()}
      >
        <X size={17} />
      </button>
    {/if}
  </div>

  <div class="dialog-body">
    {@render children(closing)}
  </div>
</dialog>

<style>
  .modal {
    opacity: 1;
    transition: opacity var(--motion-settle);
  }

  .modal.closing {
    pointer-events: none;
  }

  .modal:not(.bottom-sheet).closing {
    opacity: 0;
  }

  .modal::backdrop {
    opacity: 1;
    transition: opacity var(--motion-settle);
  }

  .modal.closing::backdrop {
    opacity: 0;
  }

  .modal .dialog-header {
    padding-block-start: 1.125rem;
  }

  .modal h2 {
    overflow-wrap: anywhere;
  }

  .modal h2:focus-visible {
    outline: none;
  }

  .modal[open] {
    display: flex;
    flex-direction: column;
  }

  dialog.bottom-sheet[open] {
    position: fixed;
    inset: auto 0 var(--keyboard-inset);
    margin: 0;
    max-inline-size: none;
    max-block-size: calc(
      100dvh - var(--keyboard-inset) - env(safe-area-inset-top, 0px) - 3rem +
        var(--sheet-lift)
    );
    padding-block-end: var(--sheet-lift);
    padding-inline: env(safe-area-inset-left, 0px)
      env(safe-area-inset-right, 0px);
    border-end-start-radius: 0;
    border-end-end-radius: 0;
    overflow: hidden;
    translate: 0 var(--sheet-slide);
    transition:
      translate var(--motion-settle),
      padding-block-end var(--motion-settle),
      max-block-size var(--motion-settle);
  }

  dialog.bottom-sheet.dragging {
    transition: none;
  }

  dialog.bottom-sheet.spring-back:not(.closing) {
    transition-timing-function: cubic-bezier(0.2, 1.45, 0.45, 1);
  }

  dialog.bottom-sheet.closing {
    translate: 0 calc(100% + var(--keyboard-inset));
  }

  @starting-style {
    .modal:not(.bottom-sheet)[open],
    .modal[open]::backdrop {
      opacity: 0;
    }

    dialog.bottom-sheet[open] {
      translate: 0 100%;
    }
  }

  .modal .dialog-header {
    flex-shrink: 0;
  }

  .dialog-body {
    min-block-size: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  dialog.bottom-sheet .dialog-body {
    padding-block-end: calc(1.25rem + env(safe-area-inset-bottom, 0px));
  }
</style>
