import { ArrowRight, FileSpreadsheet, FileText } from 'lucide-react';
import type { ArenaPersistedState } from '../hooks/useArenaState';
import type { ChallengeId } from '../types/arena';
import { getElapsedMs } from '../engines/timer';
import { ComparisonDashboard } from './ComparisonDashboard';

interface ResultsOverviewProps {
  arena: ArenaPersistedState;
  onOpenChallenge: (id: ChallengeId) => void;
}

export function ResultsOverview({ arena, onOpenChallenge }: ResultsOverviewProps) {
  const pdfManualMs =
    arena.pdf.winner?.completionDurationMs ??
    (arena.pdf.manualTimer.status === 'finished' ? getElapsedMs(arena.pdf.manualTimer) : null);
  const excelManualMs =
    arena.excel.winner?.completionDurationMs ??
    (arena.excel.manualTimer.status === 'finished'
      ? getElapsedMs(arena.excel.manualTimer)
      : null);

  return (
    <div className="space-y-8">
      <div className="border-b border-[#D9DEE5] pb-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#171717]">
            Arena Results &amp; Benchmarks
          </h1>
          <p className="mt-1 text-sm text-neutral-600">
            Live Human vs Automation performance across both event challenges.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenChallenge('pdf')}
            className="inline-flex items-center gap-1.5 rounded border border-[#D9DEE5] bg-white px-3.5 py-2 text-xs font-semibold text-[#171717] hover:bg-[#F2F4F7] cursor-pointer"
          >
            <FileText className="h-3.5 w-3.5 text-[#0077C8]" />
            PDF Mystery
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onOpenChallenge('excel')}
            className="inline-flex items-center gap-1.5 rounded border border-[#D9DEE5] bg-white px-3.5 py-2 text-xs font-semibold text-[#171717] hover:bg-[#F2F4F7] cursor-pointer"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-[#0077C8]" />
            Excel Detective
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <section className="rounded border border-[#D9DEE5] bg-[#F2F4F7] p-5 sm:p-6">
        <ComparisonDashboard
          challengeTitle="PDF Mystery Scanner"
          manualMs={pdfManualMs}
          automationMs={arena.pdf.pdfResult?.durationMs ?? null}
          winner={arena.pdf.winner}
          automationSummaryLabel={
            arena.pdf.pdfResult
              ? `${arena.pdf.pdfResult.processed} PDFs scanned (${arena.pdf.pdfResult.matchingFiles.length} matches)`
              : 'Run PDF automation to record bot timing'
          }
          groundTruthAnswers={arena.pdf.pdfResult?.matchingFiles ?? null}
        />
      </section>

      <section className="rounded border border-[#D9DEE5] bg-[#F2F4F7] p-5 sm:p-6">
        <ComparisonDashboard
          challengeTitle="Excel Data Detective"
          manualMs={excelManualMs}
          automationMs={arena.excel.excelResult?.durationMs ?? null}
          winner={arena.excel.winner}
          automationSummaryLabel={
            arena.excel.excelResult
              ? `${arena.excel.excelResult.totalRecordsProcessed} records audited (${arena.excel.excelResult.affectedRecords} affected)`
              : 'Run Excel automation to record bot timing'
          }
          groundTruthAnswers={arena.excel.excelResult?.affectedRowNumbers ?? null}
        />
      </section>
    </div>
  );
}
