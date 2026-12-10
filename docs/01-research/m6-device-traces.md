---
title: M6 device traces — reference scene on real devices
status: draft
updated: 2026-12-08
source: examples/m7/trace.html, served by node tools/serve.mjs --lan
---

# M6 device traces

> Deferred on 2026-12-08: M6 closed without the real-device runs to put the showcase (M7)
> first. The page and procedure below stay ready; Q-012, Q-015, NFR-001/002 and ADR-0007's
> phone check stay open until they run.

M6 closes [Q-012](../06-decisions/open-questions.md#q-012) (bake position) and
[Q-015](../06-decisions/open-questions.md#q-015) (30 Hz caps), and confirms NFR-001, NFR-002 and the
phone check of [ADR-0007](../06-decisions/ADR-0007-color-pipeline.md), from traces on real
devices. The [M5 profile](m5-profile.md) only emulated phones on this Mac's GPU. NFR-020 also
needs the first Edge run and the first real iOS Safari run.

## The trace page

`examples/m7/trace.html` runs the reference scene ([`reference-hero.json`](../../examples/m7/reference-hero.json))
six times, each mounted fresh with no reveal and no pointer:

| Run | Tier | Scene | Answers |
|---|---|---|---|
| `medium`, `medium (2)` | medium | full | NFR-002 (≥ 50 fps on a mid phone) |
| `medium pipe+1`, `medium pipe+1 (2)` | medium | main drawn once more at a sub-pixel size | Q-012: what one more evaluation of main's pipe costs |
| `high` | high | full | NFR-001 (60 fps, GPU ≤ 6 ms on a mid laptop) |
| `adaptive` | probed | full | Q-015 and ADR-0015: the tier a visitor ends up on |

Each forced run settles for 3 s, then measures for 8 s. For each run it records the frame
interval (p50, p95, max), the JS time per animation frame and the GPU time where
`EXT_disjoint_timer_query_webgl2` exists (desktop Chromium and Edge; not Safari or most phones).
It also records tier changes, the GPU name, the viewport and the DPR. **Copy JSON** puts the
report on the clipboard. Over plain `http` on a LAN the clipboard may refuse, and the page then
shows the JSON to copy by hand. `?quick` halves every run, `?only=<text>` keeps the matching
runs, and `?auto` starts at once.

## Procedure

1. On this Mac, run `node tools/serve.mjs 4173 --lan`. It prints the address to open on the
   network, and in this mode refuses dot-paths (`.git`, `.env`). macOS may ask whether `node`
   can accept incoming connections: it needs to for a phone to connect.
2. Connect each device to the same network, plug it in, close other tabs, and open
   `http://<printed address>:4173/examples/m7/trace.html`. Press **Start trace** and leave the
   device alone until it shows `done` (about 90 s).
3. Paste the JSON into a section below, under the device's name.
4. **Q-015:** on the iPhone, turn on Low Power Mode, which caps animation frames at 30 Hz, and
   run `trace.html?only=adaptive`. A 30 Hz cap shows as an interval p50 near 33.3 ms. The
   question is whether `tiers` steps down to `low` when the device is not actually slow.
5. **ADR-0007:** on the phone, open `examples/m7/?tier=medium#reference-hero` and `?tier=low` (per-draw
   encoding) and compare the colour of the particles and the density glow by eye. Note any
   banding or a shift in hue.
6. **NFR-020:**
   - Edge: install it, then run `PP_EDGE=1 pnpm verify`.
   - Real iOS Safari: run the trace and the M6 demo on the iPhone.
   - iOS Simulator: needs full Xcode, then
     `sudo xcode-select -s /Applications/Xcode.app/Contents/Developer`.

## Devices

| Device | Role | Status |
|---|---|---|
| A mid laptop (integrated GPU) | NFR-001 | not yet traced |
| A mid phone (Android or iPhone, about 3 years old) | NFR-002, Q-012, ADR-0007 | not yet traced |
| An iPhone with Low Power Mode | Q-015, NFR-020 | not yet traced |
| Edge on this Mac | NFR-020 | not installed |
| iOS Simulator (iPhone 17e, iOS 27.2) | NFR-020: does iOS Safari run it | traced 2026-12-08, see below; on this Mac's GPU, so not a speed result |

## How the results decide

- **Q-012:** bake position if the mid phone misses 50 fps at `medium` *and* `pipe+1` costs over
  a third of the frame interval (its p50 against `medium`'s). Otherwise close Q-012 as no bake.
- **Q-015:** if Low Power Mode steps a phone down that holds 30 Hz steadily, pick an option from
  Q-015 and write an ADR. Otherwise close Q-015 as documented behaviour.
- **NFR-001/002:** confirmed when `high` holds 60 fps on the laptop (GPU p50 ≤ 6 ms where the
  timer exists) and `medium` holds ≥ 50 fps on the mid phone.

## Results

### This Mac (Apple Silicon, Chromium in the app's browser pane), a check of the page only

Not a mid device. It shows only that the page runs: Apple M5 Max (ANGLE Metal), 944×941 at
2x, `?quick`, 2026-12-08. Every run ran at the 120 Hz display rate (interval p50 8.3 ms, p95
9.1–9.8 ms), with JS under 0.1 ms per frame and no errors.

| Run | Tier | fps | GPU p50 (ms) |
|---|---|---|---|
| medium | medium | 120.5 | 1.14 |
| medium pipe+1 | medium | 120.5 | 1.30 |
| medium (2) | medium | 120.5 | 0.76 |
| medium pipe+1 (2) | medium | 120.5 | 1.06 |
| high | high | 120.5 | 1.24 |
| adaptive | probed `high`, kept | 120.5 | 1.13 |

GPU times this short vary by about 0.4 ms between identical runs. On a fast GPU the pipe's cost
is lost in that noise; on the mid phone it should show clearly.

### iOS Simulator: iPhone 17e, iOS 27.2, Mobile Safari, full trace

A check that iOS Safari runs the scene, not of how fast a phone is: the simulator renders on this
Mac's GPU. The device reports `Apple GPU`, 390×699 at 3x, 8 cores. Safari rounds
`performance.now()` to 1 ms and has no GPU timer query, so intervals read 17 ms (60 Hz) and JS
reads 0–1 ms.

| Run | Tier | fps | Interval p50 / p95 / max (ms) |
|---|---|---|---|
| medium | medium | 58.8 | 17 / 17 / 37 |
| medium pipe+1 | medium | 58.8 | 17 / 17 / 67 |
| medium (2) | medium | 58.8 | 17 / 17 / 17 |
| medium pipe+1 (2) | medium | 58.8 | 17 / 17 / 18 |
| high | high | 58.8 | 17 / 17 / 17 |
| adaptive | probed `medium`, kept | 58.8 | 17 / 17 / 17 |

- No errors in any run. The two single slow frames (37 and 67 ms) came in the first two runs only.
- The probe picks `medium` on iOS (Safari reports only `Apple GPU`); on desktop Chromium it picks `high`.
- The M6 demo also runs. It probed `medium` at 60 fps, the Scene select swapped to the
  custom-plugin sphere in the background, and iOS 27 Safari draws Nowind's `select-base` picker.
  The web component page (`element.html`) loads, renders and reaches `ready`.
- Copy JSON works in the simulator: `127.0.0.1` counts as a secure context. Read the report with
  `xcrun simctl pbpaste <udid>`.
- Still open: a real iPhone (speed, Low Power Mode for Q-015), a mid Android phone, a mid laptop
  and Edge. This run confirms NFR-020 for iOS Safari's engine only.

