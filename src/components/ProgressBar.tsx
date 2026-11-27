interface ProgressBarProps {
  current: number;
  total: number;
  label: string;
  sublabel?: string;
  status?: 'active' | 'complete' | 'error';
}

export function ProgressBar({
  current,
  total,
  label,
  sublabel,
  status = 'active',
}: ProgressBarProps) {
  const pct = total > 0 ? Math.min(100, Math.round((current / total) * 100)) : 0;

  const barColor = {
    active: 'bg-[#0077C8]',
    complete: 'bg-emerald-600',
    error: 'bg-rose-600',
  }[status];

  const badgeColor = {
    active: 'bg-[#F36F21]/10 text-[#F36F21] border-[#F36F21]/40',
    complete: 'bg-emerald-50 text-emerald-700 border-emerald-400',
    error: 'bg-rose-50 text-rose-700 border-rose-300',
  }[status];

  return (
    <div className="rounded border border-[#D9DEE5] bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2.5">
          {status === 'active' && (
            <span className="h-2.5 w-2.5 rounded-full bg-[#F36F21] animate-pulse shrink-0" />
          )}
          <div>
            <p className="text-sm font-semibold text-[#171717]">{label}</p>
            {sublabel && <p className="text-xs text-[#171717] font-mono mt-0.5">{sublabel}</p>}
          </div>
        </div>
        <div
          className={`rounded border px-2.5 py-0.5 font-mono text-xs font-bold tabular-nums ${badgeColor}`}
        >
          {current} / {total} ({pct}%)
        </div>
      </div>
      <div className="h-3 w-full overflow-hidden rounded-sm bg-[#F2F4F7] border border-[#D9DEE5]">
        <div
          className={`h-full transition-all duration-150 ${barColor}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
