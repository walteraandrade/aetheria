# Aetheria

Top-down action RPG where sound is world information. Doors sing, bells answer
them, creatures sing before they strike. The mist took the colour and the
music; listening gives them back. The answer is always spatial (move, roll,
strike), never "name the interval".

![Colour comes back as the mist lifts](docs/media/lift.jpg)

## Controls

| action | keyboard / mouse | gamepad |
|---|---|---|
| walk | arrows, WASD | left stick, d-pad |
| listen | Space | A |
| strike | J, X, click | X |
| roll | Shift, K | B |
| pause | Esc, P | Start |
| fullscreen | F11 | settings menu |

## Dev

```
npm install
npm run dev              # browser
npm run check            # build + map roundtrip + tests
npm run desktop          # run in Electron
npm run desktop:package  # release/aetheria-<platform>/
```

The desktop commands use an Electron distribution already on disk
(`/usr/lib/electron43` by default): `-- --electron <dir>` points elsewhere. Add
`--smoke` to the packaged binary to check that it loads and draws a map.

Plain canvas + Web Audio, no engine. Sounds are synthesized at runtime with
random roots, so the player learns intervals, not absolute pitches.

Art: Tiny Swords by Pixel Frog (`ASSETS_LICENSE.md`). Type: League Spartan,
SIL OFL (`public/fonts/LeagueSpartan-OFL.txt`).
