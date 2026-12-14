import { expect, it } from 'vitest';
import { TurnDetector } from './turns';

/** Plays [level, duration ms] steps through a detector and returns when turns ended. */
function run(steps: [number, number][]) {
  const turns = new TurnDetector();
  const ends: number[] = [];
  let now = 0;
  for (const [level, duration] of steps) {
    for (const until = now + duration; now < until; now += 50) if (turns.tick(level, now)) ends.push(now);
  }
  return ends;
}

it('ends a turn once, after the speaker pauses', () => {
  const ends = run([[0.002, 1000], [0.05, 2000], [0.002, 3000]]);
  expect(ends).toHaveLength(1);
  expect(ends[0]).toBeGreaterThanOrEqual(3600);
  expect(ends[0]).toBeLessThan(3800);
});

it('does not end a turn at a short gap between words', () => {
  expect(run([[0.05, 1000], [0.002, 300], [0.05, 1000], [0.002, 1000]])).toHaveLength(1);
});

it('ends a long turn at a shorter pause', () => {
  expect(run([[0.002, 500], ...Array.from({ length: 12 }, (): [number, number][] => [[0.05, 950], [0.002, 50]]).flat(), [0.002, 350]])).toHaveLength(1);
});

it('ignores silence and a single click', () => {
  expect(run([[0.002, 2000], [0.2, 50], [0.002, 2000]])).toHaveLength(0);
});

it('does not take room noise for speech after the microphone was muted', () => {
  expect(run([[0.01, 5000], [0, 5000], [0.01, 5000]])).toHaveLength(0);
});
