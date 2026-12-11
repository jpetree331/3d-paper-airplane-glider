# BUILD_BRIEF.md — Paper Wings: 3D Paper Airplane Glider

## 1. Locked Stack & Environment
| Component | Pinned Version / Config |
|---|---|
| Runtime / Language | TypeScript `5.7.3` (strict mode, ES2022, bundler resolution) |
| Bundler / Dev Server | Vite `6.0.11` (locked port `5847`, `host: '127.0.0.1'`, `strictPort: true`) |
| 3D Renderer | Three.js `0.170.0` (`@types/three` `0.170.0`) |
| Test Runner | Vitest `2.1.8` (headless unit & simulation tests) |
| Package Manager | `pnpm` (Node `22+`) |
| License | MIT (`LICENSE`) |
| Deployment Target | Static bundle (`dist/`) — works on GitHub Pages, Vercel, Netlify, or local Vite |
| Secrets / API Keys | **None** (100% client-side procedural assets, textures, shaders, and Web Audio) |

## 2. Autonomy Clause
> Work autonomously to completion. Do not stop to ask for confirmation on reversible implementation choices: pick the sound default, note it in your report, and keep going. Never change the locked stack, add paid services, or touch auth/security boundaries without flagging first. Autonomy covers sensible implementation adjustments, not unrelated features or rewrites. Record every deviation, even ones that improve the result. If blocked, finish the independent work and report the specific blocker. Don't call the whole job done.

## 3. Sprint Contract
Every sprint follows `RECON → BUILD → VERIFY → DIVERGENCE → REPORT` as defined in `HOW_I_WORK.md`. Each sprint produces:
- Working, type-checked, tested code
- `docs/reports/sprint-N.md` with exact command output & verification proof
- One clean commit: `Sprint N: <summary>`

## 4. Invariants (Must Always Stay True)
1. **No NaN / Infinity in simulation**: Flight position, velocity, orientation, and airspeed remain finite under arbitrary `dt` spikes (clamped to `<= 0.05s`) and arbitrary input combinations.
2. **Cozy Explorer mode is strictly no-fail**: In Cozy mode, collisions never decrement lives or show a game-over screen; the plane performs a gentle forgiving bounce/recovery.
3. **Classic Glider mode is fair & recoverable**: Losing a plane smoothly respawns at the current room's launch desk/checkpoint with brief invulnerability (`1.5s`); zero planes remaining shows a clean retry overlay without page reload.
4. **Headless simulation purity**: Nothing under `src/sim/` imports `three` renderers, `window`, or `document`, so `pnpm test` runs purely in Node.
5. **Art-pipeline stack integrity**: `EffectComposer` uses a `HalfFloatType` MSAA render target, calls `composer.setSize(width, height)` immediately after init, runs `RenderPass → GTAOPass → UnrealBloomPass (threshold 1.0) → OutputPass (NeutralToneMapping) → FinishPass`, and excludes `userData.noAO` meshes from GTAO.
6. **Single global lighting table**: All time-of-day presets live in `src/render/lightingPresets.ts`.
7. **Corrupt localStorage never crashes**: High scores and user preferences (`lighting`, `mode`, `paperStyle`, `muted`) safely parse with schema fallbacks.
8. **Zero secrets in repo**: Public MIT repo; no credentials, tokens, or local user paths committed.
9. **Frame rate never changes game speed** (added Sprint 5): gameplay simulation runs in fixed `1/120 s` steps from an accumulator (frame time capped at `0.25 s`, at most 30 steps per frame). Visual-only effects may use the frame `dt`.
10. **The plane is never hidden by the house** (added Sprint 5): in dollhouse shots (Side, Cinematic, title, victory) ceilings and front walls are cut away; any divider, ceiling or front wall on the camera-to-plane line fades (`src/render/occlusion.ts`); the Chase camera's spring arm never ends on the far side of a wall, ceiling or floor.

## 5. Locked Decisions (Do Not Relitigate)
1. **Vanilla TypeScript + Three.js (no React)**: Keeps the real-time 60+ FPS render loop clean, small, and dependency-light.
2. **5 Interconnected Rooms in One Continuous House**: `Sunlit Study` → `Cozy Living Room` → `Sunbeam Kitchen` → `Playroom Loft` → `Conservatory & Attic Balcony` laid out linearly along `+X` (with vertical elevation climbing in Rooms 4–5) so players fly seamlessly through real open archways.
3. **Two Gameplay Modes**: `Cozy Explorer` (kid-friendly, no-fail, auto-leveling, glowing guide ribbon) and `Classic Glider` (3 planes, tighter aerodynamics, hazards, rubber-band boosts, combo chains).
4. **4 Selectable Folded Paper Styles**: `Classic Notebook`, `Origami Crimson`, `Blueprint Grid`, and `Golden Sunburst` — built as crisp creased 3D folded paper geometry with procedural paper textures.
5. **3 Selectable Time-of-Day Presets**: `Sunny Morning` (default), `Golden Afternoon`, `Cozy Sunset` — switchable on title screen or live via `L` key / HUD button.
6. **3 Camera Angles (`C` key)**: `Chase Glider` (default, silky spring-damped behind-the-wings camera), `Classic 3D Side` (nostalgic Macintosh *Glider* diorama side view!), and `Cinematic Wide`.
7. **FM-Synthesized Web Audio**: 2-operator FM synth with fixed chime ladder for Origami Stars (no rising pitch per pickup), glass shimmer for Wind Hoops, rubber-band snap, velocity-mapped wind rush, and optional cozy melody.
8. **No DOF, No SSR, No Film Grain**: Keeps miniature details crisp and kid-readable. (Sprint 5 audit: the art-pipeline note originally cited for this does not exist in the pipeline repo; the decision stands on its own merits. See `docs/AUDIT-2026-12-10.md` C1.)
9. **Real-room scale** (added Sprint 5): the plane is drawn at `PLANE_VISUAL_SCALE = 0.6` (span ~0.86 u) with collision radius `0.26`, giving ~10 wingspans of headroom and ~15 of depth, like a paper plane in a real room. The house geometry is not rescaled. Cruise 3.4 u/s (Cozy) / 4.0 u/s (Classic), full-bank turn radius ~2 u, glide ratio ~8:1 / ~6.5:1. Derivation: `docs/research/2026-12-10-scale-speed-and-camera.md`.
10. **Rooms have front walls** (added Sprint 5): each room has a windowed front wall (no shadows cast) so Chase view stays indoors; dollhouse shots cut it away.

## 6. Core Data Shapes (`src/sim/types.ts`)
Updated in Sprint 5 to match the code (the Sprint 0-4 brief had drifted; audit B24).
- `GameMode = 'cozy' | 'classic'`
- `LightingPresetId = 'morning' | 'afternoon' | 'sunset'`
- `PaperStyleId = 'notebook' | 'crimson' | 'blueprint' | 'gold'`
- `CameraMode = 'chase' | 'side' | 'wide'`
- `PlaneState`: `{ pos, prevPos, vel, yaw, pitch, roll, airspeed, boostTimer, invulnTimer, bounceTimer, inUpdraft, activeAirflowLabel, activeRoomIndex, alive }` (`prevPos` feeds the swept wall and hoop tests)
- `AirflowVolume`: `{ id, roomIndex, kind: 'updraft' | 'thermal' | 'fan_push' | 'ceiling_down', bounds, force, origin, label, active }`
- `HazardVolume`: `{ id, roomIndex, kind: 'ceiling_fan' | 'toaster' | 'candle', bounds, origin, period, phase, radius? }`
- `Collectible`: `{ id, roomIndex, kind: 'star' | 'ring' | 'rubberband', pos, radius, collected, yaw? }` (for rings, `radius` is the opening the plane must fly through)
- `RoomSpec`: `{ index, id, name, subtitle, minX, maxX, floorY, ceilingY, halfDepthZ, spawnPos, exitDoorway: { x, minY, maxY, minZ, maxZ } | null, accentHex }`

## 7. Guardrails
- Never commit `node_modules/`, `dist/`, `.env`, or personal absolute paths.
- Never hardcode per-object brightness compensations outside `lightingPresets.ts`.
- Never allow `GTAOPass` to write AO from transparent ribbons, dust motes, or cupped leaf cards (`userData.noAO = true`).
- Always keep UI clean, readable, and touch/gamepad/keyboard accessible.
