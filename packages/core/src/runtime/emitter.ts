import { type PlayerError, toPlayerError } from '../errors.js';

// biome-ignore lint/suspicious/noExplicitAny: listener signatures vary per event
type Listener = (arg?: any) => void;

/**
 * A small event emitter. Listeners are kept in arrays that are copied on change, so
 * emitting allocates nothing. A throwing listener becomes one `error` event; a throwing
 * `error` listener is swallowed so errors never recurse or reach host code.
 */
export class Emitter<E extends { [K in keyof E]: Listener }> {
  private listeners: { [K in keyof E]?: E[K][] } = {};

  on<K extends keyof E>(event: K, cb: E[K]): () => void {
    this.listeners[event] = [...(this.listeners[event] ?? []), cb] as E[K][];
    return () => {
      const list = this.listeners[event];
      if (list) this.listeners[event] = list.filter((l) => l !== cb);
    };
  }

  emit<K extends keyof E>(event: K, arg?: Parameters<E[K]>[0]): void {
    const list = this.listeners[event];
    if (!list) return;
    for (let i = 0; i < list.length; i++) {
      try {
        (list[i] as Listener)(arg);
      } catch (err) {
        if (event !== 'error') {
          this.emit(
            'error' as K,
            toPlayerError(`on.${String(event)}`, err) as PlayerError as never,
          );
        }
      }
    }
  }

  clear(): void {
    this.listeners = {};
  }
}
