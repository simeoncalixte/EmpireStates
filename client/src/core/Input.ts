/**
 * Keyboard and mouse state.
 *
 * Keys use `KeyboardEvent.code` (e.g. "KeyW", "Space", "ShiftLeft"), which is the
 * physical key, so WASD works on any keyboard layout.
 *
 * "Pressed" / "released" are true for exactly one rendered frame. Read them in
 * per-frame code (camera, UI, view switching), not inside fixed simulation steps.
 */
export class Input {
  private readonly down = new Set<string>();
  private readonly pressed = new Set<string>();
  private readonly released = new Set<string>();
  private readonly buttonsDown = new Set<number>();
  private readonly buttonsPressed = new Set<number>();

  /** Pointer position in CSS pixels relative to the canvas. */
  readonly pointer = { x: 0, y: 0 };
  /** Mouse movement since last frame (works while pointer-locked). */
  readonly pointerDelta = { x: 0, y: 0 };
  /** Wheel movement since last frame. Positive = scroll down / zoom out. */
  wheelDelta = 0;
  /** A left click (press and release without dragging) this frame, in canvas pixels. */
  click: { x: number; y: number } | null = null;
  private pressAt: { x: number; y: number; time: number } | null = null;

  constructor(private readonly target: HTMLElement) {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    target.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointermove', this.onPointerMove);
    target.addEventListener('wheel', this.onWheel, { passive: true });
    target.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  isDown(code: string): boolean {
    return this.down.has(code);
  }

  wasPressed(code: string): boolean {
    return this.pressed.has(code);
  }

  wasReleased(code: string): boolean {
    return this.released.has(code);
  }

  /** 0 = left, 1 = middle, 2 = right. */
  isButtonDown(button: number): boolean {
    return this.buttonsDown.has(button);
  }

  wasButtonPressed(button: number): boolean {
    return this.buttonsPressed.has(button);
  }

  get pointerLocked(): boolean {
    return document.pointerLockElement === this.target;
  }

  requestPointerLock(): void {
    void this.target.requestPointerLock();
  }

  exitPointerLock(): void {
    if (this.pointerLocked) document.exitPointerLock();
  }

  /** Call once at the end of every rendered frame. */
  endFrame(): void {
    this.pressed.clear();
    this.released.clear();
    this.buttonsPressed.clear();
    this.pointerDelta.x = 0;
    this.pointerDelta.y = 0;
    this.wheelDelta = 0;
    this.click = null;
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (isTypingTarget(e.target)) return;
    if (!e.repeat) this.pressed.add(e.code);
    this.down.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.down.delete(e.code);
    this.released.add(e.code);
  };

  private onBlur = (): void => {
    // Avoid "stuck" keys when the window loses focus mid-press.
    this.down.clear();
    this.buttonsDown.clear();
  };

  private onPointerDown = (e: PointerEvent): void => {
    this.buttonsDown.add(e.button);
    this.buttonsPressed.add(e.button);
    if (e.button === 0) this.pressAt = { x: e.clientX, y: e.clientY, time: performance.now() };
  };

  private onPointerUp = (e: PointerEvent): void => {
    this.buttonsDown.delete(e.button);
    const p = this.pressAt;
    this.pressAt = null;
    if (e.button !== 0 || !p) return;
    const moved = Math.hypot(e.clientX - p.x, e.clientY - p.y);
    if (moved < 6 && performance.now() - p.time < 450) {
      const rect = this.target.getBoundingClientRect();
      this.click = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    }
  };

  private onPointerMove = (e: PointerEvent): void => {
    const rect = this.target.getBoundingClientRect();
    this.pointer.x = e.clientX - rect.left;
    this.pointer.y = e.clientY - rect.top;
    this.pointerDelta.x += e.movementX;
    this.pointerDelta.y += e.movementY;
  };

  private onWheel = (e: WheelEvent): void => {
    this.wheelDelta += e.deltaY;
  };
}

function isTypingTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  );
}
