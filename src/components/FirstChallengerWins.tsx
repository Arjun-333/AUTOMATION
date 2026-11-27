import { Award, Lock, ShieldCheck } from 'lucide-react';
import type { SubmissionAttempt, WinnerRecord } from '../types/arena';
import { formatDuration } from '../engines/timer';

interface FirstChallengerWinsProps {
  winner: WinnerRecord | null;
  attempts: SubmissionAttempt[];
  projectorMode?: boolean;
}

export function FirstChallengerWins({
  winner,
  attempts,
  projectorMode = false,
}: FirstChallengerWinsProps) {
  if (winner) {
    return (
      <div className="animate-winner rounded border-2 border-[#F36F21] bg-white p-6 sm:p-8 text-center shadow-sm">
        <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded border border-[#F36F21]/40 bg-[#F36F21]/10 text-[#F36F21] mb-3">
          <Award className="h-7 w-7" />
        </div>
        <p className="text-xs sm:text-sm font-extrabold uppercase tracking-[0.2em] text-[#F36F21]">
          WE HAVE A WINNER!
        </p>
        <h3
          className={`mt-2 font-extrabold tracking-tight text-[#171717] ${
            projectorMode ? 'text-4xl sm:text-6xl' : 'text-3xl sm:text-4xl'
          }`}
        >
          {winner.participantName}
        </h3>
        <div className="mt-4 inline-flex items-center gap-2 rounded border border-[#0077C8] bg-[#F2F4F7] px-5 py-2.5 font-mono text-xl sm:text-2xl font-bold text-[#171717] tabular-nums">
          Completed in: {formatDuration(winner.completionDurationMs)}
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-4 text-xs font-medium text-neutral-600">
          <span className="inline-flex items-center gap-1">
            <Lock className="h-3.5 w-3.5 text-[#F36F21]" />
            Winner locked
          </span>
          <span className="inline-flex items-center gap-1">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            {winner.correctnessStatus === 'verified_winner'
              ? 'Verified 100% match'
              : 'Recorded by facilitator'}
          </span>
        </div>
      </div>
    );
  }

  if (attempts.length === 0) {
    return null;
  }

  return (
    <div className="rounded border border-[#D9DEE5] bg-white p-4">
      <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-600 mb-3">
        Recent Attempts ({attempts.length})
      </h4>
      <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
        {attempts.slice(0, 8).map((att) => (
          <div
            key={att.id}
            className="flex items-center justify-between gap-3 rounded border border-[#D9DEE5] bg-[#F2F4F7] px-3 py-2 text-sm"
          >
            <div>
              <span className="font-semibold text-[#171717]">{att.participantName}</span>
              <span className="ml-2 text-xs text-neutral-600">
                ({att.submittedCount} items)
              </span>
            </div>
            <div className="flex items-center gap-3">
              <span className="font-mono text-xs text-neutral-600 tabular-nums">
                {formatDuration(att.elapsedMs)}
              </span>
              <span className="rounded border border-rose-300 bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700">
                Incorrect
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
