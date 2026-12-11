import type {
  CameraMode,
  GameMode,
  LightingPresetId,
  PaperStyleId,
  PlaneState,
} from '../sim/types.ts';
import {
  formatTime,
  isPracticeRun,
  roomRating,
  type RunRecordOutcome,
  type RunState,
  type StoredPreferences,
} from '../sim/gameState.ts';
import { FLIGHT_CONFIG } from '../sim/flight.ts';
import type { PipelineToggles } from '../render/renderStack.ts';
import { LIGHTING_PRESETS, LIGHTING_PRESET_ORDER } from '../render/lightingPresets.ts';
import { PAPER_STYLES } from '../art/paperPlane.ts';

export interface HudHandlers {
  onStartRun: (startRoom: number) => void;
  onSelectStartRoom: (room: number) => void;
  onPause: () => void;
  onResume: () => void;
  onRestartRoom: () => void;
  onRestartRun: () => void;
  onReturnTitle: () => void;
  onSelectMode: (mode: GameMode) => void;
  onSelectPaper: (style: PaperStyleId) => void;
  onSelectLighting: (preset: LightingPresetId) => void;
  onCycleCamera: () => void;
  onToggleMute: () => void;
  onToggleMusic: () => void;
  onToggleInvertPitch: () => void;
  onBoostClick: () => void;
  onTogglePipeline: (patch: Partial<PipelineToggles> & { guideRibbon?: boolean }) => void;
}

/** Things the HUD shows that aren't part of the run or the saved preferences. */
export interface HudContext {
  roomNames: string[];
  /** Room the next run will start in (title screen room select). */
  startRoom: number;
  /** What the last finished run changed in saved progress (results screen badges). */
  lastRecord: RunRecordOutcome | null;
}

const CAMERA_LABELS: Record<CameraMode, string> = {
  chase: 'Chase',
  side: 'Classic Side',
  wide: 'Cinematic',
};

function stars(n: number): string {
  const k = Math.max(0, Math.min(3, n));
  return '★'.repeat(k) + '☆'.repeat(3 - k);
}

export class GameHud {
  private readonly root: HTMLElement;
  private readonly handlers: HudHandlers;
  private pipelineOpen = false;
  private guideVisible = true;
  private roomBannerTimer = 0;
  private bannerTitle = '';
  private bannerSub = '';
  private hintVisible = false;
  private hintMode: GameMode = 'cozy';
  private hintInvert = false;

  // Dynamic HUD element refs updated per frame without DOM churn
  private scoreEl: HTMLElement | null = null;
  private starsEl: HTMLElement | null = null;
  private livesEl: HTMLElement | null = null;
  private boostEl: HTMLElement | null = null;
  private roomEl: HTMLElement | null = null;
  private speedFillEl: HTMLElement | null = null;
  private speedValEl: HTMLElement | null = null;
  private altValEl: HTMLElement | null = null;
  private timeEl: HTMLElement | null = null;
  private airTagEl: HTMLElement | null = null;
  private bannerEl: HTMLElement | null = null;
  private bannerTitleEl: HTMLElement | null = null;
  private bannerSubEl: HTMLElement | null = null;

  // Last values written, so per-frame updates only touch the DOM on change (audit B22 note)
  private last = { score: -1, stars: '', lives: '', boost: '', room: '', speed: '', alt: '', time: '', air: '' };

  constructor(root: HTMLElement, handlers: HudHandlers) {
    this.root = root;
    this.handlers = handlers;
  }

  public togglePipelinePanel(run: RunState, prefs: StoredPreferences, toggles: PipelineToggles, ctx: HudContext): void {
    this.pipelineOpen = !this.pipelineOpen;
    this.renderScreen(run, prefs, toggles, ctx);
  }

  public showRoomBanner(title: string, subtitle: string): void {
    this.bannerTitle = title;
    this.bannerSub = subtitle;
    if (this.bannerTitleEl) this.bannerTitleEl.textContent = title;
    if (this.bannerSubEl) this.bannerSubEl.textContent = subtitle;
    this.roomBannerTimer = 3.1;
    this.bannerEl?.classList.add('visible');
  }

  /** First-flight controls card; stays until hideHintCard(). */
  public showHintCard(mode: GameMode, invertPitch: boolean): void {
    this.hintVisible = true;
    this.hintMode = mode;
    this.hintInvert = invertPitch;
    this.appendHintCard();
  }

  public hideHintCard(): void {
    this.hintVisible = false;
    const el = this.root.querySelector('#hint-card');
    if (el) {
      el.classList.add('leaving');
      window.setTimeout(() => el.remove(), 400);
    }
  }

  public isHintVisible(): boolean {
    return this.hintVisible;
  }

  private appendHintCard(): void {
    if (!this.hintVisible || this.root.querySelector('#hint-card')) return;
    const card = document.createElement('div');
    card.className = 'hint-card';
    card.id = 'hint-card';
    const up = this.hintInvert ? 'dive' : 'climb';
    const down = this.hintInvert ? 'climb' : 'dive';
    card.innerHTML = `
      <div class="hint-title">Your plane always glides gently downward</div>
      <div class="hint-row"><span class="kbd">←</span><span class="kbd">→</span> bank and turn</div>
      <div class="hint-row"><span class="kbd">↑</span> ${up} &nbsp; <span class="kbd">↓</span> ${down} for speed</div>
      <div class="hint-row">Ride the <strong>floor vents</strong> to rise · fly <strong>through</strong> the blue hoops</div>
      <div class="hint-row"><span class="kbd">Space</span> rubber-band boost · <span class="kbd">Esc</span> pause</div>
      ${
        this.hintMode === 'classic'
          ? '<div class="hint-row hint-warn">Classic: touching the floor, furniture or a wall costs a plane.</div>'
          : '<div class="hint-row">Cozy: bumps just bounce you. Find the golden arch at the end of the house!</div>'
      }
    `;
    this.root.appendChild(card);
  }

  public updateTelemetry(run: RunState, plane: PlaneState, roomName: string, dt: number): void {
    if (this.roomBannerTimer > 0) {
      this.roomBannerTimer = Math.max(0, this.roomBannerTimer - dt);
      if (this.roomBannerTimer <= 0) {
        this.bannerEl?.classList.remove('visible');
      }
    }

    if (run.phase !== 'playing') return;
    const L = this.last;

    if (this.scoreEl && L.score !== run.score) {
      L.score = run.score;
      this.scoreEl.textContent = `${run.score}`;
    }
    const starsTxt = `${run.starsCollected}/${run.totalStars}`;
    if (this.starsEl && L.stars !== starsTxt) {
      L.stars = starsTxt;
      this.starsEl.textContent = starsTxt;
    }
    const livesTxt = run.mode === 'cozy' ? 'Cozy' : `x${run.lives}`;
    if (this.livesEl && L.lives !== livesTxt) {
      L.lives = livesTxt;
      this.livesEl.textContent = livesTxt;
    }
    const boostTxt = run.mode === 'cozy' ? 'Ready' : `x${run.rubberBands}`;
    if (this.boostEl && L.boost !== boostTxt) {
      L.boost = boostTxt;
      this.boostEl.textContent = boostTxt;
    }
    const roomTxt = `${run.currentRoomIndex + 1}/5 ${roomName}`;
    if (this.roomEl && L.room !== roomTxt) {
      L.room = roomTxt;
      this.roomEl.textContent = roomTxt;
    }
    // Gauge spans this mode's real speed range (Sprint 4 used a fixed 4.5-18 range).
    const cfg = FLIGHT_CONFIG[run.mode];
    const speedTxt = plane.airspeed.toFixed(1);
    if (L.speed !== speedTxt) {
      L.speed = speedTxt;
      const pct = Math.min(100, Math.max(4, ((plane.airspeed - cfg.minSpeed) / (cfg.boostSpeed - cfg.minSpeed)) * 100));
      if (this.speedFillEl) this.speedFillEl.style.width = `${pct.toFixed(0)}%`;
      if (this.speedValEl) this.speedValEl.textContent = `${speedTxt} m/s`;
    }
    const altTxt = Math.max(0, plane.pos.y).toFixed(1);
    if (this.altValEl && L.alt !== altTxt) {
      L.alt = altTxt;
      this.altValEl.textContent = `${altTxt} m`;
    }
    const timeTxt = formatTime(run.elapsedRunSec);
    if (this.timeEl && L.time !== timeTxt) {
      L.time = timeTxt;
      this.timeEl.textContent = timeTxt;
    }
    if (this.airTagEl) {
      const label = plane.activeAirflowLabel ?? '';
      if (L.air !== label) {
        L.air = label;
        if (label) {
          // Arrow from the label's meaning: downdraft vs. tailwind vs. lift (audit B25-style fix)
          const lower = label.toLowerCase();
          const arrow = lower.includes('wash') ? '↓' : lower.includes('tailwind') ? '→' : '↑';
          this.airTagEl.textContent = `${arrow} ${label}`;
          this.airTagEl.classList.add('visible');
        } else {
          this.airTagEl.classList.remove('visible');
        }
      }
    }
  }

  public renderScreen(run: RunState, prefs: StoredPreferences, toggles: PipelineToggles, ctx: HudContext): void {
    this.root.innerHTML = '';
    this.last = { score: -1, stars: '', lives: '', boost: '', room: '', speed: '', alt: '', time: '', air: '' };

    if (run.phase === 'title') {
      this.renderTitleOverlay(prefs, ctx);
      return;
    }

    if (run.phase === 'playing') {
      this.renderPlayingHud(run, prefs, toggles, ctx);
      return;
    }

    if (run.phase === 'paused') {
      this.renderPlayingHud(run, prefs, toggles, ctx);
      this.renderPauseOverlay(run, prefs);
      return;
    }

    if (run.phase === 'victory') {
      this.renderEndOverlay(true, run, ctx);
      return;
    }

    if (run.phase === 'gameover') {
      this.renderEndOverlay(false, run, ctx);
    }
  }

  private renderTitleOverlay(prefs: StoredPreferences, ctx: HudContext): void {
    const backdrop = document.createElement('div');
    backdrop.className = 'overlay-backdrop';
    const progress = prefs.progress[prefs.mode];

    const lightingPills = LIGHTING_PRESET_ORDER.map((id) => {
      const p = LIGHTING_PRESETS[id];
      return `<button class="pill-btn ${prefs.lighting === id ? 'active' : ''}" data-lighting="${id}">
        <span class="swatch" style="background:${p.swatch}"></span>${p.label}
      </button>`;
    }).join('');

    const paperPills = PAPER_STYLES.map((st) => {
      return `<button class="pill-btn ${prefs.paperStyle === st.id ? 'active' : ''}" data-paper="${st.id}">
        <span class="swatch" style="background:${st.swatch}"></span>${st.name}
      </button>`;
    }).join('');

    const roomPills = ctx.roomNames
      .map((name, i) => {
        const locked = i > progress.furthestRoom;
        const short = name.replace(/^The /, '').replace(/ & .*$/, '');
        return `<button class="pill-btn room-pill ${ctx.startRoom === i ? 'active' : ''}" data-room="${i}" ${
          locked ? 'disabled title="Reach this room to unlock it"' : ''
        }>
          <span class="room-num">${i + 1}</span>${locked ? '🔒' : short}
          ${locked ? '' : `<span class="room-stars">${stars(progress.roomBestStars[i] ?? 0)}</span>`}
        </button>`;
      })
      .join('');

    const totalBestStars = progress.roomBestStars.reduce((a, b) => a + b, 0);
    const records: string[] = [];
    if (progress.bestScore > 0) records.push(`Best score <strong>${progress.bestScore}</strong>`);
    if (progress.bestTimeSec !== null) records.push(`Best time <strong>${formatTime(progress.bestTimeSec)}</strong>`);
    if (totalBestStars > 0) records.push(`Stars found <strong>${totalBestStars}/15</strong>`);

    backdrop.innerHTML = `
      <div class="paper-card title-card">
        <div class="card-content">
          <span class="title-kicker">3D Sunlit Diorama Glider</span>
          <h1 class="title-heading">Paper Wings</h1>
          <p class="title-sub">
            Glide a hand-folded paper airplane through 5 sunlit rooms. Your plane always sinks a
            little, so ride the warm floor vents, thread the wind hoops, gather origami stars, and
            find the golden arch out of the Conservatory.
          </p>

          <div class="picker-grid">
            <div>
              <div class="picker-group-label">Flight Mode</div>
              <div class="pill-row">
                <button class="pill-btn ${prefs.mode === 'cozy' ? 'active' : ''}" data-mode="cozy">
                  Cozy Explorer (No-Fail)
                </button>
                <button class="pill-btn ${prefs.mode === 'classic' ? 'active' : ''}" data-mode="classic">
                  Classic Glider (3 Planes)
                </button>
              </div>
            </div>

            <div>
              <div class="picker-group-label">Options</div>
              <div class="pill-row">
                <button class="pill-btn ${prefs.invertPitch ? 'active' : ''}" id="btn-invert">
                  Invert Pitch: ${prefs.invertPitch ? 'On (↑ dives)' : 'Off (↑ climbs)'}
                </button>
                <button class="pill-btn" id="btn-title-sound">${prefs.muted ? 'Sound Off' : 'Sound On'}</button>
              </div>
            </div>

            <div class="span-2">
              <div class="picker-group-label">Start In Room ${ctx.startRoom > 0 ? '<span class="practice-tag">Practice: bests need a run from room 1</span>' : ''}</div>
              <div class="pill-row room-row">${roomPills}</div>
            </div>

            <div>
              <div class="picker-group-label">Folded Paper Style</div>
              <div class="pill-row">${paperPills}</div>
            </div>

            <div>
              <div class="picker-group-label">Sunlit Time of Day (Live Preview)</div>
              <div class="pill-row">${lightingPills}</div>
            </div>

          </div>

          ${records.length ? `<div class="records-strip">${records.join(' · ')}</div>` : ''}

          <div class="launch-row">
            <button class="primary-btn" id="btn-launch">${
              ctx.startRoom > 0 ? `Launch in Room ${ctx.startRoom + 1}` : 'Launch Paper Plane'
            }</button>
          </div>

          <div class="controls-strip">
            <span><span class="kbd">WASD</span> / <span class="kbd">Arrows</span> Bank &amp; Pitch</span>
            <span><span class="kbd">Space</span> Boost</span>
            <span><span class="kbd">Esc</span> Pause</span>
            <span><span class="kbd">R</span> Restart Room</span>
            <span><span class="kbd">C</span> Camera</span>
            <span><span class="kbd">L</span> Lighting</span>
            <span><span class="kbd">Enter</span> / 🎮 A Launch</span>
          </div>
        </div>
      </div>
    `;

    this.root.appendChild(backdrop);

    backdrop.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => this.handlers.onSelectMode(btn.dataset.mode as GameMode));
    });
    backdrop.querySelectorAll<HTMLButtonElement>('[data-room]').forEach((btn) => {
      btn.addEventListener('click', () => this.handlers.onSelectStartRoom(Number(btn.dataset.room)));
    });
    backdrop.querySelectorAll<HTMLButtonElement>('[data-paper]').forEach((btn) => {
      btn.addEventListener('click', () => this.handlers.onSelectPaper(btn.dataset.paper as PaperStyleId));
    });
    backdrop.querySelectorAll<HTMLButtonElement>('[data-lighting]').forEach((btn) => {
      btn.addEventListener('click', () => this.handlers.onSelectLighting(btn.dataset.lighting as LightingPresetId));
    });
    backdrop.querySelector('#btn-invert')?.addEventListener('click', () => this.handlers.onToggleInvertPitch());
    backdrop.querySelector('#btn-title-sound')?.addEventListener('click', () => this.handlers.onToggleMute());
    backdrop.querySelector('#btn-launch')?.addEventListener('click', () => this.handlers.onStartRun(ctx.startRoom));
  }

  private renderPlayingHud(run: RunState, prefs: StoredPreferences, toggles: PipelineToggles, ctx: HudContext): void {
    const lightLabel = LIGHTING_PRESETS[prefs.lighting].label;
    const roomName = ctx.roomNames[run.currentRoomIndex] ?? '';

    const top = document.createElement('div');
    top.className = 'hud-top';
    top.innerHTML = `
      <div class="hud-cluster">
        <div class="hud-pill"><span id="hud-room">${run.currentRoomIndex + 1}/5 ${roomName}</span></div>
        <div class="hud-pill">★ <span id="hud-stars">${run.starsCollected}/${run.totalStars}</span></div>
        <div class="hud-pill">Score <span id="hud-score">${run.score}</span></div>
        <div class="hud-pill">⏱ <span id="hud-time">${formatTime(run.elapsedRunSec)}</span></div>
        <div class="hud-pill">✈ <span id="hud-lives">${run.mode === 'cozy' ? 'Cozy' : `x${run.lives}`}</span></div>
        <button class="hud-pill hud-btn hud-interactive" id="btn-boost" title="Spacebar Boost">
          ⚡ <span id="hud-boost">${run.mode === 'cozy' ? 'Ready' : `x${run.rubberBands}`}</span>
        </button>
      </div>
      <div class="hud-cluster">
        <button class="hud-pill hud-btn hud-interactive" id="btn-cam">Cam: ${CAMERA_LABELS[prefs.cameraMode]}</button>
        <button class="hud-pill hud-btn hud-interactive" id="btn-light">${lightLabel}</button>
        <button class="hud-pill hud-btn hud-interactive" id="btn-mute">${prefs.muted ? 'Sound Off' : 'Sound On'}</button>
        <button class="hud-pill hud-btn hud-interactive" id="btn-pipe">Pipeline (P)</button>
        <button class="hud-pill hud-btn hud-interactive" id="btn-pause">❚❚ Pause</button>
      </div>
    `;

    const bottom = document.createElement('div');
    bottom.className = 'hud-bottom';
    bottom.innerHTML = `
      <div class="gauge-card">
        <div class="gauge-row"><span>AIRSPEED</span><span id="hud-speed-val">–</span></div>
        <div class="gauge-bar"><div class="gauge-fill" id="hud-speed-fill" style="width:40%"></div></div>
        <div class="gauge-row"><span>ALTITUDE</span><span id="hud-alt-val">–</span></div>
      </div>
    `;

    // Banner keeps its text across re-renders (audit B15: it used to come back blank).
    const banner = document.createElement('div');
    banner.className = `room-banner ${this.roomBannerTimer > 0 ? 'visible' : ''}`;
    banner.innerHTML = `
      <div class="room-banner-title" id="banner-title"></div>
      <div class="room-banner-sub" id="banner-sub"></div>
    `;

    const airTag = document.createElement('div');
    airTag.className = 'air-tag';
    airTag.id = 'hud-air-tag';

    this.root.append(top, bottom, banner, airTag);

    this.roomEl = top.querySelector('#hud-room');
    this.starsEl = top.querySelector('#hud-stars');
    this.scoreEl = top.querySelector('#hud-score');
    this.timeEl = top.querySelector('#hud-time');
    this.livesEl = top.querySelector('#hud-lives');
    this.boostEl = top.querySelector('#hud-boost');
    this.speedFillEl = bottom.querySelector('#hud-speed-fill');
    this.speedValEl = bottom.querySelector('#hud-speed-val');
    this.altValEl = bottom.querySelector('#hud-alt-val');
    this.airTagEl = airTag;
    this.bannerEl = banner;
    this.bannerTitleEl = banner.querySelector('#banner-title');
    this.bannerSubEl = banner.querySelector('#banner-sub');
    if (this.bannerTitleEl) this.bannerTitleEl.textContent = this.bannerTitle;
    if (this.bannerSubEl) this.bannerSubEl.textContent = this.bannerSub;

    top.querySelector('#btn-boost')?.addEventListener('click', () => this.handlers.onBoostClick());
    top.querySelector('#btn-cam')?.addEventListener('click', () => this.handlers.onCycleCamera());
    top.querySelector('#btn-light')?.addEventListener('click', () => {
      const nextIdx = (LIGHTING_PRESET_ORDER.indexOf(prefs.lighting) + 1) % LIGHTING_PRESET_ORDER.length;
      this.handlers.onSelectLighting(LIGHTING_PRESET_ORDER[nextIdx]);
    });
    top.querySelector('#btn-mute')?.addEventListener('click', () => this.handlers.onToggleMute());
    top.querySelector('#btn-pipe')?.addEventListener('click', () => this.togglePipelinePanel(run, prefs, toggles, ctx));
    // "Menu" used to quit the run outright (audit B11); it now pauses.
    top.querySelector('#btn-pause')?.addEventListener('click', () => this.handlers.onPause());

    if (run.phase === 'playing') this.appendHintCard();

    if (this.pipelineOpen) {
      const panel = document.createElement('div');
      panel.className = 'pipeline-panel hud-interactive';
      panel.innerHTML = `
        <h4>Art Pipeline Stack</h4>
        <label class="pipeline-toggle">
          <span>GTAO Contact AO</span>
          <input type="checkbox" id="chk-gtao" ${toggles.gtao ? 'checked' : ''} />
        </label>
        <label class="pipeline-toggle">
          <span>HDR Bloom (Threshold 1.0)</span>
          <input type="checkbox" id="chk-bloom" ${toggles.bloom ? 'checked' : ''} />
        </label>
        <label class="pipeline-toggle">
          <span>Finish (Sharpen + Vignette)</span>
          <input type="checkbox" id="chk-finish" ${toggles.finish ? 'checked' : ''} />
        </label>
        <label class="pipeline-toggle">
          <span>Swirling Wind Guide</span>
          <input type="checkbox" id="chk-guide" ${this.guideVisible ? 'checked' : ''} />
        </label>
        <label class="pipeline-toggle">
          <span>FM Gliding Melody</span>
          <input type="checkbox" id="chk-music" ${prefs.musicEnabled ? 'checked' : ''} />
        </label>
      `;
      this.root.appendChild(panel);

      panel.querySelector<HTMLInputElement>('#chk-gtao')?.addEventListener('change', (e) => {
        this.handlers.onTogglePipeline({ gtao: (e.target as HTMLInputElement).checked });
      });
      panel.querySelector<HTMLInputElement>('#chk-bloom')?.addEventListener('change', (e) => {
        this.handlers.onTogglePipeline({ bloom: (e.target as HTMLInputElement).checked });
      });
      panel.querySelector<HTMLInputElement>('#chk-finish')?.addEventListener('change', (e) => {
        this.handlers.onTogglePipeline({ finish: (e.target as HTMLInputElement).checked });
      });
      panel.querySelector<HTMLInputElement>('#chk-guide')?.addEventListener('change', (e) => {
        this.guideVisible = (e.target as HTMLInputElement).checked;
        this.handlers.onTogglePipeline({ guideRibbon: this.guideVisible });
      });
      panel.querySelector<HTMLInputElement>('#chk-music')?.addEventListener('change', () => {
        this.handlers.onToggleMusic();
      });
    }
  }

  private renderPauseOverlay(run: RunState, prefs: StoredPreferences): void {
    const backdrop = document.createElement('div');
    backdrop.className = 'overlay-backdrop';
    const restartNote = run.mode === 'classic' ? ' <small>(uses a plane)</small>' : '';
    backdrop.innerHTML = `
      <div class="paper-card" style="max-width:460px;text-align:center;">
        <div class="card-content">
          <span class="title-kicker">Paused · Room ${run.currentRoomIndex + 1} · ${formatTime(run.elapsedRunSec)}</span>
          <h2 class="title-heading" style="font-size:30px;">Take a Breather</h2>
          <p class="title-sub">Your paper airplane is hovering safely in mid-air.</p>
          <div class="launch-row menu-col">
            <button class="primary-btn" id="btn-resume">Resume Gliding</button>
            <button class="pill-btn" id="btn-restart-room">Restart This Room${restartNote}</button>
            <button class="pill-btn" id="btn-restart-run">Restart From Room ${run.startRoomIndex + 1}</button>
            <button class="pill-btn" id="btn-title">Quit to Title</button>
          </div>
          <div class="pill-row" style="margin-top:12px;">
            <button class="pill-btn" id="btn-p-cam">Cam: ${CAMERA_LABELS[prefs.cameraMode]}</button>
            <button class="pill-btn ${prefs.invertPitch ? 'active' : ''}" id="btn-p-invert">Invert Pitch: ${prefs.invertPitch ? 'On' : 'Off'}</button>
            <button class="pill-btn" id="btn-p-sound">${prefs.muted ? 'Sound Off' : 'Sound On'}</button>
          </div>
        </div>
      </div>
    `;
    this.root.appendChild(backdrop);
    backdrop.querySelector('#btn-resume')?.addEventListener('click', () => this.handlers.onResume());
    backdrop.querySelector('#btn-restart-room')?.addEventListener('click', () => this.handlers.onRestartRoom());
    backdrop.querySelector('#btn-restart-run')?.addEventListener('click', () => this.handlers.onRestartRun());
    backdrop.querySelector('#btn-title')?.addEventListener('click', () => this.handlers.onReturnTitle());
    backdrop.querySelector('#btn-p-cam')?.addEventListener('click', () => this.handlers.onCycleCamera());
    backdrop.querySelector('#btn-p-invert')?.addEventListener('click', () => this.handlers.onToggleInvertPitch());
    backdrop.querySelector('#btn-p-sound')?.addEventListener('click', () => this.handlers.onToggleMute());
    backdrop.querySelector<HTMLButtonElement>('#btn-resume')?.focus();
  }

  private renderEndOverlay(isVictory: boolean, run: RunState, ctx: HudContext): void {
    const backdrop = document.createElement('div');
    backdrop.className = 'overlay-backdrop';
    const rec = ctx.lastRecord;
    const practice = isPracticeRun(run);

    const rows = ctx.roomNames
      .map((name, i) => {
        const visited = i >= run.startRoomIndex && i <= run.furthestRoomIndex;
        if (!visited) return '';
        return `<tr><td>${i + 1}. ${name}</td><td class="r-stars">${stars(roomRating(run, i))}</td><td>${formatTime(
          run.roomTimeSec[i] ?? 0
        )}</td></tr>`;
      })
      .join('');

    const badges: string[] = [];
    if (rec?.newBestScore) badges.push('New best score!');
    if (rec?.newBestTime) badges.push('New best time!');
    if (rec?.newRoomsUnlocked) badges.push('New room unlocked!');

    backdrop.innerHTML = `
      <div class="paper-card" style="max-width:560px;text-align:center;">
        <div class="card-content">
          <span class="title-kicker">${isVictory ? 'Open Sky Reached!' : 'Paper Folded'}${practice ? ' · Practice' : ''}</span>
          <h2 class="title-heading" style="font-size:34px;">
            ${isVictory ? 'Magnificent Flight!' : 'Out of Paper Planes'}
          </h2>
          <p class="title-sub">
            ${
              isVictory
                ? practice
                  ? 'You reached the golden arch! Start from room 1 to set a best time.'
                  : 'You glided through all 5 sunlit rooms and out through the golden arch!'
                : run.lastCrashReason || 'Your last paper plane came to a gentle landing.'
            }
          </p>
          ${badges.length ? `<div class="badge-row">${badges.map((b) => `<span class="badge">${b}</span>`).join('')}</div>` : ''}
          <div class="stat-grid">
            <div class="stat-box"><div class="stat-val">${run.score}</div><div class="stat-lbl">Score</div></div>
            <div class="stat-box"><div class="stat-val">${run.starsCollected}/${run.totalStars}</div><div class="stat-lbl">Origami Stars</div></div>
            <div class="stat-box"><div class="stat-val">${formatTime(run.elapsedRunSec)}</div><div class="stat-lbl">Flight Time</div></div>
          </div>
          <table class="room-table"><tbody>${rows}</tbody></table>
          <div class="launch-row">
            ${
              isVictory
                ? '<button class="primary-btn" id="btn-again">Fly Again</button>'
                : run.currentRoomIndex > 0
                  ? `<button class="primary-btn" id="btn-retry-room">Retry Room ${run.currentRoomIndex + 1}</button>
                     <button class="pill-btn" id="btn-again" style="flex:0 0 150px;">From Room 1</button>`
                  : '<button class="primary-btn" id="btn-again">Try Again</button>'
            }
            <button class="pill-btn" id="btn-menu" style="flex:0 0 130px;">Main Menu</button>
          </div>
        </div>
      </div>
    `;
    this.root.appendChild(backdrop);
    backdrop.querySelector('#btn-again')?.addEventListener('click', () => this.handlers.onStartRun(0));
    backdrop
      .querySelector('#btn-retry-room')
      ?.addEventListener('click', () => this.handlers.onStartRun(run.currentRoomIndex));
    backdrop.querySelector('#btn-menu')?.addEventListener('click', () => this.handlers.onReturnTitle());
  }
}
