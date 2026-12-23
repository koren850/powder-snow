import type { Snow } from 'powder-snow';
import { resolveSettings, type PresetName, type Settings } from 'powder-snow/settings';
import { describe, expect, it, vi } from 'vitest';
import { createStore } from '../src/store';

function pretendSnow(): Snow {
  const snow = {
    preset: 'claude-style' as PresetName,
    settings: resolveSettings('claude-style'),
    set(changes: Partial<Settings>) {
      snow.settings = { ...snow.settings, ...changes };
    },
    usePreset(name: PresetName) {
      snow.preset = name;
      snow.settings = resolveSettings(name);
    },
  };
  return snow as unknown as Snow;
}

describe('a choice for this visit', () => {
  it('works, outlives a preset, and is not among the changes', () => {
    const store = createStore(pretendSnow());
    store.setForThisVisit({ reducedMotion: 'ignore' });
    store.usePreset('blizzard');
    store.set({ wind: 40 });
    expect(store.snow.settings.reducedMotion).toBe('ignore');
    expect(store.changes()).toEqual({ wind: 40 });
  });

  it('becomes a change once it is set like any other setting', () => {
    const store = createStore(pretendSnow());
    store.setForThisVisit({ reducedMotion: 'ignore' });
    store.set({ reducedMotion: 'ignore' });
    expect(store.changes()).toEqual({ reducedMotion: 'ignore' });
  });
});

it('a listener can stop listening', () => {
  const store = createStore(pretendSnow());
  const listener = vi.fn();
  const stop = store.subscribe(listener);
  stop();
  store.set({ wind: 40 });
  expect(listener).toHaveBeenCalledTimes(1);
});
