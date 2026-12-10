type PanOptions = { onReachEnd?: () => void };

export function pan(node: HTMLElement, options: PanOptions = {}) {
  let current = options;
  let startX = 0;
  let startScroll = 0;
  let pointerId: number | undefined;
  let moved = false;
  let suppressClick = false;
  let fillPending = false;

  function down(event: PointerEvent) {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    pointerId = event.pointerId;
    startX = event.clientX;
    startScroll = node.scrollLeft;
    moved = false;
  }

  function move(event: PointerEvent) {
    if (pointerId !== event.pointerId) return;
    const distance = event.clientX - startX;
    if (Math.abs(distance) < 5 && !moved) return;
    moved = true;
    node.setPointerCapture(event.pointerId);
    event.preventDefault();
    node.scrollLeft = startScroll - distance;
  }

  function up(event: PointerEvent) {
    if (pointerId !== event.pointerId) return;
    pointerId = undefined;
    if (moved) {
      suppressClick = true;
      setTimeout(() => (suppressClick = false), 0);
    }
    moved = false;
  }

  function click(event: MouseEvent) {
    if (!suppressClick) return;
    event.preventDefault();
    event.stopPropagation();
  }

  function loadMoreIfNeeded() {
    if (fillPending || node.scrollWidth > node.clientWidth + 32) return;
    fillPending = true;
    current.onReachEnd?.();
    requestAnimationFrame(() => (fillPending = false));
  }

  function scroll() {
    if (node.scrollLeft + node.clientWidth >= node.scrollWidth - 96) {
      current.onReachEnd?.();
    }
  }

  const resize = new ResizeObserver(loadMoreIfNeeded);
  resize.observe(node);
  if (node.firstElementChild instanceof HTMLElement)
    resize.observe(node.firstElementChild);

  node.addEventListener('pointerdown', down);
  node.addEventListener('pointermove', move);
  node.addEventListener('pointerup', up);
  node.addEventListener('pointercancel', up);
  node.addEventListener('scroll', scroll);
  node.addEventListener('click', click, true);

  return {
    update(value: PanOptions) {
      current = value;
    },
    destroy() {
      node.removeEventListener('pointerdown', down);
      node.removeEventListener('pointermove', move);
      node.removeEventListener('pointerup', up);
      node.removeEventListener('pointercancel', up);
      node.removeEventListener('scroll', scroll);
      node.removeEventListener('click', click, true);
      resize.disconnect();
    }
  };
}
