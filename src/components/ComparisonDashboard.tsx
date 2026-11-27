import { Bot, CheckCircle2, Gauge, Timer, User, Zap } from 'lucide-react';
import { compareAnswers, computeComparison } from '../engines/comparison';
import { formatDurationHuman, formatDurationWithMs } from '../engines/timer';
import type { WinnerRecord } from '../types/arena';

interface ComparisonDashboardProps {
  challengeTitle: string;
  manualMs: number | null;
  automationMs: number | null;
  winner: WinnerRecord | null;
  automationSummaryLabel: string;
  groundTruthAnswers?: (string | number)[] | null;
  projectorMode?: boolean;
}

export function ComparisonDashboard({
  challengeTitle,
  manualMs,
  automationMs,
  winner,
  automationSummaryLabel,
  groundTruthAnswers,
  projectorMode = false,
}: ComparisonDashboardProps) {
  const metrics = computeComparison(manualMs, automationMs);

  const manualBarPct =
    metrics.manualMs && metrics.automationMs
      ? 100
      : metrics.manualMs
      ? 100
      : 0;
  const autoBarPct =
    metrics.manualMs && metrics.automationMs && metrics.manualMs > 0
      ? Math.max(1.5, Math.min(100, (metrics.automationMs / metrics.manualMs) * 100))
      : metrics.automationMs
      ? 100
      : 0;

  const accuracy =
    winner?.submittedAnswers &&
    groundTruthAnswers &&
    groundTruthAnswers.length > 0
      ? compareAnswers(
          winner.submittedAnswers.map(String),
          groundTruthAnswers.map(String)
        )
      : null;

  return (
    <div className="space-y-6">
      <div className="text-center">
        <span className="inline-flex items-center gap-2 rounded border border-[#0077C8]/30 bg-white px-3.5 py-1 text-xs font-bold uppercase tracking-widest text-[#0077C8]">
          {challengeTitle}
        </span>
        <h2
          className={`mt-2 font-extrabold tracking-tight text-[#171717] ${
            projectorMode ? 'text-4xl sm:text-5xl' : 'text-2xl sm:text-3xl'
          }`}
        >
          MANUAL PERFORMANCE | AUTOMATION PERFORMANCE
        </h2>
      </div>

      {/* Main Side-by-Side Timings */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
        <div className="rounded border border-[#D9DEE5] bg-white p-6">
          <div className="flex items-center gap-2 text-neutral-600 text-xs font-bold uppercase tracking-wider">
            <User className="h-4 w-4 text-[#F36F21]" />
            Manual Performance
          </div>
          <div className="mt-3 text-3xl sm:text-4xl font-extrabold text-[#171717] tabular-nums">
            {metrics.manualMs !== null ? formatDurationHuman(metrics.manualMs) : 'Not recorded'}
          </div>
          {winner && (
            <p className="mt-2 text-sm text-neutral-700">
              Challenger: <span className="font-semibold text-[#171717]">{winner.participantName}</span>
            </p>
          )}
        </div>

        <div className="rounded border-2 border-[#0077C8] bg-white p-6">
          <div className="flex items-center gap-2 text-[#0077C8] text-xs font-bold uppercase tracking-wider">
            <Bot className="h-4 w-4 text-[#0077C8]" />
            Automation Performance
          </div>
          <div className="mt-3 text-3xl sm:text-4xl font-extrabold text-[#0077C8] tabular-nums">
            {metrics.automationMs !== null
              ? formatDurationWithMs(metrics.automationMs)
              : 'Not run yet'}
          </div>
          <p className="mt-2 text-sm text-neutral-700">{automationSummaryLabel}</p>
        </div>
      </div>

      {/* Impact Metrics */}
      {metrics.hasValidComparison ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded border-2 border-[#F36F21] bg-white p-5">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#F36F21]">
              <Timer className="h-4 w-4" />
              Time Saved
            </div>
            <div className="mt-2 text-2xl sm:text-3xl font-extrabold text-[#F36F21] tabular-nums">
              {metrics.timeSavedMs !== null
                ? metrics.timeSavedMs >= 0
                  ? formatDurationHuman(metrics.timeSavedMs)
                  : `-${formatDurationHuman(Math.abs(metrics.timeSavedMs))}`
                : '—'}
            </div>
          </div>

          <div className="rounded border border-[#D9DEE5] bg-white p-5">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#0077C8]">
              <Gauge className="h-4 w-4" />
              Time Reduction
            </div>
            <div className="mt-2 text-2xl sm:text-3xl font-extrabold text-[#171717] tabular-nums">
              {metrics.timeReductionPercent !== null
                ? `${metrics.timeReductionPercent.toFixed(1)}%`
                : 'N/A'}
            </div>
          </div>

          <div className="rounded border border-[#D9DEE5] bg-white p-5">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#0077C8]">
              <Zap className="h-4 w-4" />
              Speed Improvement
            </div>
            <div className="mt-2 text-2xl sm:text-3xl font-extrabold text-[#0077C8] tabular-nums">
              {metrics.speedImprovementFactor !== null
                ? `${metrics.speedImprovementFactor.toFixed(1)}x`
                : 'N/A'}
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded border border-[#D9DEE5] bg-white p-4 text-center text-sm text-neutral-600">
          Complete both the manual round and the automated run to compute time saved and speed improvement.
        </div>
      )}

      {/* Visual Comparison Chart */}
      {metrics.hasValidComparison && (
        <div className="rounded border border-[#D9DEE5] bg-white p-6 space-y-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-600">
            Execution Time Comparison
          </h3>
          <div className="space-y-3">
            <div>
              <div className="flex justify-between text-xs font-semibold text-[#171717] mb-1.5">
                <span>Manual Execution</span>
                <span className="font-mono tabular-nums">
                  {formatDurationHuman(metrics.manualMs!)}
                </span>
              </div>
              <div className="h-5 w-full rounded-sm bg-[#F2F4F7] border border-[#D9DEE5] overflow-hidden">
                <div
                  className="h-full bg-[#F36F21] transition-all duration-500"
                  style={{ width: `${manualBarPct}%` }}
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-xs font-semibold text-[#0077C8] mb-1.5">
                <span>Automated RPA</span>
                <span className="font-mono tabular-nums">
                  {formatDurationWithMs(metrics.automationMs!)}
                </span>
              </div>
              <div className="h-5 w-full rounded-sm bg-[#F2F4F7] border border-[#D9DEE5] overflow-hidden">
                <div
                  className="h-full bg-[#0077C8] transition-all duration-500"
                  style={{ width: `${autoBarPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Accuracy Comparison (only when actually compared) */}
      {accuracy && (
        <div className="rounded border border-[#D9DEE5] bg-white p-6">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#171717] mb-4">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            Accuracy Comparison
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
            <div className="rounded bg-[#F2F4F7] border border-[#D9DEE5] p-3">
              <div className="text-xs text-neutral-600">Submitted</div>
              <div className="mt-1 text-xl font-bold text-[#171717]">{accuracy.submittedCount}</div>
            </div>
            <div className="rounded bg-[#F2F4F7] border border-[#D9DEE5] p-3">
              <div className="text-xs text-neutral-600">Correct</div>
              <div className="mt-1 text-xl font-bold text-emerald-700">{accuracy.correctCount}</div>
            </div>
            <div className="rounded bg-[#F2F4F7] border border-[#D9DEE5] p-3">
              <div className="text-xs text-neutral-600">Incorrect</div>
              <div className="mt-1 text-xl font-bold text-rose-700">{accuracy.incorrectCount}</div>
            </div>
            <div className="rounded bg-[#F2F4F7] border border-[#D9DEE5] p-3">
              <div className="text-xs text-neutral-600">Human Accuracy</div>
              <div className="mt-1 text-xl font-bold text-[#0077C8]">
                {accuracy.accuracyPercent.toFixed(1)}%
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
