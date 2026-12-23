/** The one snow instance, and a way to hear when its settings change. */
import type { Snow } from 'powder-snow';
import { changesFrom, type PresetName, type Settings } from 'powder-snow/settings';

export interface Store {
  readonly snow: Snow;
  set(changes: Partial<Settings>): void;
  /** For what suits this visitor and not everybody: kept when the preset changes, and left out of `changes`. */
  setForThisVisit(changes: Partial<Settings>): void;
  usePreset(name: PresetName): void;
  changes(): Partial<Settings>; // on top of the current preset
  subscribe(listener: () => void): () => void; // also calls the listener at once; returns what ends it
}

function without(settings: Partial<Settings>, names: Partial<Settings>): Partial<Settings> {
  return Object.fromEntries(Object.entries(settings).filter(([name]) => !(name in names)));
}

export function createStore(snow: Snow): Store {
  const listeners = new Set<() => void>();
  let personal: Partial<Settings> = {};
  const notify = () => listeners.forEach((listener) => listener());
  return {
    snow,
    set(changes) {
      snow.set(changes);
      personal = without(personal, changes);
      notify();
    },
    setForThisVisit(changes) {
      snow.set(changes);
      personal = { ...personal, ...changes };
      notify();
    },
    usePreset(name) {
      snow.usePreset(name);
      snow.set(personal);
      notify();
    },
    changes: () => without(changesFrom(snow.preset, snow.settings), personal),
    subscribe(listener) {
      listeners.add(listener);
      listener();
      return () => listeners.delete(listener);
    },
  };
}
