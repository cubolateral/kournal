<script lang="ts" generics="Value extends string | number">
  import ChevronDown from '@lucide/svelte/icons/chevron-down';

  let {
    label,
    value,
    options,
    disabled = false,
    onchange
  }: {
    label: string;
    value: Value;
    options: { value: Value; label: string }[];
    disabled?: boolean;
    onchange: (value: Value) => void;
  } = $props();

  const id = $props.id();
  let trigger: HTMLButtonElement;
  let panel: HTMLDivElement;
  let expanded = $state(false);
  const selected = $derived(options.find((option) => option.value === value));

  function onToggle(event: ToggleEvent) {
    expanded = event.newState === 'open';

    if (!expanded) return;

    const bounds = trigger.getBoundingClientRect();

    panel.style.inlineSize = bounds.width + 'px';
    panel.style.left = bounds.left + 'px';
    panel.style.top = bounds.bottom + 4 + 'px';

    if (bounds.bottom + panel.offsetHeight + 8 > window.innerHeight)
      panel.style.top = Math.max(4, bounds.top - panel.offsetHeight - 4) + 'px';

    (
      panel.querySelector<HTMLButtonElement>('[aria-pressed="true"]') ??
      panel.querySelector('button')
    )?.focus({ preventScroll: true });
  }

  function close() {
    if (panel.matches(':popover-open')) panel.hidePopover();
  }

  function choose(option: Value) {
    close();
    trigger.focus({ preventScroll: true });
    if (option !== value) onchange(option);
  }

  function navigate(event: KeyboardEvent) {
    const buttons = Array.from(panel.querySelectorAll('button'));
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const count = buttons.length;
    let next: number;

    switch (event.key) {
      case 'ArrowDown':
        next = (index + 1) % count;
        break;
      case 'ArrowUp':
        next = (index + count - 1) % count;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = count - 1;
        break;
      default:
        return;
    }

    event.preventDefault();
    buttons[next]?.focus();
  }
</script>

<svelte:window onresize={close} onscroll={close} />

<div class="select">
  <button
    class="control trigger"
    type="button"
    {disabled}
    bind:this={trigger}
    aria-label={label + ': ' + (selected?.label ?? '')}
    aria-expanded={expanded}
    aria-controls={id}
    popovertarget={id}
  >
    <ChevronDown size={15} aria-hidden="true" />
    <span>{selected?.label ?? ''}</span>
  </button>
  <div
    {id}
    class="popover options"
    popover="auto"
    role="group"
    aria-label={label}
    bind:this={panel}
    ontoggle={onToggle}
  >
    {#each options as option (option.value)}
      <button
        type="button"
        aria-pressed={option.value === value}
        onkeydown={navigate}
        onclick={() => choose(option.value)}
      >
        <span>{option.label}</span>
      </button>
    {/each}
  </div>
</div>

<style>
  .select {
    min-inline-size: 0;
  }

  .trigger {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    text-align: start;
  }

  .trigger :global(svg) {
    flex: none;
    color: var(--muted);
    transition:
      rotate var(--motion-feedback),
      color var(--motion-feedback);
  }

  .trigger[aria-expanded='true'] :global(svg) {
    rotate: 180deg;
    color: var(--ink);
  }

  .trigger:focus-visible :global(svg) {
    color: var(--ink);
  }

  .options {
    box-sizing: border-box;
    border: 0;
    max-block-size: min(15rem, 50dvh);
    overflow-y: auto;
    opacity: 0;
    transform: translateY(0.25rem);
    transition:
      opacity var(--motion-feedback),
      transform var(--motion-feedback);
    transition:
      opacity var(--motion-feedback),
      transform var(--motion-feedback),
      display var(--motion-feedback) allow-discrete,
      overlay var(--motion-feedback) allow-discrete;
  }

  .options:popover-open {
    opacity: 1;
    transform: translateY(0);
  }

  @starting-style {
    .options:popover-open {
      opacity: 0;
      transform: translateY(0.25rem);
    }
  }

  .options button {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    inline-size: 100%;
    min-block-size: 2.75rem;
    padding: 0.25rem 0.5rem;
    text-align: start;
    color: var(--muted);
    transition:
      color var(--motion-feedback),
      translate var(--motion-feedback);
  }

  .options button[aria-pressed='true'] {
    color: var(--ink);
  }

  .options button:is(:hover, :focus-visible) {
    outline: none;
    translate: 0.25rem;
  }
</style>
