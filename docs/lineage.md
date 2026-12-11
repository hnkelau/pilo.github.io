# Lineage background

`pipeline.js` draws a random data-lineage DAG behind the page text and streams packets through it. One IIFE, no dependencies.

## TL;DR

```
build():                                             # on load (idle), width change, level change
  gen++                                              # invalidates every callback of the old scene
  scale = clamp(viewport_w / 900, .43, 1.1)          # layout below is in units = px / scale
  holes = measure(h1, typing line, tagline, avail)   # rects + buffer, boxes may not overlap
  display.y = mid(text_bottom, footer_top)           # random column; tile grid per level, scaled to fit
  lowest_row = min(typing_line_mid, display.y - clearance)
  repeat up to 4000x until 30 (or 60) valid candidates:
    root = λ in one of the 3 lowest free rows above the display
    grow(root, depth):                               # recursive, upstream only
      for 1..maxIn random input sides (up/left/right, not own output side):
        up + chance srcP          → mark source, reserve line to top edge
        else try k grid steps out → must be free line, outside holes, ≥ MIN_GAP from others
                                  → reserve line points, add λ, grow(child, depth - 1)
    reject unless: every box has input, #sources / #λ / #boxes within level bounds
    retype: 20% per box → Σ (cap 2–3), then 20% of remaining λ → ⧗ (period 1–3 s)
  scene = argmax(candidates, cells_covered, mean_nn_distance)   # 'very': also #boxes + 2·#sources
  if none: retry with the next lower level
  Y: 20% per box, λ only, second output on a free side whose target can't reach back
  draw lines (SVG), boxes (divs), display (tile grid for the level)
  warm_start: Σ/⧗ queues part-full, 70% of edges get a packet mid-flight

packets (no packet list; each packet = one div + one WAAPI animation):
  travel(stage, from, to):
    div class = shape(stage % 4)                     # circle, triangle, square, star
    animate transform from → to, speed 220 units/s ±15%
    later(impact(to), when packet reaches to's edge) # flash + bump; display: counter, chart
    onfinish: remove div, receive(to, stage, hops + 1)
  state travels in closures: (stage, hops); buffers hold [stage, hops] tuples in node.queue
  guards: hops ≥ 24 → drop, > 120 divs → Y skips its copy, gen changed → callback no-op

receive(node, stage, hops):
  λ → after 30 ms emit(stage + 1)
  Σ → queue.push; when queue.length == cap → after 30 ms emit one packet for the batch
  ⧗ → queue.push; on every full lap of its clock → emit one packet if queue non-empty
  Y → after 30 ms emit on both outputs (copy only if it can't loop)

sources: each drops a packet every 1.2–2.8 s / influx (⅓, 1, 3)
timers: all via later(); tab hidden or window blurred → freeze timers, pause animations
```

## Coordinates

- The stage is scaled with `s = clamp(W_px / 900, .43, 1.1)`, so all layout runs in *units* (`W = W_px / s`). Boxes are a fixed size in units, which is why phones look like a zoomed-out desktop.
- Grid: `GX = 60` columns, `GY = 80` rows (64 when the viewport is under 600px). Box half-size `BOX = 24`.
- `measure()` reads the text blocks (`h1`, typing line, `.track`, `.avail`) and the footer as rectangles in units. The typing line's width is the widest word measured on a canvas, so it doesn't change as the text types.

## Placement (`build()` → `attempt()`)

1. **Display**: vertically centred between the bottom of the text and the top of the footer (at least `BUF + 40` below the text). It goes in a random column with room for its 150-unit width.
2. **Rows**: the lowest row is capped at the typing line's midpoint and at 90 units above the display. No box sits under the text block.
3. **Growth**: the root λ sits in one of the 3 lowest free rows above the display. `grow(n, depth)` recurses *upstream*:
   - It picks 1..`maxIn` input sides from up/left/right, excluding the box's own output side.
   - On `up`, with probability `srcP` (default .3), it becomes a **source**: a vertical line to the top edge.
   - Otherwise it places a child `k` steps away (`reach`), then recurses with `depth - 1`.
4. **Constraints** checked per candidate:
   - `free`: every grid point on the connecting line is unused. Lines reserve points, so tree edges never cross.
   - `inHole`: the box plus `BUF` must not overlap a text rectangle.
   - `crowded`: at least `MIN_GAP` (88, or `L.gap`) from any existing box.
5. **Validation**: a candidate is rejected unless every box has an input, and the source count, λ count and total box count are within the level's bounds.
6. **Typing**: Σ (aggregator) and ⧗ (window) are each drawn with 20% chance per box, keeping at least one λ. After drawing, Y (duplicator) is assigned to λ boxes that have a free side whose target doesn't reach back (`reaches`), which prevents loops.
7. **Selection**: up to 4000 attempts, keeping 30 valid layouts (60 for `many`). The best is chosen by `spread`: the number of occupied 4×4 cells, then the mean nearest-neighbour distance. Levels with `many` also score boxes plus 2× sources. If none are found, it falls back to the next lower level.

Density: `f = clamp(W·H / (1300·740), 1, 2)` scales depth, source, λ and box targets for large screens.

Same `?seed=N` → same layout (mulberry32 PRNG).

## Levels (`LEVELS`)

| key | depth | src | boxes |
|---|---|---|---|
| simple | 2–3 | 2–3 | 3–5 |
| complex | 3–4 | 3–6 | ≤12 |
| very | 5–7 | 6–16 | 12–40, `many`, `gap: 76`, `srcP: .55` |

## Runtime

- **Sources** drop a packet every `1.2–2.8 s / influx` (influx steps ⅓, 1, 3).
- `receive` → `emit` after `DWELL = 30 ms`, depending on box type:
  - **λ**: increments `stage`. The packet's shape is `stage % 4`: circle → triangle → square → star.
  - **Σ**: buffers `cap` (2–3) packets, then emits one.
  - **⧗**: buffers packets and emits one per `period` (1–3 s). The pie and hand animations share the timer's phase, so the release happens on a full lap.
  - **Y**: emits on both outputs (capped by `MAX_PKTS = 120`, and skipped if the second target now reaches back).
- **Display**: a grid of 150×60 tiles chosen per level (`TILES`). Size follows the level; it scales down (≥ 50%) to fit between text and footer. Lines only connect if they land ≥ 24 units inside its edge. No flash, bump or tooltip.
  - simple: chart
  - complex: chart, shape bars, total + 12-bit counter, avg latency
  - very: those + throughput (now / max), avg hops, moving + held, arrivals per source
  - chart: throughput per hit (hits in last 5 s ÷ 5), scaled to all-time min/max, point drawn in the arriving shape; starts empty, scrolls at 8 points.
  - packets carry `m = { born, src }` for latency and per-source counts; Σ/⧗ forward the oldest packet's `m`.
- **Motion**: packets are absolutely-positioned divs moved with WAAPI `transform`, so they run on the compositor. Lines are static SVG. `impact` is scheduled at the edge of the target box, not its centre.
- **Warm start**: Σ and ⧗ queues start part-full, and 70% of links begin with a packet already in flight.
- **Guards**: `MAX_HOPS = 24`. Every callback checks `my === gen`, so a rebuild invalidates the previous scene's timers.

## Scheduler

`later(fn, ms)` wraps `setTimeout` with remaining-time bookkeeping:
- `freeze()` stores what's left on each timer.
- `thaw()` re-arms them.
- `sync()` freezes when `document.hidden || !document.hasFocus()` and pauses every animation in `.bg`.

The result: no burst of packets when the tab comes back.

## Interaction

- **Hover** (pointer devices only): lights the upstream and downstream lineage and shows a tooltip with rate, total and buffer state. The display's tooltip shows now, average and total.
- **Click a box**: rotates its output 90°. A Y box skips rotations that would create a loop.
- **Menu**: settings are stored in `localStorage` under `pilo-lineage-level`, `pilo-influx` and `pilo-scheme`:
  - **level** rebuilds with a new seed
  - **influx** reschedules drops
  - **scheme** sets `--scene` and forces a repaint
- **Rebuild**: happens on width change (debounced 250 ms), not height, so mobile URL-bar resizes don't trigger it.
- **Reduced motion**: the scene is drawn statically with no packets.
