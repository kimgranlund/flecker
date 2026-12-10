export {
  defineAttribute,
  halton,
  random,
  random2,
  unitVector,
} from './attributes/define.js';
export type { Rng } from './attributes/rng.js';
export type {
  Backend,
  Capabilities,
  Prepared,
  PrepareOptions,
  PrepareStep,
  RawPass,
} from './backend/types.js';
export { WebGL2Backend } from './backend/webgl2.js';
export type {
  AttributeIR,
  BufferIR,
  IR,
  PassIR,
  PhaseIR,
  ProgramIR,
  UniformIR,
  UniformType,
} from './compile/ir.js';
export type { SourceMapEntry } from './compile/link.js';
export type { Keyframe, Timeline } from './compile/timeline.js';
export {
  defineHelper,
  defineLayer,
  defineLook,
  defineMorph,
  defineOperator,
  definePass,
  defineShape,
  defineSignal,
  defineSimulation,
  density,
  draw,
  emitFrom,
  particles,
  pipe,
  screen,
  signal,
  simulate,
  state,
} from './define/define.js';
export {
  type LoadSceneResult,
  loadScene,
  type SceneJSON,
  sceneToJSON,
} from './define/json.js';
export { type RegisterResult, Registry, registry } from './define/registry.js';
export type { Issue } from './define/resolve.js';
export { defineScene, type ParamMap, type Scene, type SceneInput } from './define/scene.js';
export { type TierTable, tier } from './define/tier.js';
export type * from './define/types.js';
export { DEF, STD } from './define/types.js';
export { PlayerError } from './errors.js';
export { p } from './params/builders.js';
export type * from './params/types.js';
export { Clock } from './runtime/clock.js';
export type { Params } from './runtime/params.js';
export { createPlayer } from './runtime/player.js';
export type * from './types.js';

/**
 * The `@flecker/core` package version.
 *
 * @example
 * ```ts
 * import { VERSION } from '@flecker/core';
 * console.log(VERSION); // "0.0.0"
 * ```
 */
export const VERSION: string = '0.0.0';
