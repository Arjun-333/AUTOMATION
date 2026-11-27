import { useState } from 'react';
import { Lock, Shield } from 'lucide-react';
import type { ChallengeId, WinnerRecord } from './types/arena';
import { useArenaState } from './hooks/useArenaState';
import { HomeDashboard } from './components/HomeDashboard';
import { PdfChallengeView } from './components/PdfChallengeView';
import { ExcelChallengeView } from './components/ExcelChallengeView';
import { ResultsOverview } from './components/ResultsOverview';
import { FacilitatorPanel } from './components/FacilitatorPanel';

type NavView = 'home' | 'pdf' | 'excel' | 'results';

export function App() {
  const {
    state,
    startManual,
    pauseManual,
    resumeManual,
    endManualRound,
    recordSubmissionAttempt,
    startAutomation,
    finishPdfAutomation,
    finishExcelAutomation,
    failAutomation,
    setPresentationStage,
    resetChallenge,
    toggleExcelUnlocked,
  } = useArenaState();

  const [activeView, setActiveView] = useState<NavView>('home');
  const [facilitatorOpen, setFacilitatorOpen] = useState(false);
  const [facilitatorPin, setFacilitatorPin] = useState<string | null>(null);

  const handleOverrideWinner = (id: ChallengeId, winner: WinnerRecord) => {
    recordSubmissionAttempt(
      id,
      {
        id: `override-${Date.now()}`,
        participantName: winner.participantName,
        timestamp: winner.submissionTimestamp,
        elapsedMs: winner.completionDurationMs,
        correct: true,
        isWinner: true,
        submittedCount: winner.submittedAnswers?.length ?? 0,
      },
      winner
    );
  };

  const navItems: { id: NavView; label: string }[] = [
    { id: 'home', label: 'Home' },
    { id: 'pdf', label: 'PDF Mystery' },
    { id: 'excel', label: 'Excel Detective' },
    { id: 'results', label: 'Results' },
  ];

  return (
    <div className="min-h-screen bg-white text-[#171717] flex flex-col">
      {/* Clean White Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-[#D9DEE5] bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 sm:px-6 py-3.5">
          {/* Left: Application Title */}
          <button
            type="button"
            onClick={() => setActiveView('home')}
            className="flex items-center gap-2.5 text-left cursor-pointer"
          >
            <span className="inline-block h-6 w-1.5 bg-[#F36F21]" />
            <span className="text-base sm:text-lg font-extrabold tracking-tight text-[#171717]">
              RPA CHALLENGE ARENA
            </span>
          </button>

          {/* Centre/Right: Navigation Links */}
          <nav className="flex flex-wrap items-center gap-1 sm:gap-2">
            {navItems.map((item) => {
              const active = activeView === item.id;
              const isLockedExcel = item.id === 'excel' && !state.excelUnlocked;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={isLockedExcel}
                  title={isLockedExcel ? 'Locked until facilitator makes Challenge 2 available' : undefined}
                  onClick={() => setActiveView(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-sm font-medium transition-colors ${
                    isLockedExcel
                      ? 'text-neutral-400 cursor-not-allowed'
                      : active
                      ? 'bg-[#0077C8] text-white cursor-pointer'
                      : 'text-[#171717] hover:bg-[#F2F4F7] cursor-pointer'
                  }`}
                >
                  {isLockedExcel && <Lock className="h-3.5 w-3.5 text-[#F36F21]" />}
                  {item.label}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setFacilitatorOpen(true)}
              className={`ml-1 inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                facilitatorPin
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                  : 'border-[#D9DEE5] bg-[#F2F4F7] text-[#171717] hover:bg-neutral-200/70'
              }`}
            >
              <Shield className="h-3.5 w-3.5 text-[#0077C8]" />
              {facilitatorPin ? 'Facilitator Active' : 'Facilitator'}
            </button>
          </nav>

          {/* Far Right: Event Branding */}
          <div className="hidden md:flex items-center gap-2 border-l border-[#D9DEE5] pl-4 text-right">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-[#0077C8]">
                UiPath Community AJIET
              </div>
              <div className="text-[11px] text-neutral-500">
                Discovering UiPath &amp; RPA
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6 py-6 sm:py-8">
        {activeView === 'home' && (
          <HomeDashboard
            arena={state}
            onSelectChallenge={(id) => setActiveView(id)}
            onOpenFacilitator={() => setFacilitatorOpen(true)}
          />
        )}

        {activeView === 'pdf' && (
          <PdfChallengeView
            round={state.pdf}
            facilitatorPin={facilitatorPin}
            onBack={() => setActiveView('home')}
            onStartManual={() => startManual('pdf')}
            onPauseManual={() => pauseManual('pdf')}
            onResumeManual={() => resumeManual('pdf')}
            onEndManual={() => endManualRound('pdf')}
            onRecordAttempt={(att, winner) => recordSubmissionAttempt('pdf', att, winner)}
            onStartAutomation={() => startAutomation('pdf')}
            onFinishAutomation={finishPdfAutomation}
            onFailAutomation={() => failAutomation('pdf')}
            onSetPresentationStage={(stage) => setPresentationStage('pdf', stage)}
            onResetChallenge={(pin) => resetChallenge('pdf', pin)}
            onOpenFacilitator={() => setFacilitatorOpen(true)}
          />
        )}

        {activeView === 'excel' && (
          <ExcelChallengeView
            round={state.excel}
            facilitatorPin={facilitatorPin}
            onBack={() => setActiveView('home')}
            onStartManual={() => startManual('excel')}
            onPauseManual={() => pauseManual('excel')}
            onResumeManual={() => resumeManual('excel')}
            onEndManual={() => endManualRound('excel')}
            onRecordAttempt={(att, winner) => recordSubmissionAttempt('excel', att, winner)}
            onStartAutomation={() => startAutomation('excel')}
            onFinishAutomation={finishExcelAutomation}
            onFailAutomation={() => failAutomation('excel')}
            onSetPresentationStage={(stage) => setPresentationStage('excel', stage)}
            onResetChallenge={(pin) => resetChallenge('excel', pin)}
            onOpenFacilitator={() => setFacilitatorOpen(true)}
          />
        )}

        {activeView === 'results' && (
          <ResultsOverview
            arena={state}
            onOpenChallenge={(id) => setActiveView(id)}
          />
        )}
      </main>

      <footer className="border-t border-[#D9DEE5] bg-[#F2F4F7] py-4 text-center text-xs text-neutral-600">
        <span className="font-semibold text-[#171717]">RPA CHALLENGE ARENA</span> • Presented by{' '}
        <span className="font-semibold text-[#0077C8]">UiPath Community AJIET</span>
      </footer>

      <FacilitatorPanel
        isOpen={facilitatorOpen}
        onClose={() => setFacilitatorOpen(false)}
        pin={facilitatorPin}
        onUnlockPin={setFacilitatorPin}
        onLockPin={() => setFacilitatorPin(null)}
        pdfRound={state.pdf}
        excelRound={state.excel}
        excelUnlocked={state.excelUnlocked}
        onToggleExcelUnlocked={toggleExcelUnlocked}
        onSelectChallenge={(id) => setActiveView(id)}
        onStartManual={startManual}
        onPauseManual={pauseManual}
        onResumeManual={resumeManual}
        onEndManual={endManualRound}
        onOverrideWinner={handleOverrideWinner}
        onResetChallenge={resetChallenge}
      />
    </div>
  );
}

export default App;
