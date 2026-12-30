/** Snapshot history shared by editors. Consecutive commits with one tag collapse into one step. */
export function createStore<T>(initial: T, limit = 200) {
  let past: T[] = [], future: T[] = [], present = initial, tag: string | undefined;
  const listeners = new Set<(value: T) => void>();
  const emit = () => { for (const fn of [...listeners]) fn(present); };
  return {
    get: () => present,
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
    commit(next: T, group?: string) {
      if (next === present) return;
      if (!group || group !== tag) past = [...past, present].slice(-limit);
      tag = group; present = next; future = []; emit();
    },
    /** Complete the current step with data that arrived later. Undo still returns to the step before. */
    amend(next: T) { if (next !== present) { present = next; emit(); } },
    /** End a grouped edit, for example when a field loses focus. */
    seal() { tag = undefined; },
    reset(next: T) { past = []; future = []; tag = undefined; present = next; emit(); },
    undo() { const last = past.at(-1); if (last === undefined) return; past = past.slice(0, -1); future = [present, ...future]; present = last; tag = undefined; emit(); },
    redo() { const [next, ...rest] = future; if (next === undefined) return; past = [...past, present]; future = rest; present = next; tag = undefined; emit(); },
    subscribe(fn: (value: T) => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
  };
}
