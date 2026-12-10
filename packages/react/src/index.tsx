// @flecker/react: <Stage> (adapters spec, FR-082, ADR-0001, ADR-0029). It renders a container
// (and poster) on the server, creates the player in an effect, forwards `scene` and
// `params`, and destroys on unmount. The player owns sizing, lifecycle and context loss.
import {
  createPlayer,
  type Player,
  type PlayerError,
  type PlayerOptions,
  type Scene,
} from '@flecker/core';
import {
  type CSSProperties,
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';

const PlayerContext = createContext<Player | null>(null);

/** Props of `<Stage>`. `M` is the scene's param map, so `params` keys are type-checked. */
export interface StageProps<M> {
  /** The scene. A new object swaps it in the background (`player.setScene`), no remount. */
  scene: Scene<M>;
  /** Param values by dot path. Changed values are set in one batch. */
  params?: { [K in keyof M]?: M[K] };
  /** Options for `createPlayer`, read once at mount. */
  options?: PlayerOptions;
  /** Image shown until the player is ready, also in the server render, and on fallback. */
  poster?: string;
  /** Called once with the `document.timeline` time the reveal starts (FR-050). */
  onReady?: (timelineTime: number) => void;
  onError?: (error: PlayerError) => void;
  className?: string;
  style?: CSSProperties;
  /**
   * Rendered after the canvas, with `usePlayer()` available. The canvas fills the stage, so
   * position children (such as `position: absolute`) to show above it.
   */
  children?: ReactNode;
}

const FILL: CSSProperties = {
  position: 'absolute',
  inset: 0,
  width: '100%',
  height: '100%',
  display: 'block',
};

const same = (a: unknown, b: unknown): boolean =>
  a === b || (Array.isArray(a) && Array.isArray(b) && JSON.stringify(a) === JSON.stringify(b));

/**
 * A particle player in a React tree (FR-082). Safe to render on the server: the canvas and
 * the player are created in an effect.
 *
 * @example
 * ```tsx
 * <Stage scene={hero} params={{ 'passes.2.look.color': color }} poster="/hero.png"
 *        onReady={(t) => setReveal(t)} className="absolute inset-0" />
 * ```
 */
export function Stage<M>(props: StageProps<M>): ReactNode {
  const { scene, params, poster, className, style, children } = props;
  const box = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  latest.current = props;
  const [player, setPlayer] = useState<Player | null>(null);
  const [ready, setReady] = useState(false);
  const shown = useRef<{ scene: unknown; params: Record<string, unknown> }>({
    scene: null,
    params: {},
  });

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const p = latest.current;
    const canvas = document.createElement('canvas');
    Object.assign(canvas.style, FILL);
    el.prepend(canvas);
    const options = { ...p.options, ...(p.poster ? { poster: p.poster } : {}) };
    const created = createPlayer(canvas, p.scene as Scene, options);
    created.on('ready', (t) => {
      setReady(true);
      latest.current.onReady?.(t);
    });
    created.on('error', (e) => latest.current.onError?.(e));
    // Initial params join the first compile (sets before it are queued).
    const initial = { ...(p.params as Record<string, unknown> | undefined) };
    created.params.batch(() => {
      for (const [path, v] of Object.entries(initial)) created.params.set(path, v);
    });
    shown.current = { scene: p.scene, params: initial };
    setPlayer(created);
    return () => {
      created.destroy();
      canvas.remove();
      setPlayer(null);
      setReady(false);
    };
  }, []);

  // A new scene swaps in the background; params set now queue for it (params spec).
  useEffect(() => {
    if (!player || shown.current.scene === scene) return;
    shown.current = { scene, params: {} };
    void player.setScene(scene as Scene);
  }, [player, scene]);

  // Runs after a scene change too (`scene` in the deps): the new scene gets every value.
  useEffect(() => {
    if (!player || !params || shown.current.scene !== scene) return;
    const prev = shown.current.params;
    const next: Record<string, unknown> = {};
    player.params.batch(() => {
      for (const [path, v] of Object.entries(params as Record<string, unknown>)) {
        next[path] = v;
        if (!(path in prev) || !same(prev[path], v)) player.params.set(path, v);
      }
    });
    shown.current.params = next;
  }, [player, params, scene]);

  return (
    <div ref={box} className={className} style={{ position: 'relative', ...style }}>
      {poster && !ready ? <img src={poster} alt="" aria-hidden="true" style={FILL} /> : null}
      <PlayerContext.Provider value={player}>{children}</PlayerContext.Provider>
    </div>
  );
}

/**
 * The nearest `<Stage>`'s player, or `null` before it mounts (and on the server).
 *
 * @example
 * ```tsx
 * function PauseButton() {
 *   const player = usePlayer();
 *   return <button onClick={() => player?.pause()}>Pause</button>;
 * }
 * ```
 */
export function usePlayer(): Player | null {
  return useContext(PlayerContext);
}
