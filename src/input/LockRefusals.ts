/**
 * Whether the browser will ever hand over the mouse. One refusal is ordinary: Chrome refuses for
 * about 1.3 s after Esc released it, and a click later works. Refusals that are not explained by that
 * mean the player has to be told (App.showLockHelp).
 */
export class LockRefusals {
  private count = 0;
  private releasedAt = Number.NEGATIVE_INFINITY;

  constructor(
    private readonly cooldownMs = 2000,
    private readonly limit = 2,
  ) {}

  /** The mouse was captured: earlier refusals no longer count. */
  granted(): void {
    this.count = 0;
  }

  /** The capture ended (Esc, a menu): the cooldown starts. */
  released(now: number): void {
    this.releasedAt = now;
  }

  /** The browser said no. True once it is time to explain instead of asking for another click. */
  refused(now: number): boolean {
    if (now - this.releasedAt >= this.cooldownMs) this.count++;
    return this.count >= this.limit;
  }
}
