import { useEffect, useState } from 'react';
import { Lock, LogOut, Shield, User } from 'lucide-react';
import type { ChallengeId, WinnerRecord } from './types/arena';
import { useArenaState } from './hooks/useArenaState';
import { HomeDashboard } from './components/HomeDashboard';
import { PdfChallengeView } from './components/PdfChallengeView';
import { ExcelChallengeView } from './components/ExcelChallengeView';
import { ResultsOverview } from './components/ResultsOverview';
import { FacilitatorPanel } from './components/FacilitatorPanel';
import { LoginPage } from './components/LoginPage';
import type { LoginResponse } from './services/api';

type NavView = 'home' | 'pdf' | 'excel' | 'results';

const AUTH_STORAGE_KEY = 'rpa_arena_auth_v1';

function loadAuthSession(): LoginResponse | null {
  try {
    const raw = sessionStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LoginResponse;
    if (parsed && (parsed.role === 'admin' || parsed.role === 'competitor') && parsed.username) {
      return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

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

  const [auth, setAuth] = useState<LoginResponse | null>(loadAuthSession);
  const [activeView, setActiveView] = useState<NavView>('home');
  const [facilitatorOpen, setFacilitatorOpen] = useState(false);
  const [facilitatorPin, setFacilitatorPin] = useState<string | null>(
    () => loadAuthSession()?.adminToken ?? null
  );

  useEffect(() => {
    try {
      if (auth) {
        sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(auth));
      } else {
        sessionStorage.removeItem(AUTH_STORAGE_KEY);
      }
    } catch {
      // ignore
    }
  }, [auth]);

  if (!auth) {
    return (
      <LoginPage
        onLoginSuccess={(session) => {
          setAuth(session);
          setFacilitatorPin(session.role === 'admin' ? session.adminToken ?? null : null);
          setActiveView('home');
        }}
      />
    );
  }

  const isAdmin = auth.role === 'admin';

  const handleLogout = () => {
    setAuth(null);
    setFacilitatorPin(null);
    setFacilitatorOpen(false);
    setActiveView('home');
  };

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

  const navItems: { id: NavView; label: string }[] = isAdmin
    ? [
        { id: 'home', label: 'Home' },
        { id: 'pdf', label: 'PDF Mystery' },
        { id: 'excel', label: 'Excel Detective' },
        { id: 'results', label: 'Results' },
      ]
    : [
        { id: 'home', label: 'Home' },
        { id: 'pdf', label: 'PDF Mystery' },
        { id: 'excel', label: 'Excel Detective' },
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
            <img
              src="/uipath-ajiet-logo.jpg"
              alt="UiPath Community AJIET"
              className="h-8 w-8 rounded-full object-cover border border-[#D9DEE5]"
            />
            <span className="text-base sm:text-lg font-extrabold tracking-tight text-[#171717]">
              RPA CHALLENGE ARENA
            </span>
          </button>

          {/* Centre/Right: Navigation Links */}
          <nav className="flex flex-wrap items-center gap-1 sm:gap-2">
            {navItems.map((item) => {
              const active = activeView === item.id;
              const isLockedExcel = !isAdmin && item.id === 'excel' && !state.excelUnlocked;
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

            {isAdmin && (
              <button
                type="button"
                onClick={() => setFacilitatorOpen(true)}
                className="ml-1 inline-flex items-center gap-1.5 rounded border border-emerald-600 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 transition-colors cursor-pointer"
              >
                <Shield className="h-3.5 w-3.5 text-emerald-700" />
                Admin Controls
              </button>
            )}

            <div className="ml-2 flex items-center gap-2 border-l border-[#D9DEE5] pl-3">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#171717]">
                <User className="h-3.5 w-3.5 text-[#0077C8]" />
                {auth.username}
                {isAdmin && (
                  <span className="rounded bg-[#F36F21]/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#F36F21]">
                    Admin
                  </span>
                )}
              </span>
              <button
                type="button"
                onClick={handleLogout}
                title="Sign Out"
                className="inline-flex items-center gap-1 rounded border border-[#D9DEE5] bg-white px-2.5 py-1 text-xs font-medium text-neutral-600 hover:bg-[#F2F4F7] hover:text-[#171717] cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </div>
          </nav>

          {/* Far Right: Event Branding */}
          <div className="hidden xl:flex items-center gap-2 border-l border-[#D9DEE5] pl-4 text-right">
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
            isAdmin={isAdmin}
            onSelectChallenge={(id) => setActiveView(id)}
            onOpenFacilitator={() => setFacilitatorOpen(true)}
          />
        )}

        {activeView === 'pdf' && (
          <PdfChallengeView
            round={state.pdf}
            isAdmin={isAdmin}
            defaultParticipantName={isAdmin ? '' : auth.username}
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

        {activeView === 'excel' && (isAdmin || state.excelUnlocked) && (
          <ExcelChallengeView
            round={state.excel}
            isAdmin={isAdmin}
            defaultParticipantName={isAdmin ? '' : auth.username}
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

        {activeView === 'results' && isAdmin && (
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

      {isAdmin && (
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
      )}
    </div>
  );
}

export default App;
