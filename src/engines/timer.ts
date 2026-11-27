import type { TimerState } from '../types/arena';

export function createInitialTimerState(): TimerState {
  return {
    status: 'idle',
    accumulatedMs: 0,
    startedAtPerf: null,
    finalDurationMs: null,
  };
}

export function getNow(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

export function startTimer(state: TimerState, now: number = getNow()): TimerState {
  // Prevent accidental multiple starts or restarting a finished timer
  if (state.status !== 'idle') {
    return state;
  }
  return {
    status: 'running',
    accumulatedMs: 0,
    startedAtPerf: now,
    finalDurationMs: null,
  };
}

export function pauseTimer(state: TimerState, now: number = getNow()): TimerState {
  if (state.status !== 'running' || state.startedAtPerf === null) {
    return state;
  }
  const delta = Math.max(0, now - state.startedAtPerf);
  return {
    status: 'paused',
    accumulatedMs: state.accumulatedMs + delta,
    startedAtPerf: null,
    finalDurationMs: null,
  };
}

export function resumeTimer(state: TimerState, now: number = getNow()): TimerState {
  // Do not allow a finished timer to continue running
  if (state.status !== 'paused') {
    return state;
  }
  return {
    status: 'running',
    accumulatedMs: state.accumulatedMs,
    startedAtPerf: now,
    finalDurationMs: null,
  };
}

export function finishTimer(state: TimerState, now: number = getNow()): TimerState {
  if (state.status === 'finished') {
    return state;
  }
  if (state.status === 'idle') {
    return {
      status: 'finished',
      accumulatedMs: 0,
      startedAtPerf: null,
      finalDurationMs: 0,
    };
  }
  const delta =
    state.status === 'running' && state.startedAtPerf !== null
      ? Math.max(0, now - state.startedAtPerf)
      : 0;
  const total = state.accumulatedMs + delta;
  return {
    status: 'finished',
    accumulatedMs: total,
    startedAtPerf: null,
    finalDurationMs: total,
  };
}

export function resetTimer(): TimerState {
  return createInitialTimerState();
}

export function getElapsedMs(state: TimerState, now: number = getNow()): number {
  if (state.status === 'finished') {
    return state.finalDurationMs ?? state.accumulatedMs;
  }
  if (state.status === 'running' && state.startedAtPerf !== null) {
    return state.accumulatedMs + Math.max(0, now - state.startedAtPerf);
  }
  return state.accumulatedMs;
}

export function formatDuration(ms: number, alwaysShowHours = false): string {
  const safeMs = Math.max(0, ms);
  const totalSeconds = Math.floor(safeMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0 || alwaysShowHours) {
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

export function formatDurationWithMs(ms: number): string {
  const safeMs = Math.max(0, ms);
  if (safeMs < 1000) {
    return `${Math.round(safeMs)} ms`;
  }
  if (safeMs < 60_000) {
    return `${(safeMs / 1000).toFixed(2)}s`;
  }
  return formatDurationHuman(safeMs);
}

export function formatDurationHuman(ms: number): string {
  const safeMs = Math.max(0, ms);
  if (safeMs > 0 && safeMs < 1000) {
    return `${Math.round(safeMs)} ms`;
  }
  const totalSeconds = Math.round(safeMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const parts: string[] = [];
  if (hours > 0) parts.push(`${hours} ${hours === 1 ? 'hour' : 'hours'}`);
  if (minutes > 0) parts.push(`${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`);
  if (seconds > 0 || parts.length === 0) {
    parts.push(`${seconds} ${seconds === 1 ? 'second' : 'seconds'}`);
  }
  return parts.join(' ');
}
