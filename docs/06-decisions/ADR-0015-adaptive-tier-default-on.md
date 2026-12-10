---
title: ADR-0015 Adaptive tier downgrade on by default, with hysteresis
status: accepted
updated: 2026-12-07
deciders: project lead
related: [Q-010, specs/quality-tiers]
---

# ADR-0015: Adaptive tier downgrade is on by default

## Context
The tier probe can overestimate a device. A downgrade protects frame rate, but a one-off
stall (a tab switch, a GC pause) must not downgrade a capable device
([Q-010](open-questions.md#q-010)).

## Decision
We will enable adaptive downgrade by default. It steps down one tier only when frame time
stays above budget for a sustained window after warm-up, ignores frames around visibility
changes and context restores, and never steps back up during a session. Authors can turn it off.

## Consequences
- Good: weak devices recover their frame rate without author action.
- Bad / costs: visuals on one device can differ between sessions.
- Follow-ups: M5 tunes the window length and the frames to ignore from device profiles.
- M5 profile (2026-12-08): the values stay `minFps` 50, `window` 2 s, `warmup` 2 s and a 250 ms stall gap. They are unchanged, not tuned: on this Mac, with the CPU throttled 4× (laptop) or 6× (phone), every configuration held 60 fps with frame p95 ≤ 18.3 ms, so there was nothing slow to tune against. One data point: the probed phone run stayed on `medium` with no false downgrade. For what a step buys, the laptop at 2880×1800 drew 1.3 ms of GPU time on `high`, 0.8 ms on `medium` and 0.5 ms on `low` ([M5 profile](../01-research/m5-profile.md)). Real tuning waits for M6 phone traces; [Q-015](open-questions.md#q-015) covers 30 Hz caps.

## Alternatives
| Option | Why not |
|---|---|
| Off by default | Authors who don't know about the option ship jank on weak devices |
| Defer to M5 | Every spec and test written before M5 would have to cover both defaults |
