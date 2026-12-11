# AGENTS.md — Paper Wings: 3D Paper Airplane Glider

Entry point for any AI agent working on this repository.

## What This Project Is
**Paper Wings** (`3d-paper-airplane-glider`) is a sunlit, stylized 3D Paper Airplane Glider web game built with Three.js + TypeScript + Vite, inspired by the classic Macintosh game *Glider* and implementing the Three.js visual art-pipeline stack from `JamesIV4/art-pipeline`.

## Read Before Touching Code
1. `HOW_I_WORK.md` — Sprint contract, report template, safety rails.
2. `BUILD_BRIEF.md` — Locked stack, invariants, locked decisions, autonomy clause, guardrails.
3. `paper_wings_master_plan.md` — Sprint breakdown, acceptance checks, verifier blocks.
4. `docs/research/2026-12-10-glider-architecture-and-art-pipeline.md` — Technical & visual research.
5. Latest `docs/reports/sprint-*.md` — Current project history and verification evidence.

## Commands
- `pnpm install` — Install pinned dependencies
- `pnpm dev` — Run Vite dev server on `http://localhost:5174`
- `pnpm test` — Run Vitest headless simulation & invariant test suite
- `pnpm build` — Run TypeScript strict check (`tsc --noEmit`) + production Vite bundle
- `pnpm preview` — Serve production build locally

## Hard Rules
- **Public MIT repo**: Never commit secrets, tokens, personal paths, or `.env` files.
- **Zero-allocation hot loops**: Do not allocate `THREE.Vector3` / `THREE.Quaternion` inside per-frame physics/render updates where scratch objects work.
- **Single lighting table**: All lighting presets live in `src/render/lightingPresets.ts`. Never add per-object brightness hacks.
- **Headless simulation**: Keep flight physics, airflow volumes, collisions, and game state pure inside `src/sim/` so Vitest runs without WebGL/DOM.
- **Honest verification**: Every sprint report must list exact commands, outputs, and what was visually verified vs. not verified.
