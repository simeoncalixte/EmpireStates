export interface GameLoopCallbacks {
  /** Advance the simulation by exactly one fixed step (seconds). */
  update(fixedDt: number): void;
  /**
   * Draw a frame. Called once per browser animation frame.
   * @param alpha how far we are between the last and next simulation step (0..1),
   *              for smoothing movement between fixed steps.
   * @param frameDt real time since the previous frame (seconds), for cameras and UI.
   */
  render(alpha: number, frameDt: number): void;
}

/**
 * Fixed-timestep game loop.
 *
 * The simulation (villagers, resources, combat) always advances in equal steps,
 * so it behaves the same at 30 FPS or 144 FPS. Rendering runs as fast as the
 * browser allows. This is the classic "fix your timestep" pattern.
 */
export class GameLoop {
  readonly fixedDt: number;
  /** Max steps per frame, so a long pause (tab switch) can't freeze the game catching up. */
  private readonly maxStepsPerFrame = 8;
  private accumulator = 0;
  private lastTime = 0;
  private rafId = 0;
  private running = false;
  private timeScale = 1;

  constructor(
    private readonly callbacks: GameLoopCallbacks,
    stepsPerSecond = 30,
  ) {
    this.fixedDt = 1 / stepsPerSecond;
  }

  get isRunning(): boolean {
    return this.running;
  }

  /** 0 pauses the simulation (rendering continues); 2 runs it at double speed. */
  setTimeScale(scale: number): void {
    this.timeScale = Math.max(0, scale);
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.frame);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.rafId);
  }

  private frame = (now: number): void => {
    if (!this.running) return;
    this.rafId = requestAnimationFrame(this.frame);

    const frameDt = Math.min((now - this.lastTime) / 1000, 0.25);
    this.lastTime = now;
    this.accumulator += frameDt * this.timeScale;

    let steps = 0;
    while (this.accumulator >= this.fixedDt && steps < this.maxStepsPerFrame) {
      this.callbacks.update(this.fixedDt);
      this.accumulator -= this.fixedDt;
      steps++;
    }
    if (steps === this.maxStepsPerFrame) {
      // Too far behind: drop the backlog instead of spiralling.
      this.accumulator = 0;
    }

    this.callbacks.render(this.accumulator / this.fixedDt, frameDt);
  };
}
