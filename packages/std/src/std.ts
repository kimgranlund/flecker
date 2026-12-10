import {
  defineAttribute,
  defineHelper,
  defineLayer,
  defineLook,
  defineMorph,
  defineOperator,
  defineShape,
  defineSignal,
  defineSimulation,
  STD,
} from '@flecker/core';

/**
 * Wrap a `define*` factory so its definitions are marked standard, which allows their
 * `std/*` names (ADR-0022). Plugins call the wrapped factory rather than writing an inline
 * `[STD]: true` key: a computed key from an import counts as a side effect even inside a
 * `@__PURE__` call, so bundlers could never drop unused plugins (NFR-011).
 */
function std<F extends (def: never) => unknown>(define: F): F {
  return ((def: object) =>
    (define as unknown as (d: object) => unknown)({ ...def, [STD]: true })) as unknown as F;
}

export const defineStdAttribute = std(defineAttribute);
export const defineStdHelper = std(defineHelper);
export const defineStdShape = std(defineShape);
export const defineStdMorph = std(defineMorph);
export const defineStdLook = std(defineLook);
export const defineStdLayer = std(defineLayer);
export const defineStdOperator = std(defineOperator);
export const defineStdSimulation = std(defineSimulation);
export const defineStdSignal = std(defineSignal);

/**
 * Give a convenience wrapper (`sequence(shapes, opts)`) the `definition` of the factory it
 * calls, so it registers and resolves like any plugin factory. A call taking plain
 * identifiers, so `@__PURE__` lets bundlers drop it when unused (NFR-011).
 */
export function withDefinition<F extends { readonly definition: unknown }, W extends object>(
  factory: F,
  wrapper: W,
): W & { readonly definition: F['definition'] } {
  return Object.defineProperty(wrapper, 'definition', {
    value: factory.definition,
    enumerable: true,
  }) as W & { readonly definition: F['definition'] };
}
