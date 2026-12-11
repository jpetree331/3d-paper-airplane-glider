import type { FlightInput } from './sim/types.ts';

export interface ActionCallbacks {
  onBoost?: () => void;
  onRespawn?: () => void;
  onCycleCamera?: () => void;
  onCycleLighting?: () => void;
  onToggleMute?: () => void;
  onTogglePipeline?: () => void;
  onTogglePause?: () => void;
}

/**
 * Unified Keyboard + Gamepad + Touch input reader.
 */
export class InputController {
  private keys = new Set<string>();
  private callbacks: ActionCallbacks = {};
  private virtualSteer = 0;
  private virtualPitch = 0;
  private boostQueued = false;
  private prevGamepadButtons: boolean[] = [];
  private activeTouchId: number | null = null;
  private touchOriginX = 0;
  private touchOriginY = 0;
  private touchTarget: HTMLElement | null = null;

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
    const code = e.code;
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }

    if (!this.keys.has(code)) {
      if (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') {
        this.boostQueued = true;
        this.callbacks.onBoost?.();
      } else if (code === 'KeyR') {
        this.callbacks.onRespawn?.();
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
      }
    }
    this.keys.add(code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  public sample(): FlightInput {
    let steer = this.virtualSteer;
    let pitch = this.virtualPitch;

    if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) steer -= 1;
    if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) steer += 1;
    // Intuitive glider pitch: Up / W climbs (flares up), Down / S dives for speed!
    if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) pitch += 1;
    if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) pitch -= 1;

    // Poll first connected standard gamepad
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = pads[0];
    if (pad) {
      const deadzone = 0.16;
      const lx = Math.abs(pad.axes[0] ?? 0) > deadzone ? pad.axes[0] : 0;
      const ly = Math.abs(pad.axes[1] ?? 0) > deadzone ? pad.axes[1] : 0;
      steer += lx;
      pitch -= ly; // Stick up = negative Y = climb

      const isPressed = (idx: number): boolean => Boolean(pad.buttons[idx]?.pressed);
      const justPressed = (idx: number): boolean =>
        isPressed(idx) && !this.prevGamepadButtons[idx];

      if (justPressed(0)) {
        this.boostQueued = true;
        this.callbacks.onBoost?.();
      }
      if (justPressed(1)) this.callbacks.onRespawn?.();
      if (justPressed(3)) this.callbacks.onCycleCamera?.();
      if (justPressed(2)) this.callbacks.onCycleLighting?.();
      if (justPressed(9)) this.callbacks.onTogglePause?.();

      this.prevGamepadButtons = pad.buttons.map((b) => b.pressed);
    }

    const boost = this.boostQueued;
    this.boostQueued = false;

    return {
      steer: Math.max(-1, Math.min(1, steer)),
      pitch: Math.max(-1, Math.min(1, pitch)),
      boost,
    };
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
