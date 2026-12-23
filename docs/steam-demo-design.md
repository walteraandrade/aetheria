# Aetheria — Steam demo design and build contract

The bar: a stranger opens this on Steam, is hooked in 60 seconds, and plays to
the end without anyone explaining anything.

**The hook: the world gets its colour and its music back as you learn to
listen.** The mist swallowed both. Every zone starts drowned in cold mist with
one thin drone. Clear it (its doors open, its creatures silent) and the mist
lifts, colour floods in, and the music fills out (five layers, spread over all
the zones). Progress is
something you see and hear, not a number.

The inviolable rules in `CLAUDE.md` still hold. This file adds to them.

## Combat

Each leap means one move, always, for every creature:

| leap | move | answer |
|---|---|---|
| p5 | `dash` — straight charge | leave the line |
| m3 | `ring` — expanding blast | get far |
| tritone | `sweep` — closing ring | press in against the singer |
| p4 | `bolt` — a flying note | strike it back |
| p8 | `mend` — heals the creatures around it | strike the singer before it ends |

- The telegraph looks the same for every attack of a creature. The ear decides.
- **The dodge roll grants no invulnerability.** It is only fast feet. An
  i-frame would make listening optional.
- Damage happens when the drawn thing touches the player: ring radius crosses
  the player's distance, bolt overlaps the body. Never by timer.
- Touching a creature that is not charging pushes; it does not hurt.
- After an attack a creature is winded (`recover`): that is the opening.
- A boss only bleeds while winded, two hits per opening. Otherwise swinging blindly beats listening.
- The wrong bell bites for 1, but never kills. The door sings again and its phrase starts over.
- Slain creatures stay slain for the run. Bosses return at full health if you fall.
- A fallen player wakes at the last shrine touched, healed. Doors stay open.

| kind | attacks | notes |
|---|---|---|
| `scout` | dash | 2 hp |
| `grunt` | dash, ring | 3 hp |
| `archer` | bolt | 2 hp, keeps its distance; a returned bolt kills it |
| `monk` | mend | 2 hp, backs away; a hit while singing silences it |
| `boss` (the Warden) | dash, ring, sweep | 10 hp; from half health it sings two leaps and does both, in order |
| `mother` | dash, ring, sweep, bolt | 16 hp; phase 2 (≤ 2/3) pairs, phase 3 (≤ 1/3) triples and faster. Returned bolts hurt it for 2 |

Killing a boss breaks the seal on `sealed` portals of that map. A boss on a
map with no sealed portal ends the run as a win.

### Fairness numbers

- Singing lasts `songs * 1.0 s + reaction`; leap `i` is sung at `delay = i * 1.0`. Phases shorten
  only the reaction (never under 0.45 s).
- Queued strikes: the next starts at least 1.2 s after the previous one *resolves*, and a short
  replay of its leap opens that gap. A pair never puts `sweep` right after `ring`, nor `ring` right after `dash`.
- The view is 704 units tall, so nothing attacks from farther than `170 * S`: every aggro,
  bolt range and `SWEEP_RADIUS` respects it.
- `swing()` resolves bolts, then creatures, then bells. A bell rings only if nothing else was hit.
- Waking or arriving gives 2 s of grace: creatures do not notice the player.
- No `setTimeout` in game logic: every delay is counted down in `update(dt)`.

## Modules and contracts

Pure modules import in Node with no `window`. Nobody changes another slice's
files; what a slice needs from another is below.

### `src/audio.js` (slice A)

```
ensureAudio()
setVolumes({ master, music, sfx })            // 0..1
setPaused(bool)                               // suspends the context
singInterval(semitones, root, voice, gain, pan = 0, delay = 0)
     // voice: 'bell' | 'door' | 'scout' | 'grunt' | 'archer' | 'monk' | 'boss' | 'mother'
     // two notes, then silence; total <= 1.0 s. Ducks the music so the leap is always clear.
setMusic({ zone, mode, layers, danger, boss }) // call freely every frame; acts on change only
     // layers 0..5, danger/boss booleans
sfx.{sword, hitEnemy(pan), hurt, doorOpen(pan), victory, enemyDie(pan), dodge, shoot(pan),
     deflect(pan), mend(pan), heal, shrine, vessel, wrongBell, lift, step, ui, uiBack, roar(pan)}()
```

### `src/world.js` (slice C) — `createGame({ level, parsed, setHint, onEnd, onPortal, emit })`

`emit(type, data)` is optional. Types: `hit {x,y,boss}`, `kill {x,y,kind}`,
`hurt {x,y}`, `swing {x,y,fx,fy}`, `dodge {x,y,fx,fy}`, `deflect {x,y}`, `shrine {x,y}`,
`vessel {x,y}`, `door {x,y}`, `lift {zone}`, `phase {x,y}`, `stone {id}`,
`unseal {x,y}`, `strike {x,y,move}`.

Returned world: `{ game, level, bells, doors, portals, shrines, vessels, stones, deco,
update(dt), interact(), swing(), dodge(), resetRun(keepDoors) }`. State the renderer and HUD read:

```
game.player   { x,y,w,h, hp,maxHp, inv, fx,fy, moving, sword, swordCd, dodge, dodgeCd }  // dodge: seconds of roll left
game.enemies  { x,y,w,h, kind, boss, hp,hpMax, dead, state, t, dx,dy, ring, flash, phase, awake,
                song, songT }
      // song: array of interval keys being sung; songT: seconds since the singing began (leap i sounds from i*1.0)
      state: patrol | stalk | sing | dash | ring | sweep | bolt | mend | recover
game.bolts    [{ x,y,vx,vy,r, returned }]
game.ripples, game.flash, game.activeDoor, game.zone (zone object), game.lifted (Set of zone ids)
game.time     seconds played, monotonic; animations use this, never performance.now()
door          { x,y,w,h, open, song, step }   portal { ..., sealed, open }
shrine { x,y, lit }   vessel { x,y, taken }   stone { x,y,id, near }
input:        game.keys (lowercase KeyboardEvent.key) and game.stick { x, y } (analog, -1..1)
```

A zone lifts when no closed door stands in it and no creature that spawned in it is alive.
Lifting is monotonic: once lifted, always lifted.

`src/maps/session.js` (slice C) keeps everything across maps, and gains
`serialize()` → plain JSON and `resume(json)`; both must round-trip. `onSave(json)`
fires at shrines, doors, vessels, kills, lifts, falls and portals. `respawn()` wakes the player at
the last shrine. `state.stats = { time, falls }`. `createSession` also takes `emit`. The checkpoint is
`{ map, x, y }` and defaults to the overworld's player marker, so a fall before any shrine works.
Slain creatures are keyed by spawn position. A final win calls `onSave` with `completed: true`,
and `resume` refuses such a save: the title offers no Continue.

### `src/render.js` (slice B) — `draw(ctx, world, { dt, seeLeap, shake, flash })`

World view is 704 units tall and as wide as the window's aspect allows (clamped
1:1 to 21:9). The canvas is at device resolution; `draw` applies the zoom.
`src/fx.js` exports `fx.emit(type, data)` (same types as above) and owns particles, shake
and hit-stop: `fx.timeScale()` is read by the main loop, which
scales only the `dt` given to `world.update`; `draw` always receives real `dt` and fx counts down with it, so a
hit-stop always ends. `fx.reset()` runs on map change. No HUD on the canvas.
`seeLeap` is the hearing-accessibility option, off by default: two dots drawn over the
singer whose height difference is the size of the leap. It shows, never names.

### Shell (slice D) — `index.html`, `style.css`, `main.js`, `strings.js`, `input.js`, `settings.js`, `hud.js`, `desktop/`

Title (continue / new / settings / credits / quit on desktop), pause, settings (three
volumes, screen shake, flashes, see the leap, language, fullscreen), death and ending
screens with time and falls, HUD (hearts, boss bar, zone name card, hint toast),
gamepad and keyboard everywhere, save in `localStorage`. Desktop shell in Electron with
no npm dependency: it packages an Electron build that is already on disk.

Controls: move arrows/WASD/stick · listen Space/A · strike X/J/click/gamepad X ·
roll Shift/K/gamepad B · pause Esc/P/Start.

### Copy keys (slice D writes them all, slice C may call any)

`hint.` bellRung, doorSang, doorStep, doorOpened, wrongBell, enemySings, bossSings, enemyDies, hurtDash,
hurtRing, hurtSweep, hurtBolt, deflect, mended, silenced, shrine, vessel, sealed, unsealed, lifted ·
`zone.<id>` and `stone.<id>` for every id in `src/zones.js` / `stones` in `src/levels.js` ·
`boss.boss`, `boss.mother`. `hint.*` may hold `<strong>`; everything else is plain text.
`setHint(html)` is the only way world.js talks.

Desktop serves `dist/` over a custom `app://` scheme (standard, secure, `supportFetchAPI`), because
`file://` breaks the absolute `/maps` and `/assets` URLs.

## Out of this build

Steamworks (achievements, cloud), store art, Windows signing: these need Walter's
Steam account. Decoy leaps and more regions: next.

Length, measured: a bot with a perfect ear finishes in under 4 minutes of game time. No human has
been timed yet.
