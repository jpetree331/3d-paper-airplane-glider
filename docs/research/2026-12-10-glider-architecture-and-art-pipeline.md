# 2026-12-10 — 3D Paper Airplane Glider Architecture, Aerodynamics & Art Pipeline

> **Correction (Sprint 7, 2026-12-10, `docs/AUDIT-2026-12-10.md` C1):** two of the sources
> below, `techniques/threejs-render-stack-and-foliage.md` and
> `research/2026-11-30-dirt-buster-art-passes-1-2.md`, do not exist in `JamesIV4/art-pipeline`
> (checked at its latest commit `81b8242`, 2026-10-26, which contains no Three.js material).
> The numbers attributed to them (GTAO radius 0.8 / exponent 1.4 / thickness 1.2 / scale 1.15,
> `environmentIntensity` 0.25-0.30, sun azimuth 62-82 degrees, the DOF/SSR/grain rejection)
> are untraceable and should be read as the Sprint 0-4 builder's own choices. The other cited
> notes (`post-processing-stack.md`, `lighting-calibration.md`, `magic-guide-trail.md`,
> `fm-synth-audio.md`) do exist; they target Godot and were adapted. This note is otherwise
> left as written. Superseded for scale, speed and camera by
> `2026-12-10-scale-speed-and-camera.md`, and for readability by
> `2026-12-10-readability-art-pass.md`.

## Question
How should we architect a joyful, sunlit 3D Paper Airplane Glider web game in Three.js + TypeScript so that:
1. Flight feels genuinely buoyant, tactile, and graceful for both a 4–6 year old (Cozy Mode) and older players (Classic Glider Mode),
2. The visual presentation faithfully ports the `JamesIV4/art-pipeline` Three.js render stack, lighting calibration, procedural textures, instanced foliage, and swirling guide trail without requiring offline Blender/Godot builds, and
3. The codebase stays modular, cleanly tested, fast (60+ FPS), and safe to publish as a public MIT-licensed repository?

## Sources
- `JamesIV4/art-pipeline/techniques/threejs-render-stack-and-foliage.md` (Three.js EffectComposer + HalfFloat MSAA 4x + GTAOPass + UnrealBloomPass + OutputPass + Finish ShaderPass, lighting preset tables, instanced cupped leaf crowns, GTAO `_overrideVisibility` exclusion for `userData.noAO`).
- `JamesIV4/art-pipeline/research/2026-11-30-dirt-buster-art-passes-1-2.md` (Pass 1 lighting & post-fx review lessons, Pass 2 foliage & ground density, fog distance, sun azimuth 62–82°, `environmentIntensity` 0.25–0.30, rejected effects: SSR, DOF, film grain).
- `JamesIV4/art-pipeline/techniques/lighting-calibration.md` (Single global lighting preset table; never compensate per asset for lighting).
- `JamesIV4/art-pipeline/techniques/post-processing-stack.md` (HDR bloom threshold 1.0, sharpen 0.27, aspect-correct vignette, interleaved gradient noise dither ±0.5/255).
- `JamesIV4/art-pipeline/techniques/magic-guide-trail.md` (Swirling wispy wayfinding ribbon using Hoskins sine-free hash, wrapped `mod(time, 600)`, near-camera fade; avoids noisy arrows or candy breadcrumbs).
- `JamesIV4/art-pipeline/techniques/fm-synth-audio.md` (2-operator FM audio character, fixed chime ladders rather than per-pickup rising pitch, warm non-harsh timbre instead of raw square waves).
- Three.js aerodynamics & stylized diorama research (arcade lift/drag/gravity + velocity alignment weathervaning, inertial banking into turns, zero per-frame vector allocations in hot loops, `PMREMGenerator` environment lighting, tight shadow frustum).

## Findings
1. **Render Stack (`EffectComposer`)**:
   - Creating `WebGLRenderTarget` with `{ type: THREE.HalfFloatType, samples: 4 }` provides HDR headroom for threshold-1.0 selective bloom plus 4x MSAA.
   - **Critical gotcha**: `EffectComposer(renderer, customTarget)` treats the target's device-pixel dimensions as CSS size until `composer.setSize(width, height)` is called once immediately after construction.
   - Pass order must be: `RenderPass` → `GTAOPass` (radius 0.8, distanceExponent 1.4, thickness 1.2, scale 1.15, 16 samples, Poisson denoise) → `UnrealBloomPass` (threshold `1.0`, strength `0.26–0.32`, radius `0.45`) → `OutputPass` (`NeutralToneMapping`) → Finish `ShaderPass` (4-tap unsharp mask `0.27`, aspect-correct vignette `0.28`, saturation `1.12`, interleaved gradient noise dither `±0.5/255`).
   - `GTAOPass` must wrap `_overrideVisibility` (or skip `userData.noAO` meshes) so transparent airflow ribbons, dust motes, leaf cards, and speed rings do not speckle the AO G-buffer.
2. **Lighting & Palette Calibration**:
   - Keep all lighting profiles in one central table (`Sunny Morning`, `Golden Afternoon`, `Cozy Sunset`).
   - Place the directional sun over the right shoulder (azimuth ~64°–80°, elevation ~36°–52°) so room interiors and furniture faces catch warm sunlight while throwing readable diagonal shadows across hardwood floors.
   - Pair warm key sun with a cool blue `HemisphereLight` for rich colored shadows.
   - Feed a procedural sky dome into `PMREMGenerator.fromScene` and keep `scene.environmentIntensity` at `0.26–0.30` so warm woods and paper don't desaturate into grey.
   - Register emissive props (lamps, embers, stars, rings, skylight dust shafts) with a central intensity multiplier per lighting preset so sunset makes interiors glow warmly without per-object hacks.
   - Shadows: `PCFShadowMap` (`2048×2048`, bias `-0.0004`, normalBias `0.03`, radius `2.5`) with the directional shadow ortho frustum tracking the active room tightly.
3. **Glider Flight Physics (Arcade-Aerodynamic Hybrid)**:
   - Pure realism causes frustrating nose-down dives and stalls for young players; pure free-camera flying loses the magic of riding updrafts.
   - Best model: forward airspeed `v` governed by pitch-to-speed energy exchange (`dive` builds speed up to `vMax`, `climb` trades speed for altitude down to `vMin`), steady gentle glide sink rate (`-0.65 m/s` to `-1.1 m/s` depending on mode), smooth **inertial banking** (`roll` drives `yaw` turn rate), and **airflow volume forces** (vertical floor vents, fireplace chimney thermal, kettle steam plume, horizontal oscillating desk fans, downward ceiling fan downdraft).
   - **Cozy Explorer Mode**: gentler sink rate, forgiving auto-leveling when steering is released, soft bouncy wing-tap on walls/floors (never loses a plane), and brighter swirling wind-guide ribbon.
   - **Classic Glider Mode**: sharper energy exchange, 3 paper planes (extra planes at star milestones), rubber-band dash boosters (`Space`), ceiling-fan / toaster / candle hazards, and timed combo chains.
   - All physics calculations live in pure, headless TypeScript modules (`src/sim/`) with zero DOM/WebGL coupling so Vitest can deterministically test lift, vents, collisions, room transitions, and scoring.
4. **Audio Direction**:
   - Synthesize all SFX and optional gentle ambient melody with a lightweight 2-operator FM engine built on the Web Audio API (sine carrier + modulated sine operator with envelope attenuation), matching `fm-synth-audio.md`: warm bell chimes (fixed musical ladder for stars—no rising-pitch spam!), glassy shimmer for wind hoops, crisp rubber-band snap, gentle filtered air-rush scaled smoothly to airspeed, and soft paper crinkle on bumps.

## Decision
- **Stack**: Vite `6.0.11`, TypeScript `5.7.3`, Three.js `0.170.0`, Vitest `2.1.8` (dev server port `5174`). Zero external runtime asset CDNs or secrets; 100% self-contained procedural geometry, canvas PBR textures (albedo + bump + roughness), custom shaders, and Web Audio FM synth.
- **World**: 5 interconnected sunlit rooms laid out along a traversable miniature diorama house (`Sunlit Study` → `Cozy Living Room` → `Sunbeam Kitchen` → `Playroom Loft` → `Conservatory & Attic Balcony`) with open arched doorways, floor/ceiling airflow toys, potted leaf-card plants, and an open sky finale.
- **Visual Pipeline**: Faithful Three.js port of `JamesIV4/art-pipeline` with 3 live time-of-day presets (`Sunny Morning`, `Golden Afternoon`, `Cozy Sunset`) plus a clean toggleable Debug/Pipeline HUD (`P`) so anyone inspecting the open-source demo can toggle GTAO, Bloom, Finish Pass, and Lighting Presets live!
- **Workflow**: Follow `HOW_I_WORK.md` strictly—standing docs first, 5 focused sprints (Sprint 0–4), automated unit tests + browser visual verification + independent verifier pass, sprint reports in `docs/reports/`, and clean MIT public release to `https://github.com/jpetree331/3d-paper-airplane-glider.git`.

## Rejected
- **React / React Three Fiber**: Unnecessary bundle weight and reconciler overhead for a pure 3D real-time flight diorama; vanilla TypeScript + Three.js keeps the render loop lean, deterministic, and easy to read.
- **Depth of Field (DOF), Screen-Space Reflections (SSR), Film Grain**: Explicitly rejected in `2026-11-30-dirt-buster-art-passes-1-2.md` — DOF blurs what kids aim at, SSR adds cost with little payoff in a warm matte miniature house, and film grain fights a crisp paper-and-wood aesthetic.
- **External GLB/PNG asset downloads**: Keeps the repo fast, self-contained, zero-license-ambiguity (pure MIT), and guaranteed to run offline out of the box.
- **Per-pickup escalating pitch chimes**: Explicitly avoided per `fm-synth-audio.md`; stars play a fixed crisp bell arpeggio while full room clears earn a distinct celebration fanfare.
