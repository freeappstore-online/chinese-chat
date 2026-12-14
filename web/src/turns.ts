const PAUSE_MS = 700;
/** After this long without a break, a shorter pause ends the turn, so a long story is translated in parts. */
const LONG_TURN_MS = 10_000;
const SHORT_PAUSE_MS = 250;

/**
 * Finds the end of each spoken turn from the microphone level: gpt-live-transcribe has no voice
 * detection of its own and finishes a transcript only when the app says the turn is over.
 */
export class TurnDetector {
  private floor = 0.01;
  private loudTicks = 0;
  private startedAt: number | null = null;
  private lastLoud = 0;

  get talking(): boolean {
    return this.startedAt !== null;
  }

  /** Words arrived for the open turn, so someone is talking even if too quietly for the level check. */
  heard(now: number): void {
    this.startedAt ??= now;
    this.lastLoud = now;
  }

  /** Call regularly with the current level (RMS, 0-1). True when a turn has just ended. */
  tick(level: number, now: number): boolean {
    // The background level drops at once and creeps up, so steady noise stops counting as speech.
    // A muted microphone gives pure silence, which says nothing about the room.
    if (level > 0) this.floor = Math.max(0.002, Math.min(level, this.floor * 1.003));
    if (level > Math.max(0.006, this.floor * 3)) {
      this.loudTicks++;
      if (this.loudTicks >= 2) this.heard(now); // a single click is not speech
      return false;
    }
    this.loudTicks = 0;
    if (this.startedAt === null) return false;
    const pause = now - this.startedAt > LONG_TURN_MS ? SHORT_PAUSE_MS : PAUSE_MS;
    if (now - this.lastLoud < pause) return false;
    this.startedAt = null;
    return true;
  }
}
