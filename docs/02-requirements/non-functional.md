---
title: Non-functional requirements
status: draft
updated: 2026-12-08
related: [02-requirements/functional]
---

# Non-functional requirements (`NFR-*`)

Reference device for budgets: **"mid laptop"** = 2021-era integrated GPU (e.g. Apple M1 / Intel Iris Xe), Chrome stable, 1440×900 CSS at DPR 2.
**"mid phone"** = 2022 mid-range Android (Adreno 6xx class), Chrome stable.

## Performance
| ID | Requirement | Pri | Measure |
|---|---|---|---|
| NFR-001 | Reference scene (70k + 4k) MUST hold 60 fps on mid laptop; GPU frame time ≤ 6 ms. | M | `EXT_disjoint_timer_query_webgl2` in devtools |
| NFR-002 | On mid phone at tier `medium`, MUST hold ≥ 50 fps. | M | Remote devtools trace |
| NFR-003 | Per-frame JS time MUST be ≤ 1 ms (no per-particle CPU work, uniform diffing). | M | Performance panel |
| NFR-004 | No main-thread task during start-up MAY exceed 50 ms (staged start-up, parallel compile). | M | Long-task observer |
| NFR-005 | Idle (no pointer, reduced motion, or off-screen) MUST approach zero GPU work. | M | GPU timer, power profile |
| NFR-006 | Zero allocations in the steady-state frame loop: no objects, arrays, closures or strings ([ADR-0027](../06-decisions/ADR-0027-frame-loop-allocation-budget.md)). | S | Sampling heap profile over 60 s (≤ 1 KB/frame of number boxing), no heap growth |

## Size
| ID | Requirement | Pri | Measure |
|---|---|---|---|
| NFR-010 | `core` (runtime + compiler + WebGL2 backend) ≤ 35 KB min+gzip ([ADR-0023](../06-decisions/ADR-0023-core-size-budget-35kb.md); was 25 KB until 2026-12-08). | M | size-limit in `pnpm verify` |
| NFR-011 | Built-in plugins are tree-shakeable; each ≤ 2 KB min+gzip. | M | size-limit per entry |
| NFR-012 | Zero runtime dependencies in `core`. | M | package.json check |
| NFR-013 | Each adapter (`@flecker/vanilla`, `@flecker/element`, `@flecker/react`) ≤ 1.5 KB min+gzip, not counting `@flecker/core` or the framework (added 2026-12-08, M6). | S | size-limit in `pnpm verify` |

## Compatibility
| ID | Requirement | Pri | Measure |
|---|---|---|---|
| NFR-020 | Support latest 2 versions of Chrome, Edge, Firefox, Safari (macOS + iOS). Edge is not claimed until it has run once: it is not installed on the verifying machine (decided 2026-12-10, [release audit](../01-research/release-audit.md)). | M | Playwright browser matrix in `pnpm verify`; Edge with `PP_EDGE=1` |
| NFR-021 | Work with `EXT_color_buffer_half_float` only (no full float) — Safari/iOS path. | M | Forced-feature test |
| NFR-022 | Degrade without `KHR_parallel_shader_compile` (synchronous, still staged). | M | Forced-feature test |
| NFR-023 | No dependency on a specific framework or bundler; ESM only, works from a CDN `<script type=module>`. | M | CDN example |

## Accessibility
| ID | Requirement | Pri | Measure |
|---|---|---|---|
| NFR-030 | Canvas MUST be `aria-hidden` and non-focusable by default; decorative. | M | Attribute test in Playwright |
| NFR-031 | Reduced motion respected by default (FR-052); opt-out requires explicit option. | M | Test |
| NFR-032 | Never block or delay page content; `ready` always fires (FR-050). | M | Test |
| NFR-033 | No flashing above 3 Hz in built-in effects. | M | Review |

## Reliability
| ID | Requirement | Pri | Measure |
|---|---|---|---|
| NFR-040 | Shader compile/link errors MUST surface as `error` events with annotated source, and fall back; never throw into host code. | M | Broken-shader test |
| NFR-041 | `destroy()` MUST release all GL objects, observers and listeners. | M | Leak test over 100 mount/unmount cycles |
| NFR-042 | Deterministic output for the same seed, scene and time (excluding simulations driven by live input). | M | Golden image tests |

## Developer experience
| ID | Requirement | Pri | Measure |
|---|---|---|---|
| NFR-050 | Full TypeScript types; param schemas infer value types end-to-end (`params.set` is type-checked). | M | Type tests (Vitest `expectTypeOf` and `@ts-expect-error` checked by `tsc`) |
| NFR-051 | A new shape plugin ≤ 40 lines, one file, no runtime edits. | M | Example in docs |
| NFR-052 | Every public API has a doc comment and an example. | S | `pnpm check:api` (`tools/check-api-docs.mjs`) |
| NFR-053 | Errors name the scene path (`particles.main.position.2.sequence`, [ADR-0019](../06-decisions/ADR-0019-dot-paths-and-compile-failures.md)) that caused them. | M | Error tests |
