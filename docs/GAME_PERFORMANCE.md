# Village rendering review

The largest reductions were in repeated menu objects, scenery outside the player's view and material changes on characters. The changes preserve all four render tiers, all 24 maps and the 16-seat limit.

## Reproduce a run

Use Godot 4.5.1 with the Compatibility renderer and an imported project. From the repository root, run the [world benchmark](../apps/village/measure_world.gd) with a fresh output folder for each build.

```powershell
godot --path apps/godot --resolution 1280x800 --disable-vsync --script ../village/measure_world.gd -- .superpowers/reviews/world-run
```

The script renders the 3D world without the HUD or networking. It uses Medium quality, fixed simulation steps, seeded village generation, six travelers for the menu and 16 for play. Each camera gets 60 warmup frames and 120 measured frames. The output folder contains world.json and one PNG of each scene. Compare like scenes using the same engine, driver, display, power settings and resolution. A headless run cannot supply render counters.

## Local results

These paired captures used Godot 4.5.1 on Windows with an RTX 5060 and OpenGL Compatibility at 1280 × 800. Draw calls and primitive counts are medians from Godot's per-frame render monitors, including shadow work. Timings are local wall-clock intervals between post-draw signals. They include scheduling noise and do not isolate GPU execution time. The frame intervals varied between runs. Treat the table as a workload comparison and avoid extrapolating an FPS result to other devices.

| Scene | Draw calls before → after | Primitives before → after | Median interval, ms before → after | P95 interval, ms before → after |
| --- | ---: | ---: | ---: | ---: |
| Menu | 2,499 → 1,276 | 296,564 → 242,952 | 2.410 → 1.551 | 3.405 → 1.893 |
| Hearthwood council | 1,416 → 1,264 | 1,159,730 → 540,598 | 1.779 → 1.593 | 2.543 → 1.892 |
| Hearthwood overview | 2,074 → 1,912 | 1,333,055 → 912,103 | 2.068 → 1.835 | 2.490 → 2.204 |
| Silver Lake council | 1,429 → 1,271 | 1,281,134 → 515,686 | 1.840 → 1.583 | 2.435 → 1.896 |
| Silver Lake street | 579 → 554 | 840,818 → 285,898 | 1.106 → 1.170 | 1.450 → 1.411 |
| Mistspire council | 1,419 → 1,283 | 1,615,254 → 670,110 | 1.583 → 1.521 | 2.017 → 1.799 |
| Mistspire street | 316 → 318 | 966,630 → 374,410 | 1.185 → 0.978 | 1.444 → 1.087 |

Applying an unchanged 16-seat snapshot to the world took a median of 80 µs, down from 375 µs across 101 calls. Building a village took a median of 34.553 ms, down from 39.753 ms over one switch to each of the 24 maps. This measures scene construction before drawing. Village switches can still exceed a 16.7 ms frame budget.

## Changes and checks

- Dense instances use 48-unit blocks. Godot can skip whole off-camera groups. Smaller blocks added too many submissions in wide views. Some views still trade a few extra calls for less geometry.
- Static siblings with matching meshes share a draw. Buildings, moving sails and title scenery keep separate transforms. The campfire appears warmer on the menu in the comparison captures. Lighting and shadow coverage can change slightly when grouping instances.
- Cylinders and cones use straight sides without extra height subdivisions. Snow and embers each use a single instanced mesh. Reduced motion hides both, and Low quality still limits embers to 12 and disables weather.
- Costume materials and shadows update on spawn, elimination and revival. A packed grid with a blocked border replaces the per-tile dictionary in the reachability pass.
- Run `pnpm.cmd game:check` to exercise geometry, quality changes, navigation and matches. The before and after logs matched on reachable tile and streetside site counts for the 24 villages in that benchmark. The current navigation suite covers 30 villages. Physical mobile performance remains unmeasured.
