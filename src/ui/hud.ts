import type {
  CameraMode,
  GameMode,
  LightingPresetId,
  PaperStyleId,
  PlaneState,
} from '../sim/types.ts';
import type { RunState, StoredPreferences } from '../sim/gameState.ts';
import type { PipelineToggles } from '../render/renderStack.ts';
import { LIGHTING_PRESETS, LIGHTING_PRESET_ORDER } from '../render/lightingPresets.ts';
import { PAPER_STYLES } from '../art/paperPlane.ts';

export interface HudHandlers {
  onStartRun: () => void;
  onResume: () => void;
  onReturnTitle: () => void;
  onSelectMode: (mode: GameMode) => void;
  onSelectPaper: (style: PaperStyleId) => void;
  onSelectLighting: (preset: LightingPresetId) => void;
  onCycleCamera: () => void;
  onToggleMute: () => void;
  onToggleMusic: () => void;
  onBoostClick: () => void;
  onTogglePipeline: (patch: Partial<PipelineToggles> & { guideRibbon?: boolean }) => void;
}

const CAMERA_LABELS: Record<CameraMode, string> = {
  chase: 'Chase',
  side: 'Classic Side',
  wide: 'Cinematic',
};

export class GameHud {
  private readonly root: HTMLElement;
  private readonly handlers: HudHandlers;
  private pipelineOpen = false;
  private guideVisible = true;
  private roomBannerTimer = 0;

  // Dynamic HUD element refs updated per frame without DOM churn
  private scoreEl: HTMLElement | null = null;
  private starsEl: HTMLElement | null = null;
  private livesEl: HTMLElement | null = null;
  private boostEl: HTMLElement | null = null;
  private roomEl: HTMLElement | null = null;
  private speedFillEl: HTMLElement | null = null;
  private speedValEl: HTMLElement | null = null;
  private altValEl: HTMLElement | null = null;
  private airTagEl: HTMLElement | null = null;
  private bannerEl: HTMLElement | null = null;
  private bannerTitleEl: HTMLElement | null = null;
  private bannerSubEl: HTMLElement | null = null;

  constructor(root: HTMLElement, handlers: HudHandlers) {
    this.root = root;
    this.handlers = handlers;
  }

  public togglePipelinePanel(run: RunState, prefs: StoredPreferences, toggles: PipelineToggles): void {
    this.pipelineOpen = !this.pipelineOpen;
    this.renderScreen(run, prefs, toggles);
  }

  public showRoomBanner(title: string, subtitle: string): void {
    if (this.bannerTitleEl) this.bannerTitleEl.textContent = title;
    if (this.bannerSubEl) this.bannerSubEl.textContent = subtitle;
    this.roomBannerTimer = 3.1;
    this.bannerEl?.classList.add('visible');
  }

  public updateTelemetry(
    run: RunState,
    plane: PlaneState,
    roomName: string,
    dt: number
  ): void {
    if (this.roomBannerTimer > 0) {
      this.roomBannerTimer = Math.max(0, this.roomBannerTimer - dt);
      if (this.roomBannerTimer <= 0) {
        this.bannerEl?.classList.remove('visible');
      }
    }

    if (run.phase !== 'playing') return;

    if (this.scoreEl) this.scoreEl.textContent = `${run.score}`;
    if (this.starsEl) this.starsEl.textContent = `${run.starsCollected}/${run.totalStars}`;
    if (this.livesEl) {
      this.livesEl.textContent = run.mode === 'cozy' ? 'Cozy' : `x${run.lives}`;
    }
    if (this.boostEl) {
      this.boostEl.textContent = run.mode === 'cozy' ? 'Ready' : `x${run.rubberBands}`;
    }
    if (this.roomEl) {
      this.roomEl.textContent = `${run.currentRoomIndex + 1}/5 ${roomName}`;
    }
    if (this.speedFillEl) {
      const pct = Math.min(100, Math.max(10, ((plane.airspeed - 4.5) / 13.5) * 100));
      this.speedFillEl.style.width = `${pct.toFixed(0)}%`;
    }
    if (this.speedValEl) {
      this.speedValEl.textContent = `${plane.airspeed.toFixed(1)} m/s`;
    }
    if (this.altValEl) {
      this.altValEl.textContent = `${Math.max(0, plane.pos.y).toFixed(1)} m`;
    }
    if (this.airTagEl) {
      if (plane.activeAirflowLabel) {
        const isDown = plane.activeAirflowLabel.toLowerCase().includes('wash');
        this.airTagEl.textContent = `${isDown ? '↓' : '↑'} ${plane.activeAirflowLabel}`;
        this.airTagEl.classList.add('visible');
      } else {
        this.airTagEl.classList.remove('visible');
      }
    }
  }

  public renderScreen(
    run: RunState,
    prefs: StoredPreferences,
    toggles: PipelineToggles
  ): void {
    this.root.innerHTML = '';

    if (run.phase === 'title') {
      this.renderTitleOverlay(run, prefs);
      return;
    }

    if (run.phase === 'playing') {
      this.renderPlayingHud(run, prefs, toggles);
      return;
    }

    if (run.phase === 'paused') {
      this.renderPlayingHud(run, prefs, toggles);
      this.renderPauseOverlay();
      return;
    }

    if (run.phase === 'victory') {
      this.renderEndOverlay(true, run);
      return;
    }

    if (run.phase === 'gameover') {
      this.renderEndOverlay(false, run);
    }
  }

  private renderTitleOverlay(run: RunState, prefs: StoredPreferences): void {
    const backdrop = document.createElement('div');
    backdrop.className = 'overlay-backdrop';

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

    backdrop.innerHTML = `
      <div class="paper-card">
        <div class="card-content">
          <span class="title-kicker">3D Sunlit Diorama Glider</span>
          <h1 class="title-heading">Paper Wings</h1>
          <p class="title-sub">
            Glide a hand-folded paper airplane across 5 sunlit miniature rooms — ride warm brass floor vents,
            bounce off toy drums, dodge classic pop-up toasters, and soar out the Conservatory Balcony!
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
              <div class="picker-group-label">Folded Paper Style</div>
              <div class="pill-row">${paperPills}</div>
            </div>

            <div>
              <div class="picker-group-label">Sunlit Time of Day (Live Preview)</div>
              <div class="pill-row">${lightingPills}</div>
            </div>
          </div>

          <div class="launch-row">
            <button class="primary-btn" id="btn-launch">Launch Paper Plane</button>
          </div>

          <div class="controls-strip">
            <span><span class="kbd">WASD</span> / <span class="kbd">Arrows</span> Bank &amp; Pitch</span>
            <span><span class="kbd">Space</span> Rubber-Band Boost</span>
            <span><span class="kbd">C</span> Camera</span>
            <span><span class="kbd">L</span> Lighting</span>
            <span><span class="kbd">P</span> Art Pipeline</span>
            ${run.bestScore > 0 ? `<span>Best: <strong>${run.bestScore}</strong></span>` : ''}
          </div>
        </div>
      </div>
    `;

    this.root.appendChild(backdrop);

    backdrop.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => this.handlers.onSelectMode(btn.dataset.mode as GameMode));
    });
    backdrop.querySelectorAll<HTMLButtonElement>('[data-paper]').forEach((btn) => {
      btn.addEventListener('click', () => this.handlers.onSelectPaper(btn.dataset.paper as PaperStyleId));
    });
    backdrop.querySelectorAll<HTMLButtonElement>('[data-lighting]').forEach((btn) => {
      btn.addEventListener('click', () =>
        this.handlers.onSelectLighting(btn.dataset.lighting as LightingPresetId)
      );
    });
    backdrop.querySelector('#btn-launch')?.addEventListener('click', () => this.handlers.onStartRun());
  }

  private renderPlayingHud(
    run: RunState,
    prefs: StoredPreferences,
    toggles: PipelineToggles
  ): void {
    const lightLabel = LIGHTING_PRESETS[prefs.lighting].label;

    const top = document.createElement('div');
    top.className = 'hud-top';
    top.innerHTML = `
      <div class="hud-cluster">
        <div class="hud-pill"><span id="hud-room">${run.currentRoomIndex + 1}/5</span></div>
        <div class="hud-pill">★ <span id="hud-stars">${run.starsCollected}/${run.totalStars}</span></div>
        <div class="hud-pill">Score <span id="hud-score">${run.score}</span></div>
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
        <button class="hud-pill hud-btn hud-interactive" id="btn-pause">Menu</button>
      </div>
    `;

    const bottom = document.createElement('div');
    bottom.className = 'hud-bottom';
    bottom.innerHTML = `
      <div class="gauge-card">
        <div class="gauge-row"><span>AIRSPEED</span><span id="hud-speed-val">8.2 m/s</span></div>
        <div class="gauge-bar"><div class="gauge-fill" id="hud-speed-fill" style="width:45%"></div></div>
        <div class="gauge-row"><span>ALTITUDE</span><span id="hud-alt-val">4.2 m</span></div>
      </div>
    `;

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
    this.livesEl = top.querySelector('#hud-lives');
    this.boostEl = top.querySelector('#hud-boost');
    this.speedFillEl = bottom.querySelector('#hud-speed-fill');
    this.speedValEl = bottom.querySelector('#hud-speed-val');
    this.altValEl = bottom.querySelector('#hud-alt-val');
    this.airTagEl = airTag;
    this.bannerEl = banner;
    this.bannerTitleEl = banner.querySelector('#banner-title');
    this.bannerSubEl = banner.querySelector('#banner-sub');

    top.querySelector('#btn-boost')?.addEventListener('click', () => this.handlers.onBoostClick());
    top.querySelector('#btn-cam')?.addEventListener('click', () => this.handlers.onCycleCamera());
    top.querySelector('#btn-light')?.addEventListener('click', () => {
      const nextIdx = (LIGHTING_PRESET_ORDER.indexOf(prefs.lighting) + 1) % LIGHTING_PRESET_ORDER.length;
      this.handlers.onSelectLighting(LIGHTING_PRESET_ORDER[nextIdx]);
    });
    top.querySelector('#btn-mute')?.addEventListener('click', () => this.handlers.onToggleMute());
    top.querySelector('#btn-pipe')?.addEventListener('click', () =>
      this.togglePipelinePanel(run, prefs, toggles)
    );
    top.querySelector('#btn-pause')?.addEventListener('click', () => this.handlers.onReturnTitle());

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

  private renderPauseOverlay(): void {
    const backdrop = document.createElement('div');
    backdrop.className = 'overlay-backdrop';
    backdrop.innerHTML = `
      <div class="paper-card" style="max-width:440px;text-align:center;">
        <div class="card-content">
          <span class="title-kicker">Paused</span>
          <h2 class="title-heading" style="font-size:30px;">Take a Breather</h2>
          <p class="title-sub">Your paper airplane is hovering safely in mid-air.</p>
          <div class="launch-row" style="flex-direction:column;">
            <button class="primary-btn" id="btn-resume" style="width:100%;">Resume Gliding</button>
            <button class="pill-btn" id="btn-title" style="width:100%;">Change Paper / Mode / Lighting</button>
          </div>
        </div>
      </div>
    `;
    this.root.appendChild(backdrop);
    backdrop.querySelector('#btn-resume')?.addEventListener('click', () => this.handlers.onResume());
    backdrop.querySelector('#btn-title')?.addEventListener('click', () => this.handlers.onReturnTitle());
  }

  private renderEndOverlay(isVictory: boolean, run: RunState): void {
    const backdrop = document.createElement('div');
    backdrop.className = 'overlay-backdrop';
    const secs = Math.floor(run.elapsedRunSec);
    const mins = Math.floor(secs / 60);
    const rem = String(secs % 60).padStart(2, '0');

    backdrop.innerHTML = `
      <div class="paper-card" style="max-width:520px;text-align:center;">
        <div class="card-content">
          <span class="title-kicker">${isVictory ? 'Open Sky Reached!' : 'Paper Folded'}</span>
          <h2 class="title-heading" style="font-size:34px;">
            ${isVictory ? 'Magnificent Flight!' : 'Out of Paper Planes'}
          </h2>
          <p class="title-sub">
            ${
              isVictory
                ? 'You soared cleanly through all 5 sunlit rooms and launched off the Conservatory Balcony!'
                : run.lastCrashReason || 'Your last paper plane came to a gentle landing.'
            }
          </p>
          <div class="stat-grid">
            <div class="stat-box"><div class="stat-val">${run.score}</div><div class="stat-lbl">Score</div></div>
            <div class="stat-box"><div class="stat-val">${run.starsCollected}/${run.totalStars}</div><div class="stat-lbl">Origami Stars</div></div>
            <div class="stat-box"><div class="stat-val">${mins}:${rem}</div><div class="stat-lbl">Flight Time</div></div>
          </div>
          <div class="launch-row">
            <button class="primary-btn" id="btn-again">Fly Again</button>
            <button class="pill-btn" id="btn-menu" style="flex:0 0 150px;">Main Menu</button>
          </div>
        </div>
      </div>
    `;
    this.root.appendChild(backdrop);
    backdrop.querySelector('#btn-again')?.addEventListener('click', () => this.handlers.onStartRun());
    backdrop.querySelector('#btn-menu')?.addEventListener('click', () => this.handlers.onReturnTitle());
  }
}
