<script lang="ts" generics="T extends string | number">
  import RadioOption from '$lib/controls/RadioOption.svelte';

  let {
    label,
    choices,
    value,
    onchange
  }: {
    label: string;
    choices: readonly { value: T; label: string }[];
    value: T;
    onchange: (value: T) => void;
  } = $props();
  const group = $props.id();
</script>

<fieldset class="flex flex-wrap items-center gap-x-2">
  <legend class="sr-only">{label}</legend>
  {#each choices as choice (choice.value)}
    <RadioOption
      class="relative inline-grid min-h-11 min-w-8 cursor-pointer place-items-center text-xs text-muted hover:text-ink"
      name={group}
      checked={value === choice.value}
      onchange={() => onchange(choice.value)}
    >
      <span
        class="option peer-focus-visible:outline"
        class:active={value === choice.value}
      >
        {choice.label}
      </span>
    </RadioOption>
  {/each}
</fieldset>

<style>
  .option {
    padding-block: 0.25rem;
    transition: color var(--motion-feedback);
  }

  .option.active {
    color: var(--ink);
  }
</style>
