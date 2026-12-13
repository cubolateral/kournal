import {
  nextStatus,
  recordStatus,
  type Habit,
  type HabitChange,
  type Status
} from './model';
import type { createRecordCanvas, Point } from './recordCanvas';

export type RecordTarget = { habit: Habit; day: string };
export const recordId = (habitId: string, day: string) => habitId + ':' + day;

export function createRecordInput(
  renderer: ReturnType<typeof createRecordCanvas>,
  position: (event: PointerEvent) => Point | undefined,
  hit: (point: Point) => RecordTarget | undefined,
  edit: (target: RecordTarget) => void
) {
  let gesture:
    | {
        pointerId: number;
        origin: Point;
        target: RecordTarget;
        started: number;
      }
    | undefined;

  function cancel() {
    if (!gesture) return;

    gesture = undefined;
    renderer.release();
  }

  function clear() {
    cancel();
    renderer.hover();
  }

  return {
    start(event: PointerEvent) {
      if (gesture || !event.isPrimary || event.button !== 0) return;

      const point = position(event);
      const target = point && hit(point);
      if (!point || !target) return;

      gesture = {
        pointerId: event.pointerId,
        origin: point,
        target,
        started: event.timeStamp
      };
      renderer.hover(point);
      renderer.press(recordId(target.habit.id, target.day));
    },
    move(event: PointerEvent) {
      if (!event.isPrimary) return;

      const point = position(event);
      if (
        gesture?.pointerId === event.pointerId &&
        (!point ||
          Math.hypot(point.x - gesture.origin.x, point.y - gesture.origin.y) >=
            5)
      )
        cancel();

      if (
        event.pointerType === 'mouse' ||
        gesture?.pointerId === event.pointerId
      )
        renderer.hover(point);
      else renderer.hover();
    },
    end(event: PointerEvent) {
      if (gesture?.pointerId !== event.pointerId) return;

      const { target, origin, started } = gesture;
      const point = position(event);
      const released = point && hit(point);
      cancel();
      if (event.pointerType !== 'mouse') renderer.hover();
      if (
        event.type === 'pointerup' &&
        event.timeStamp - started < 500 &&
        point &&
        released &&
        Math.hypot(point.x - origin.x, point.y - origin.y) < 5 &&
        released.habit.id === target.habit.id &&
        released.day === target.day
      )
        edit(released);
    },
    cancel,
    clear
  };
}

export function createRecordEdits(
  save: (change: HabitChange) => Promise<boolean>,
  ripple: (id: string) => void
) {
  const pending = new Map<
    string,
    { habitId: string; day: string; before: Status; status: Status }
  >();

  return {
    async cycle({ habit, day }: RecordTarget) {
      const id = recordId(habit.id, day);
      const before = recordStatus(habit, day);
      const status = nextStatus(pending.get(id)?.status ?? before);
      const change = { habitId: habit.id, day, before, status };
      pending.set(id, change);
      const saved = await save({ type: 'record', id: habit.id, day, status });

      if (!saved && pending.get(id) === change) pending.delete(id);
    },
    observe(findHabit: (id: string) => Habit | undefined) {
      // Firestore reflects local writes before the server acknowledges them.
      for (const [id, change] of pending) {
        const habit = findHabit(change.habitId);

        if (!habit) continue;

        const status = recordStatus(habit, change.day);

        if (status === change.before) continue;

        change.before = status;
        if (status === change.status) pending.delete(id);
        ripple(id);
      }
    }
  };
}
