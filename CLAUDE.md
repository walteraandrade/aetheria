# Aetheria

Top-down action RPG where sound is world information. Doors sing intervals,
bells answer them, enemies telegraph attacks by singing. Ear training through
play. Plain canvas + Web Audio, no engine, no runtime npm dependencies.

## Design rules (inviolable)

Violating any of these fails review, no matter how good the code is.

1. **No quiz mechanics.** If a mechanic asks the player to *label* a sound
   instead of *acting* on it, it does not ship. The answer is always spatial:
   move, dodge, strike.
2. **The world sings on its own; it never answers queries.** No oracle
   mechanics (ask → answer). This killed the Echo Maze probe — see
   `docs/levels-and-mechanics.md`.
3. **Attacks land only inside what the player can see.** Area attacks hit when
   their visible ring reaches the player and only inside that ring. An
   off-screen hit is a bug, not a difficulty knob.
4. **Random roots.** Sounds are synthesized at runtime with random roots
   (`randomRoot()`), so the player learns intervals, never absolute pitches.
   Nothing may depend on a fixed pitch.
5. **Progression is ear vocabulary.** A gate is passable when the player has
   found and heard the bell that answers it. Answering works at any distance.

## The scale rule

Every distance, speed, radius and hitbox is authored against a **32px tile**
and multiplied by `SCALE` (`S`) from `src/levels.js` at the point of use:
`RING_RADIUS = 95 * S`. The actual tile is `TILE = 64`. A new literal distance
that is not `N * S` is wrong.

## Architecture

| file | role |
|---|---|
| `src/main.js` | entry: UI shell, input, session boot |
| `src/world.js` | game logic: `parseMap`, `createGame`, enemy FSM (`patrol → sing → dash/ring/sweep → recover`), doors/bells |
| `src/render.js` | canvas drawing; reads game state, never mutates it |
| `src/audio.js` | Web Audio synth. Lazy: no-op until `ensureAudio()` runs, so modules are importable (and testable) headless |
| `src/intervals.js` | interval table + `randomRoot` |
| `src/levels.js` | `TILE`, `SCALE`, and the string map (`WORLD`) that seeds the pipeline |
| `src/strings.js` | ALL player-facing copy, i18n (en/pt). No copy anywhere else |
| `src/deco.js` | cosmetic props; renderer-only, never gameplay |
| `src/maps/fromAseprite.js` | adapts exported JSON into the exact shapes `parseMap` builds |
| `src/maps/session.js` | cross-map state: open doors, roots, hp |
| `tools/` | Aseprite pipeline (Lua exporter, roundtrip verifier) |

## Map pipeline

Maps are authored in Aseprite, consumed as JSON:

```
assets/maps/<name>.aseprite ──(tools/export-map.lua)──▶ public/maps/<name>.json
                                        │
                          (src/maps/fromAseprite.js)
                                        ▼
                          { level, parsed } ──▶ createGame
```

Details in `docs/map-pipeline.md`. The contract: `fromAseprite` must return
exactly what `parseMap` builds from the string map —
`tools/verify-roundtrip.mjs` proves it and `npm run check` runs it.

**Adding a new entity kind touches three places, always:** a marker in
`tools/strings-to-aseprite.lua`, a `kind` case in
`src/maps/fromAseprite.js`, and its consumer in `src/world.js` (e.g.
`KINDS.<kind>`). Miss one and the entity silently vanishes.

## Commands

```
npm run dev          # vite dev server
npm run check        # THE gate: build + map roundtrip + tests. Green before any PR.
npm test             # node --test test/
npm run map:build    # re-export maps from .aseprite (needs aseprite CLI)
npm run map:verify   # roundtrip proof for public/maps/overworld.json
```

## Testing

- Runner: `node --test`, files in `test/*.test.js`. No test framework deps.
- Pure modules (`world.js`, `intervals.js`, `maps/fromAseprite.js`,
  `levels.js`) import cleanly in Node: audio is a no-op until
  `ensureAudio()`, and nothing touches `window`/canvas at module level.
  Keep it that way.
- Game-logic tests drive `createGame` directly: build a tiny string level,
  call `resetRun`, step `update(dt)`, reach into `game.enemies` /
  `world.doors` to arrange states. No canvas, no timers, no browser.
- Design rules are test subjects: rule 3 (ring reach/containment) is asserted
  in `test/world-fsm.test.js`. When a rule can be a test, make it one.

## Prohibited

- Game engines or frameworks (Phaser died in the reboot; it stays dead).
- Runtime npm dependencies. Dev deps require a reason in the PR.
- Player-facing copy outside `src/strings.js`.
- Literal distances not scaled by `S` (see the scale rule).
- Mechanics that violate the design rules above.

## Conventions

- Plain ESM JavaScript, functional style, no classes.
- Comments state constraints and reasons the code can't show, in English, like
  the existing ones in `world.js` and `session.js`. No narration comments.
- Player-facing copy is written in-world (mist, bells, singing) — match the
  voice in `src/strings.js`.

## Factory

`/forge <task>` runs a task through the factory pipeline: researcher brief →
human gate → builder (isolated worktree, gated by `npm run check`) →
validator verdict → human gate. Agents live in `.claude/agents/`, the
orchestrator in `.claude/skills/forge/`. Only verifiable work enters the
pipeline; design/feel work stays interactive. Every run is logged in
`docs/factory-log.md`.

## Docs worth reading before designing anything

- `docs/levels-and-mechanics.md` — design history, including what was cut and why
- `docs/map-pipeline.md` — the Aseprite document layout and export contract
- `docs/world-size-bench.md` — why the world is one contiguous map
