import { ArrowRight, CheckCircle2, Clock } from 'lucide-react';
import type { ReactNode } from 'react';

interface ChallengeStat {
  label: string;
  value: string;
}

interface ChallengeCardProps {
  title: string;
  description: string;
  icon: ReactNode;
  difficulty: string;
  stats: ChallengeStat[];
  hasWinner: boolean;
  hasAutomation: boolean;
  onEnter: () => void;
}

export function ChallengeCard({
  title,
  description,
  icon,
  difficulty,
  stats,
  hasWinner,
  hasAutomation,
  onEnter,
}: ChallengeCardProps) {
  return (
    <div className="flex flex-col justify-between rounded border border-[#D9DEE5] bg-white p-6 sm:p-7 shadow-xs hover:border-[#0077C8] transition-colors">
      <div>
        <div className="flex items-start justify-between gap-4">
          <div className="inline-flex h-11 w-11 items-center justify-center rounded border border-[#D9DEE5] bg-[#F2F4F7] text-[#0077C8]">
            {icon}
          </div>
          <span className="rounded border border-[#F36F21]/40 bg-[#F36F21]/10 px-3 py-1 text-xs font-semibold text-[#F36F21]">
            {difficulty}
          </span>
        </div>

        <h2 className="mt-5 text-2xl font-bold tracking-tight text-[#0077C8]">
          {title}
        </h2>
        <p className="mt-2 text-sm sm:text-base text-neutral-700 leading-relaxed">
          {description}
        </p>

        <dl className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-3">
          {stats.map((s) => (
            <div
              key={s.label}
              className="rounded border border-[#D9DEE5] bg-[#F2F4F7] px-3.5 py-3"
            >
              <dt className="text-xs font-medium text-neutral-600">{s.label}</dt>
              <dd className="mt-1 text-lg font-bold text-[#171717] tabular-nums">{s.value}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="mt-6 pt-5 border-t border-[#D9DEE5] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4 text-xs font-medium">
          <span
            className={`inline-flex items-center gap-1.5 ${
              hasWinner ? 'text-emerald-700 font-semibold' : 'text-neutral-600'
            }`}
          >
            {hasWinner ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            ) : (
              <Clock className="h-4 w-4 text-[#F36F21]" />
            )}
            Manual: {hasWinner ? 'Completed' : 'Ready'}
          </span>
          <span
            className={`inline-flex items-center gap-1.5 ${
              hasAutomation ? 'text-emerald-700 font-semibold' : 'text-neutral-600'
            }`}
          >
            {hasAutomation ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            ) : (
              <Clock className="h-4 w-4 text-[#0077C8]" />
            )}
            Automation: {hasAutomation ? 'Completed' : 'Pending'}
          </span>
        </div>

        <button
          type="button"
          onClick={onEnter}
          className="inline-flex items-center gap-2 rounded bg-[#0077C8] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0062A6] transition-colors cursor-pointer"
        >
          Open Challenge
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
