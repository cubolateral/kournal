<script lang="ts">
  import type { HTMLInputAttributes } from 'svelte/elements';

  let {
    checked = $bindable(false),
    class: className,
    ...props
  }: Omit<HTMLInputAttributes, 'type'> = $props();
</script>

<span class="checkbox">
  <input
    {...props}
    type="checkbox"
    role="switch"
    bind:checked
    class={className}
  />
  <span class="track" aria-hidden="true"></span>
</span>

<style>
  .checkbox {
    position: relative;
    display: grid;
    flex: none;
    inline-size: 2.75rem;
    block-size: 2.75rem;
    place-items: center;
  }

  input {
    appearance: none;
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
    margin: 0;
    border: 0;
    background: transparent;
    cursor: pointer;
  }

  .track {
    display: flex;
    align-items: center;
    inline-size: 2rem;
    block-size: 1.125rem;
    padding: 2px;
    border: 1px solid var(--muted);
    border-radius: 999px;
    transition:
      background-color var(--motion-feedback),
      border-color var(--motion-feedback);
    pointer-events: none;
  }

  .track::before {
    content: '';
    inline-size: 0.75rem;
    block-size: 0.75rem;
    border-radius: 50%;
    background: var(--muted);
    transition:
      translate var(--motion-settle),
      background-color var(--motion-feedback);
  }

  input:checked + .track {
    border-color: var(--ink);
    background: var(--ink);
  }

  input:checked + .track::before {
    translate: 0.875rem;
    background: var(--page);
  }

  input:focus-visible + .track {
    outline: 1px solid var(--ink);
    outline-offset: 2px;
  }

  input:focus-visible {
    outline: none;
  }

  input:disabled + .track {
    opacity: 0.42;
  }
</style>
