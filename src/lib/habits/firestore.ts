import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  FieldPath,
  getFirestore,
  onSnapshot,
  runTransaction,
  setDoc,
  updateDoc
} from 'firebase/firestore';
import { journalDefaults, type JournalPreferences } from '$lib/preferences';
import { firebaseApp } from '$lib/firebase';
import {
  defaultHabitColor,
  habitColors,
  type Habit,
  type HabitChange
} from './model';

function habitCollection(uid: string) {
  if (!firebaseApp) throw new Error('Firebase is not configured.');

  return collection(getFirestore(firebaseApp), 'users', uid, 'habits');
}

function preferenceDocument(uid: string) {
  if (!firebaseApp) throw new Error('Firebase is not configured.');

  return doc(
    getFirestore(firebaseApp),
    'users',
    uid,
    'settings',
    'preferences'
  );
}

export function watchHabits(
  uid: string,
  receive: (habits: Habit[]) => void,
  fail: () => void
) {
  return onSnapshot(
    habitCollection(uid),
    (snapshot) => {
      receive(
        snapshot.docs.map((entry) => {
          const data = entry.data() as Omit<Habit, 'id' | 'color'> &
            Partial<Pick<Habit, 'color'>>;
          const { color } = data;

          return {
            ...data,
            color:
              typeof color === 'string' && Object.hasOwn(habitColors, color)
                ? color
                : defaultHabitColor,
            id: entry.id
          };
        })
      );
    },
    fail
  );
}

export function watchPreferences(
  uid: string,
  receive: (preferences: JournalPreferences & { habitTitle: string }) => void,
  fail: () => void
) {
  return onSnapshot(
    preferenceDocument(uid),
    (snapshot) => {
      receive({ ...journalDefaults, habitTitle: '', ...snapshot.data() });
    },
    fail
  );
}

export async function writeHabitTitle(uid: string, title: string) {
  await setDoc(preferenceDocument(uid), { habitTitle: title }, { merge: true });
}

export async function writePreferences(
  uid: string,
  patch: Partial<JournalPreferences>
) {
  await setDoc(preferenceDocument(uid), patch, { merge: true });
}

export async function writeHabit(uid: string, change: HabitChange) {
  const habits = habitCollection(uid);

  if (change.type === 'create') {
    const { id, ...data } = change.habit;

    await setDoc(doc(habits, id), data);

    return;
  }

  const target = doc(habits, change.id);

  switch (change.type) {
    case 'edit':
      await updateDoc(target, change.details);
      break;
    case 'archive':
      await updateDoc(target, { archived: change.archived });
      break;
    case 'delete':
      await deleteDoc(target);
      break;
    case 'record':
      await updateDoc(
        target,
        new FieldPath('records', change.day),
        change.status === 'unknown' ? deleteField() : change.status
      );
      break;
    case 'move': {
      const other = doc(habits, change.otherId);

      await runTransaction(habits.firestore, async (transaction) => {
        const [first, second] = await Promise.all([
          transaction.get(target),
          transaction.get(other)
        ]);

        if (!first.exists() || !second.exists())
          throw new Error('A habit is no longer available.');
        transaction.update(target, { order: second.get('order') });
        transaction.update(other, { order: first.get('order') });
      });
      break;
    }
  }
}
