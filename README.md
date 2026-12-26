# Particle Portrait — AKSHAY

A drone-show-style WebGL piece: a drifting nebula of light condenses into a
rotating lattice sphere, unravels in a vortex, and re-forms as a dot-matrix
portrait. The name is then written in light underneath, over a night skyline
with fireworks.

## Run

ES modules and canvas pixel reads need a local server (opening the file directly won't work):

```bash
python3 -m http.server 5179
```

Then open http://localhost:5179

## Replace the portrait / name

Edit `src/config.js`, or use URL params:

```
http://localhost:5179/?name=PRIYA&img=assets/priya.png
```

- Best input: a head-and-shoulders PNG with a **transparent background**
  (alpha = where particles go). A plain JPG works too and gets a soft oval mask.
- `assets/portrait.png` was cut out with macOS's built-in Vision person
  segmentation and cropped to head and shoulders.

## Interaction

- Move the pointer (or drag on touch): camera parallax, and the drones ripple away from it.
- Double-click / double-tap / `R` / `Space`: replay.
- `?t=12` jumps the timeline (handy for tuning), `?debug` exposes `window.__stats`.

## Files

| File | Role |
| --- | --- |
| `src/sampler.js` | Canvas pixel sampling: hex-grid dots, local contrast, line carving, rim light, depth relief; name glyph sampling |
| `src/shaders.js` | GPU motion (cloud → sphere → vortex → portrait), colour, sprites, final grade |
| `src/scenery.js` | Stars, skyline + horizon haze, aura, fireworks pool |
| `src/main.js` | Scene, timeline, camera, post-processing (trails → bloom → grade) |

The only dependency is Three.js r170, loaded from jsDelivr via an import map.

## Also in this repo

- [jai-shri-ram/](jai-shri-ram/): "जय श्री राम" written 10,800 times until the words become Hanuman ji (9:16 reel). Live at https://techakshay.github.io/particle-portrait/jai-shri-ram/
