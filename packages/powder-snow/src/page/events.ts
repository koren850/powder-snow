/** A small event list. A handler that throws is reported, and the snow keeps running. */
import { SnowError, didYouMean } from '../errors';

export function createEmitter<Events>(names: readonly (keyof Events & string)[]): {
  on<Name extends keyof Events>(name: Name, handler: (event: Events[Name]) => void): () => void;
  emit<Name extends keyof Events>(name: Name, event: Events[Name]): void;
  clear(): void;
} {
  const handlers = new Map<keyof Events, Set<(event: never) => void>>(names.map((name) => [name, new Set()]));

  return {
    on(name, handler) {
      const set = handlers.get(name);
      if (!set)
        throw new SnowError('invalid-value', `there is no event "${String(name)}". ${didYouMean(String(name), names)}`);
      if (typeof handler !== 'function') throw new SnowError('invalid-value', '"handler" expects a function.');
      set.add(handler as (event: never) => void);
      return () => set.delete(handler as (event: never) => void);
    },
    emit(name, event) {
      for (const handler of handlers.get(name) ?? []) {
        try {
          (handler as (value: typeof event) => void)(event);
        } catch (error) {
          queueMicrotask(() => {
            throw error;
          });
        }
      }
    },
    clear() {
      for (const set of handlers.values()) set.clear();
    },
  };
}
