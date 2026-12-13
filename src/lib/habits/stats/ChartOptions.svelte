<script lang="ts" generics="T extends string | number">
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
    <label
      class="relative inline-grid min-h-11 min-w-8 cursor-pointer place-items-center text-xs text-muted hover:text-ink"
    >
      <input
        class="peer sr-only"
        type="radio"
        name={group}
        checked={value === choice.value}
        onchange={() => onchange(choice.value)}
      />
      <span class="option peer-focus-visible:outline">{choice.label}</span>
    </label>
  {/each}
</fieldset>

<style>
  .option {
    padding-block: 0.25rem;
    transition: color var(--motion-feedback);
  }

  input:checked + .option {
    color: var(--ink);
  }
</style>
