type Sample = { position: number; time: number };

export function releaseVelocity(samples: Sample[]) {
  const first = samples[0],
    last = samples.at(-1);
  if (!first || !last || last.time <= first.time) return 0;

  return Math.max(
    -2.5,
    Math.min(2.5, (last.position - first.position) / (last.time - first.time))
  );
}

export function coastVelocity(velocity: number, elapsed: number) {
  return velocity * Math.exp(-elapsed / 325);
}

type PanOptions = { onReachEnd?: () => void };

export function pan(node: HTMLElement, options: PanOptions = {}) {
  let current = options;
  let startX = 0;
  let startScroll = 0;
  let pointerId: number | undefined;
  let moved = false;
  let suppressClick = false;
  let fillPending = false;

  let samples: Sample[] = [];
  let frame = 0;

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
  }

  function coast(velocity: number) {
    if (
      Math.abs(velocity) < 0.005 ||
      node.ownerDocument.documentElement.dataset.motion === 'reduce'
    )
      return;
    let previous = performance.now(),
      position = node.scrollLeft;

    function step(time: number) {
      const elapsed = Math.min(time - previous, 32);
      previous = time;
      velocity = coastVelocity(velocity, elapsed);
      position += velocity * elapsed;
      node.scrollLeft = position;
      if (
        Math.abs(velocity) >= 0.005 &&
        position > 0 &&
        position < node.scrollWidth - node.clientWidth
      )
        frame = requestAnimationFrame(step);
    }
    frame = requestAnimationFrame(step);
  }

  function down(event: PointerEvent) {
    stop();
    if (event.pointerType !== 'mouse' || event.button !== 0) return;

    pointerId = event.pointerId;
    startX = event.clientX;
    startScroll = node.scrollLeft;
    samples = [{ position: startScroll, time: event.timeStamp }];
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
    samples.push({ position: node.scrollLeft, time: event.timeStamp });
    while (samples.length > 2 && event.timeStamp - samples[0].time > 100)
      samples.shift();
  }

  function up(event: PointerEvent) {
    if (pointerId !== event.pointerId) return;

    pointerId = undefined;
    if (moved) {
      if (
        event.type === 'pointerup' &&
        event.timeStamp - samples.at(-1)!.time < 100
      )
        coast(releaseVelocity(samples));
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
  node.addEventListener('wheel', stop, { passive: true });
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
      stop();
      node.removeEventListener('wheel', stop);
      resize.disconnect();
    }
  };
}
