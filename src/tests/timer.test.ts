import { describe, expect, it } from 'vitest';
import {
  createInitialTimerState,
  finishTimer,
  formatDuration,
  formatDurationHuman,
  getElapsedMs,
  pauseTimer,
  resetTimer,
  resumeTimer,
  startTimer,
} from '../engines/timer';

describe('Monotonic Timer Engine', () => {
  it('starts, pauses, resumes, and preserves elapsed time accurately', () => {
    let t = createInitialTimerState();
    expect(getElapsedMs(t, 1000)).toBe(0);

    t = startTimer(t, 1000);
    expect(t.status).toBe('running');
    expect(getElapsedMs(t, 6000)).toBe(5000);

    // Prevent accidental multiple starts
    const t2 = startTimer(t, 7000);
    expect(t2).toBe(t);

    t = pauseTimer(t, 11000);
    expect(t.status).toBe('paused');
    expect(getElapsedMs(t, 50000)).toBe(10000);

    t = resumeTimer(t, 50000);
    expect(t.status).toBe('running');
    expect(getElapsedMs(t, 55000)).toBe(15000);

    t = finishTimer(t, 60000);
    expect(t.status).toBe('finished');
    expect(t.finalDurationMs).toBe(20000);
    expect(getElapsedMs(t, 99999)).toBe(20000);

    // Cannot resume or restart a finished timer
    expect(resumeTimer(t, 100000)).toBe(t);
    expect(startTimer(t, 100000)).toBe(t);

    t = resetTimer();
    expect(t.status).toBe('idle');
    expect(getElapsedMs(t, 120000)).toBe(0);
  });

  it('formats durations cleanly', () => {
    expect(formatDuration(0)).toBe('00:00');
    expect(formatDuration(65_000)).toBe('01:05');
    expect(formatDuration(3_661_000)).toBe('01:01:01');
    expect(formatDurationHuman(1_122_000)).toBe('18 minutes 42 seconds');
  });
});
