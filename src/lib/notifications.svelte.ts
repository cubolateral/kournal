import { createContext } from 'svelte';

export function createNotifications() {
  let items = $state.raw<{ id: number; message: string }[]>([]);
  let nextId = 0;
  const timers = new Map<number, ReturnType<typeof setTimeout>>();

  function show(message: string, duration = 3000) {
    const id = nextId++;

    function dismiss() {
      clearTimeout(timers.get(id));
      timers.delete(id);
      items = items.filter((item) => item.id !== id);
    }

    items = [...items, { id, message }];
    timers.set(id, setTimeout(dismiss, duration));

    return dismiss;
  }

  function clear() {
    timers.forEach((timer) => clearTimeout(timer));
    timers.clear();
    items = [];
  }

  return {
    show,
    clear,
    get items() {
      return items;
    }
  };
}

export const [getNotifications, setNotifications] =
  createContext<ReturnType<typeof createNotifications>>();
