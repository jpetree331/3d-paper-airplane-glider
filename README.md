# Paper Wings — 3D Paper Airplane Glider ✈️🏠☀️

A sunlit, cozy 3D web tribute to the classic Macintosh game **Glider**, built with **Three.js**, **TypeScript**, and **Vite** — 100% procedural (zero external asset downloads, zero API keys, MIT licensed).

Fly a hand-folded 3D paper airplane through **5 interconnected sunlit miniature rooms**, riding warm brass floor vents, hearth thermals, and kettle steam, bouncing off toy drums, dodging spinning ceiling fans and classic pop-up toasters, and soaring out the **Conservatory Attic Balcony** into the open sky!

---

## Highlights

- **A real glide**: a small paper plane in a big room. It always sinks a little, so you ride
  floor vents and thermals to stay up, thread the wind hoops, and find the golden arch out of
  the house. About 6-8 seconds across each room at cruise, and room to turn around anywhere.
- **Game structure**: room checkpoints, room select for every room you've reached, a pause
  menu (resume, restart room, restart run, quit), a results screen with stars and time per
  room, and saved best score and time per mode. First flight shows a short controls card.
- **A camera that never loses the plane**: dollhouse cutaway in Side and Cinematic views,
  walls that fade when they get between you and the plane, and a Chase camera that swings
  around corners instead of hiding behind a wall.
- **Two Joyful Flight Modes**:
  - **Cozy Explorer (Kid-Friendly / No-Fail)**: Gentle sink rate, subtle auto-leveling, glowing swirling wind-guide ribbon, and playful soft bounces off walls/furniture — ideal for 4–6 year olds!
  - **Classic Glider (Arcade Challenge)**: 3 Paper Planes, true pitch-for-speed energy exchange, spinning ceiling fans, timed pop-up toasters, flickering lantern candles, Wind Hoop combo multipliers, and Rubber-Band Boosters.
- **5 Interconnected Miniature Diorama Rooms**:
  1. **The Sunlit Study** — Oak writing desk, glowing banker's lamp, hardcover stacks, brass floor vents.
  2. **Cozy Living Room** — Woven geometric rug, plush armchair, brick fireplace thermal, spinning wooden ceiling fan.
  3. **Sunbeam Kitchen** — Checkered ceramic tiles, steaming copper kettle, classic chrome pop-up toaster, hanging copper pans.
  4. **Playroom Loft** — Wooden block castle, **Bouncy Toy Drum**, tailwind desk fan, glowing paper lanterns, stairwell updraft.
  5. **Conservatory & Attic Balcony** — Arched glass skylight, cupped leaf-card potted plants, grand thermal column, and Golden Victory Balcony Arch into drifting clouds.
- **4 Folded Paper Styles**: *Notebook*, *Origami Red*, *Blueprint*, and *Sunburst Gold* (procedural canvas albedo + paper-fiber bump maps + crisp folded geometry + wingtip air trails).
- **Render stack following [`JamesIV4/art-pipeline`](https://github.com/JamesIV4/art-pipeline) techniques** (the pipeline targets Godot and Blender; these are Three.js adaptations):
  - `EffectComposer` on an HDR `HalfFloatType` MSAA 4x render target, device pixel ratio capped at 1.5
  - `RenderPass` → `GTAOPass` (excluding `userData.noAO` transparent FX, foliage and faded walls) → `UnrealBloomPass` (threshold `1.0`) → `OutputPass` (`NeutralToneMapping`) → finish `ShaderPass` (4-tap sharpen `0.27`, aspect-correct vignette, saturation `1.12`, interleaved-gradient-noise dither `±0.5/255`)
  - Single central lighting preset table (`Sunny Morning`, `Golden Afternoon`, `Cozy Sunset`) with a procedural sky dome, `PMREMGenerator` reflections and emissive scaling
  - Readability pass judged from the real game camera: ink outline on the paper plane's folds, dark outline shells on stars and rubber bands
  - Cupped leaf-card houseplants with blended shading normals
  - Swirling 3-strand wind-guide ribbon with Hoskins sine-free hash noise and a near-camera fade
  - Press **`P`** in-game to open the live **Art Pipeline Inspector** and toggle passes in real time
- **2-Operator FM Web Audio Synth**: Warm AdLib-inspired FM bell chimes (fixed musical ladder), glassy Wind Hoop sparkles, elastic rubber-band snaps, velocity-mapped breeze, and an optional cozy FM gliding melody.

---

## Controls

| Action | Keyboard | Gamepad |
|---|---|---|
| Bank Left / Right | `A` / `D` or `←` / `→` | Left Stick X or D-pad |
| Climb / Dive (swap with **Invert Pitch** on the title or pause menu) | `W` / `S` or `↑` / `↓` | Left Stick Y or D-pad |
| Rubber-Band Boost | `Space` / `Shift` | `A` |
| Launch / Resume / Fly Again (menus) | `Enter` | `A` |
| Restart Room (costs a plane in Classic) | `R` | `B` |
| Cycle Camera (`Chase` / `Classic Side` / `Cinematic`) | `C` | `Y` |
| Cycle Lighting (`Morning` / `Afternoon` / `Sunset`) | `L` | `X` |
| Toggle Sound | `M` | — |
| Toggle Live Art Pipeline Inspector | `P` | — |
| Pause | `Esc` or the ❚❚ Pause button | `Start` |

Touch: drag on the screen to steer and pitch. Switching tabs pauses the game automatically.

---

## Quick Start

```bash
pnpm install
pnpm dev
```

Open **http://127.0.0.1:5847** in any modern browser.

### Scripts

- `pnpm dev` — Start local Vite dev server (`http://127.0.0.1:5847`)
- `pnpm test` — Run headless Vitest simulation & invariant suite (`src/sim/` has zero DOM/WebGL coupling)
- `pnpm build` — Run strict `tsc --noEmit` + production Vite build (`dist/`)
- `pnpm preview` — Preview production bundle locally

---

## Engineering Workflow & Architecture

This repository was designed and built following the structured AI-assisted development workflow documented in [`HOW_I_WORK.md`](HOW_I_WORK.md):

- **Research Before Code**: [`docs/research/2026-12-10-glider-architecture-and-art-pipeline.md`](docs/research/2026-12-10-glider-architecture-and-art-pipeline.md)
- **Standing Contract**: [`BUILD_BRIEF.md`](BUILD_BRIEF.md) & [`paper_wings_master_plan.md`](paper_wings_master_plan.md)
- **Sprint History & Verification**: [`docs/reports/`](docs/reports/) (`sprint-0.md` through `sprint-4.md`)

```text
src/
├── sim/        # Pure headless flight physics, world layout, collisions & game state (Vitest-tested)
├── render/     # Art-pipeline EffectComposer stack & central lighting preset rig
├── art/        # Folded paper plane, 5-room diorama, procedural PBR maps, leaf-card foliage, airflow FX, guide ribbon & particles
├── audio/      # 2-operator FM Web Audio synthesizer & velocity-mapped wind bed
├── ui/         # Paper-craft title menu, minimal HUD & live Art Pipeline Inspector
└── main.ts     # Zero-allocation animation loop & camera controller
```

---

## License

[MIT](LICENSE) © 2026 jpetree331
