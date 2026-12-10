/**
 * An error reported through a player's `error` event. Carries the scene path that
 * caused it (NFR-053).
 *
 * @example
 * ```ts
 * player.on('error', (e) => console.warn(e.path, e.message));
 * ```
 */
export class PlayerError extends Error {
  override readonly name = 'PlayerError';
  /** Scene path, such as `passes[1]`, or a runtime area such as `startup`. */
  readonly path: string;

  constructor(path: string, message: string, cause?: unknown) {
    super(message, cause === undefined ? undefined : { cause });
    this.path = path;
  }
}

/** Wrap anything thrown into a `PlayerError` with a path. */
export function toPlayerError(path: string, err: unknown): PlayerError {
  if (err instanceof PlayerError) return err;
  const message = err instanceof Error ? err.message : String(err);
  return new PlayerError(path, message, err);
}
