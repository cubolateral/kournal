<script lang="ts">
  let {
    label,
    value,
    fraction,
    highlight = false
  }: {
    label: string;
    value: string;
    fraction: number;
    highlight?: boolean;
  } = $props();
</script>

<span class="bar-column" class:highlight>
  <span class="plot">
    <span class="bar" style:height={fraction * 100 + '%'}>
      <span class="value">{value}</span>
    </span>
  </span>
  <span>{label}</span>
</span>

<style>
  .bar-column {
    display: grid;
    gap: 0.45rem;
    text-align: center;
    color: var(--muted);
    font-size: 0.75rem;
    white-space: nowrap;
    transition: color var(--motion-feedback);
  }

  .plot {
    display: flex;
    height: clamp(11rem, 18vw, 18rem);
    margin-top: 2.5rem;
    align-items: end;
    justify-content: center;
  }

  .bar {
    position: relative;
    width: var(--mark-diameter);
    border-radius: calc(var(--mark-diameter) / 2);
    transition:
      height var(--motion-settle),
      opacity var(--motion-feedback);
  }

  .bar::before {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background: var(--habit-color);
    content: '';
    opacity: 0.5;
    transition: opacity var(--motion-feedback);
  }

  @starting-style {
    .bar {
      opacity: 0;
    }
  }

  .value {
    position: absolute;
    z-index: 1;
    bottom: 100%;
    left: 50%;
    transform: translateX(-50%);
    padding-bottom: 0.2rem;
    color: var(--muted);
  }

  .highlight {
    color: var(--ink);
  }

  .highlight .bar {
    opacity: 1;
  }

  .highlight .bar::before {
    opacity: 1;
  }

  .highlight .value {
    color: var(--ink);
  }
</style>
