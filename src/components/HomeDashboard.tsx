import { FileSpreadsheet, FileText, Shield } from 'lucide-react';
import type { ArenaPersistedState } from '../hooks/useArenaState';
import type { ChallengeId } from '../types/arena';
import { ChallengeCard } from './ChallengeCard';

interface HomeDashboardProps {
  arena: ArenaPersistedState;
  isAdmin: boolean;
  onSelectChallenge: (id: ChallengeId) => void;
  onOpenFacilitator: () => void;
}

export function HomeDashboard({
  arena,
  isAdmin,
  onSelectChallenge,
  onOpenFacilitator,
}: HomeDashboardProps) {
  return (
    <div className="space-y-8">
      {/* Hero Banner */}
      <section className="rounded border border-[#D9DEE5] bg-[#F2F4F7] p-6 sm:p-10">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          <div>
            <div className="inline-flex items-center gap-2 rounded border border-[#F36F21]/40 bg-white px-3 py-1 text-xs font-bold uppercase tracking-wider text-[#F36F21]">
              Presented by: UiPath Community AJIET
            </div>
            <h1 className="mt-4 text-3xl sm:text-5xl font-extrabold tracking-tight text-[#171717]">
              RPA CHALLENGE ARENA
            </h1>
            <p className="mt-2 text-lg sm:text-xl font-semibold text-[#0077C8]">
              Think Fast. Work Smart. Let Automation Win.
            </p>
            <p className="mt-3 max-w-2xl text-sm sm:text-base text-neutral-700 leading-relaxed">
              Experience repetitive manual tasks against the clock, then watch Robotic Process Automation execute the exact same workload with speed and precision.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 shrink-0">
            <div className="rounded border border-[#D9DEE5] bg-white px-5 py-4 text-center">
              <div className="text-2xl font-extrabold text-[#0077C8] tabular-nums">2</div>
              <div className="text-xs font-medium text-neutral-600 mt-0.5">Live Challenges</div>
            </div>
            <div className="rounded border border-[#D9DEE5] bg-white px-5 py-4 text-center">
              <div className="text-2xl font-extrabold text-[#F36F21] tabular-nums">217</div>
              <div className="text-xs font-medium text-neutral-600 mt-0.5">Total Items</div>
            </div>
          </div>
        </div>
      </section>

      {/* Two Challenge Cards */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChallengeCard
          title="PDF Mystery Scanner"
          description="67 documents. Seven contain numbers. Can you find them before the bot?"
          icon={<FileText className="h-6 w-6" />}
          difficulty="Intermediate"
          stats={[
            { label: 'Total PDFs', value: '67' },
            { label: 'Expected Matches', value: '7' },
            { label: 'Format', value: 'ZIP / PDF' },
          ]}
          hasWinner={Boolean(arena.pdf.winner)}
          hasAutomation={Boolean(arena.pdf.pdfResult)}
          onEnter={() => onSelectChallenge('pdf')}
        />

        <ChallengeCard
          title="Excel Data Detective"
          description="150 student records. 30 intentional error records. Can you identify them?"
          icon={<FileSpreadsheet className="h-6 w-6" />}
          difficulty="Intermediate"
          stats={[
            { label: 'Total Records', value: '150' },
            { label: 'Intended Errors', value: '30' },
            { label: 'Format', value: 'XLSX' },
          ]}
          hasWinner={Boolean(arena.excel.winner)}
          hasAutomation={Boolean(arena.excel.excelResult)}
          locked={!arena.excelUnlocked}
          onEnter={() => onSelectChallenge('excel')}
        />
      </section>

      {/* Facilitator-Only Control Area */}
      {isAdmin && (
        <section className="rounded border border-[#D9DEE5] bg-[#F2F4F7] p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="rounded border border-[#D9DEE5] bg-white p-2.5 text-[#0077C8]">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#171717]">Facilitator Control Area</h3>
              <p className="text-xs sm:text-sm text-neutral-600">
                Start or pause manual rounds, unlock PDF passwords for automation, reveal answer keys after completion, or reset challenges.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenFacilitator}
            className="inline-flex items-center gap-2 rounded border border-[#0077C8] bg-white px-4 py-2.5 text-sm font-semibold text-[#0077C8] hover:bg-[#0077C8] hover:text-white transition-colors cursor-pointer"
          >
            <Shield className="h-4 w-4" />
            Open Facilitator Controls
          </button>
        </section>
      )}
    </div>
  );
}
