/** The one snow instance, and a way to hear when its settings change. */
import type { Snow } from 'powder-snow';
import { changesFrom, type PresetName, type Settings } from 'powder-snow/settings';

export interface Store {
  readonly snow: Snow;
  set(changes: Partial<Settings>): void;
  usePreset(name: PresetName): void;
  changes(): Partial<Settings>; // on top of the current preset
  subscribe(listener: () => void): void; // also calls the listener at once
}

export function createStore(snow: Snow): Store {
  const listeners: (() => void)[] = [];
  const notify = () => listeners.forEach((listener) => listener());
  return {
    snow,
    set(changes) {
      snow.set(changes);
      notify();
    },
    usePreset(name) {
      snow.usePreset(name);
      notify();
    },
    changes: () => changesFrom(snow.preset, snow.settings),
    subscribe(listener) {
      listeners.push(listener);
      listener();
    },
  };
}
