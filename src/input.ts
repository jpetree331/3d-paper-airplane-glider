import type { FlightInput } from './sim/types.ts';

export interface ActionCallbacks {
  onBoost?: () => void;
  onRestartRoom?: () => void;
  onCycleCamera?: () => void;
  onCycleLighting?: () => void;
  onToggleMute?: () => void;
  onTogglePipeline?: () => void;
  onTogglePause?: () => void;
  /** Enter / gamepad A outside of flight: launch, resume, fly again. */
  onConfirm?: () => void;
}

/** Standard-mapping gamepad buttons. */
const PAD_A = 0;
const PAD_B = 1;
const PAD_X = 2;
const PAD_Y = 3;
const PAD_START = 9;
const PAD_DPAD_UP = 12;
const PAD_DPAD_DOWN = 13;
const PAD_DPAD_LEFT = 14;
const PAD_DPAD_RIGHT = 15;
const PAD_DEADZONE = 0.16;

/**
 * Unified Keyboard + Gamepad + Touch input reader.
 * Call `poll()` once per frame in every screen (gamepad buttons work in menus too);
 * call `sample()` for flight axes while playing.
 */
export class InputController {
  private keys = new Set<string>();
  private callbacks: ActionCallbacks = {};
  private virtualSteer = 0;
  private virtualPitch = 0;
  private boostQueued = false;
  private prevGamepadButtons: boolean[] = [];
  private padSteer = 0;
  private padPitch = 0;
  private activeTouchId: number | null = null;
  private touchOriginX = 0;
  private touchOriginY = 0;
  private touchTarget: HTMLElement | null = null;
  private readonly sampleOut: FlightInput = { steer: 0, pitch: 0, boost: false };

  /** Up dives / down climbs when true (flight-sim style). */
  public invertPitch = false;
  /** True while flying: arrows and Space are captured instead of scrolling or pressing buttons. */
  public flying = false;
  /** Set once the player has steered / pitched (the first-flight hint card waits for both). */
  public steeredOnce = false;
  public pitchedOnce = false;

  constructor(callbacks: ActionCallbacks = {}, touchTarget?: HTMLElement | null) {
    this.callbacks = callbacks;
    this.touchTarget = touchTarget ?? null;
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);

    if (this.touchTarget) {
      this.touchTarget.addEventListener('pointerdown', this.handlePointerDown);
      window.addEventListener('pointermove', this.handlePointerMove);
      window.addEventListener('pointerup', this.handlePointerUp);
      window.addEventListener('pointercancel', this.handlePointerUp);
    }
  }

  private handlePointerDown = (e: PointerEvent): void => {
    if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
    if (this.activeTouchId !== null) return;
    this.activeTouchId = e.pointerId;
    this.touchOriginX = e.clientX;
    this.touchOriginY = e.clientY;
    this.setVirtualAxes(0, 0);
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.activeTouchId === null || e.pointerId !== this.activeTouchId) return;
    const maxDrag = 72;
    const dx = Math.max(-1, Math.min(1, (e.clientX - this.touchOriginX) / maxDrag));
    const dy = Math.max(-1, Math.min(1, (this.touchOriginY - e.clientY) / maxDrag));
    this.setVirtualAxes(dx, dy);
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (this.activeTouchId === null || e.pointerId !== this.activeTouchId) return;
    this.activeTouchId = null;
    this.setVirtualAxes(0, 0);
  };

  public setCallbacks(callbacks: ActionCallbacks): void {
    this.callbacks = callbacks;
  }

  public setVirtualAxes(steer: number, pitch: number): void {
    this.virtualSteer = steer;
    this.virtualPitch = pitch;
  }

  public triggerBoost(): void {
    this.boostQueued = true;
    this.callbacks.onBoost?.();
  }

  private handleBlur = (): void => {
    this.keys.clear();
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    // Browser and OS shortcuts (Ctrl+R, Cmd+M, ...) are not game actions (audit B21).
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const code = e.code;
    const flightKey =
      code === 'ArrowUp' || code === 'ArrowDown' || code === 'ArrowLeft' || code === 'ArrowRight' || code === 'Space';
    // Only capture flight keys while flying, so Space can still press a focused menu button.
    if (flightKey && this.flying) e.preventDefault();

    if (!this.keys.has(code)) {
      if (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') {
        if (this.flying) {
          this.boostQueued = true;
          this.callbacks.onBoost?.();
        }
      } else if (code === 'KeyR') {
        this.callbacks.onRestartRoom?.();
      } else if (code === 'KeyC') {
        this.callbacks.onCycleCamera?.();
      } else if (code === 'KeyL') {
        this.callbacks.onCycleLighting?.();
      } else if (code === 'KeyM') {
        this.callbacks.onToggleMute?.();
      } else if (code === 'KeyP') {
        this.callbacks.onTogglePipeline?.();
      } else if (code === 'Escape') {
        this.callbacks.onTogglePause?.();
      } else if (code === 'Enter' || code === 'NumpadEnter') {
        // Let a focused button handle its own Enter; otherwise treat Enter as "go".
        const active = document.activeElement;
        if (!(active instanceof HTMLButtonElement) && !(active instanceof HTMLInputElement)) {
          this.callbacks.onConfirm?.();
        }
      }
    }
    this.keys.add(code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  /** First connected gamepad in any slot (audit B21: only pads[0] was read). */
  private findPad(): Gamepad | null {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return null;
    const pads = navigator.getGamepads();
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      if (p && p.connected) return p;
    }
    return null;
  }

  /**
   * Polls the gamepad. Call every frame on every screen (audit B4: the pad was only read
   * mid-flight, so it couldn't start a run or unpause).
   */
  public poll(): void {
    const pad = this.findPad();
    if (!pad) {
      this.padSteer = 0;
      this.padPitch = 0;
      this.prevGamepadButtons.length = 0;
      return;
    }
    const isPressed = (idx: number): boolean => Boolean(pad.buttons[idx]?.pressed);
    const justPressed = (idx: number): boolean => isPressed(idx) && !this.prevGamepadButtons[idx];

    const lx = pad.axes[0] ?? 0;
    const ly = pad.axes[1] ?? 0;
    let steer = Math.abs(lx) > PAD_DEADZONE ? lx : 0;
    let pitch = Math.abs(ly) > PAD_DEADZONE ? -ly : 0; // stick up = negative Y = climb
    if (isPressed(PAD_DPAD_LEFT)) steer -= 1;
    if (isPressed(PAD_DPAD_RIGHT)) steer += 1;
    if (isPressed(PAD_DPAD_UP)) pitch += 1;
    if (isPressed(PAD_DPAD_DOWN)) pitch -= 1;
    this.padSteer = steer;
    this.padPitch = pitch;

    if (justPressed(PAD_A)) {
      if (this.flying) {
        this.boostQueued = true;
        this.callbacks.onBoost?.();
      } else {
        this.callbacks.onConfirm?.();
      }
    }
    if (justPressed(PAD_B) && this.flying) this.callbacks.onRestartRoom?.();
    if (justPressed(PAD_Y)) this.callbacks.onCycleCamera?.();
    if (justPressed(PAD_X)) this.callbacks.onCycleLighting?.();
    if (justPressed(PAD_START)) this.callbacks.onTogglePause?.();

    for (let i = 0; i < pad.buttons.length; i++) this.prevGamepadButtons[i] = pad.buttons[i].pressed;
  }

  public sample(): FlightInput {
    let steer = this.virtualSteer + this.padSteer;
    let pitch = this.virtualPitch + this.padPitch;

    if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) steer -= 1;
    if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) steer += 1;
    // Default: Up / W climbs, Down / S dives. invertPitch flips it (flight-sim style).
    if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) pitch += 1;
    if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) pitch -= 1;
    if (this.invertPitch) pitch = -pitch;

    if (Math.abs(steer) > 0.3) this.steeredOnce = true;
    if (Math.abs(pitch) > 0.3) this.pitchedOnce = true;

    this.sampleOut.steer = Math.max(-1, Math.min(1, steer));
    this.sampleOut.pitch = Math.max(-1, Math.min(1, pitch));
    this.sampleOut.boost = this.boostQueued;
    this.boostQueued = false;
    return this.sampleOut;
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    if (this.touchTarget) {
      this.touchTarget.removeEventListener('pointerdown', this.handlePointerDown);
      window.removeEventListener('pointermove', this.handlePointerMove);
      window.removeEventListener('pointerup', this.handlePointerUp);
      window.removeEventListener('pointercancel', this.handlePointerUp);
    }
  }
}
