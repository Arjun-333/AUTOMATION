import { useEffect, useState } from 'react';
import { Pause, Play, RotateCcw, Square } from 'lucide-react';
import type { TimerState } from '../types/arena';
import { formatDuration, formatDurationWithMs, getElapsedMs } from '../engines/timer';

interface StopwatchProps {
  label: string;
  timer: TimerState;
  size?: 'md' | 'lg' | 'projector';
  showMsOnFinish?: boolean;
  onStart?: () => void;
  onPause?: () => void;
  onResume?: () => void;
  onFinish?: () => void;
  onReset?: () => void;
  canReset?: boolean;
  controlsDisabled?: boolean;
}

export function Stopwatch({
  label,
  timer,
  size = 'lg',
  showMsOnFinish = false,
  onStart,
  onPause,
  onResume,
  onFinish,
  onReset,
  canReset = false,
  controlsDisabled = false,
}: StopwatchProps) {
  const [elapsedMs, setElapsedMs] = useState(() => getElapsedMs(timer));

  useEffect(() => {
    setElapsedMs(getElapsedMs(timer));
    if (timer.status !== 'running') return;

    let rafId = 0;
    const tick = () => {
      setElapsedMs(getElapsedMs(timer));
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [timer]);

  const containerBorder =
    timer.status === 'running'
      ? 'border-[#F36F21] ring-1 ring-[#F36F21]/30'
      : timer.status === 'finished'
      ? 'border-emerald-600'
      : 'border-[#0077C8]';

  const statusBadge = {
    idle: 'bg-[#F2F4F7] text-neutral-700 border-[#D9DEE5]',
    running: 'bg-[#F36F21]/10 text-[#F36F21] border-[#F36F21]/40',
    paused: 'bg-amber-50 text-amber-800 border-amber-300',
    finished: 'bg-emerald-50 text-emerald-700 border-emerald-400',
  }[timer.status];

  const timeSizeClass = {
    md: 'text-3xl sm:text-4xl',
    lg: 'text-5xl sm:text-6xl',
    projector: 'text-6xl sm:text-7xl md:text-8xl',
  }[size];

  return (
    <div className={`rounded border-2 bg-white p-5 sm:p-6 shadow-xs ${containerBorder}`}>
      <div className="flex items-center justify-between gap-3 mb-3">
        <span className="text-xs font-bold uppercase tracking-wider text-[#0077C8]">
          {label}
        </span>
        <span
          className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide ${statusBadge}`}
        >
          {timer.status === 'running' && (
            <span className="h-2 w-2 rounded-full bg-[#F36F21] animate-pulse" />
          )}
          {timer.status}
        </span>
      </div>

      <div
        className={`font-mono font-extrabold tracking-tight tabular-nums text-[#171717] ${timeSizeClass}`}
        aria-live="off"
      >
        {formatDuration(elapsedMs)}
      </div>

      {showMsOnFinish && timer.status === 'finished' && (
        <div className="mt-1.5 text-sm font-mono font-semibold text-emerald-700">
          Exact duration: {formatDurationWithMs(elapsedMs)}
        </div>
      )}

      {(onStart || onPause || onResume || onFinish || (canReset && onReset)) && (
        <div className="mt-5 flex flex-wrap items-center gap-2.5">
          {timer.status === 'idle' && onStart && (
            <button
              type="button"
              disabled={controlsDisabled}
              onClick={onStart}
              className="inline-flex items-center gap-2 rounded bg-[#0077C8] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0062A6] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <Play className="h-4 w-4" />
              Start Challenge
            </button>
          )}

          {timer.status === 'running' && onPause && (
            <button
              type="button"
              disabled={controlsDisabled}
              onClick={onPause}
              className="inline-flex items-center gap-2 rounded bg-[#F36F21] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#D95E16] disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Pause className="h-4 w-4" />
              Pause
            </button>
          )}

          {timer.status === 'paused' && onResume && (
            <button
              type="button"
              disabled={controlsDisabled}
              onClick={onResume}
              className="inline-flex items-center gap-2 rounded bg-[#0077C8] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0062A6] disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Play className="h-4 w-4" />
              Resume
            </button>
          )}

          {(timer.status === 'running' || timer.status === 'paused') && onFinish && (
            <button
              type="button"
              disabled={controlsDisabled}
              onClick={onFinish}
              className="inline-flex items-center gap-2 rounded border border-[#D9DEE5] bg-[#F2F4F7] px-4 py-2.5 text-sm font-semibold text-[#171717] hover:bg-neutral-200 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Square className="h-4 w-4" />
              End Round
            </button>
          )}

          {canReset && onReset && timer.status !== 'idle' && (
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1.5 rounded border border-[#D9DEE5] bg-white px-3.5 py-2.5 text-sm font-medium text-[#171717] hover:bg-[#F2F4F7] transition-colors cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
              Reset
            </button>
          )}
        </div>
      )}
    </div>
  );
}
