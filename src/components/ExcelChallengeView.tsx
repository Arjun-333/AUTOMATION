import { useEffect, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Bot,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
  Send,
  Trophy,
} from 'lucide-react';
import type {
  ChallengeRoundState,
  ExcelAutomationProgress,
  ExcelAutomationResult,
  ExcelErrorDetail,
  PresentationStage,
  SubmissionAttempt,
  WinnerRecord,
} from '../types/arena';
import { getElapsedMs } from '../engines/timer';
import {
  generateExcelErrorReportBuffer,
  runExcelAutomationEngine,
} from '../engines/excelEngine';
import {
  registerExcelAnswerKey,
  submitExcelAnswers,
  downloadChallengeAsset,
  fetchExcelLeaderboard,
  finalizeExcelChallenge,
  type PdfLeaderboardEntry,
} from '../services/api';
import { Stopwatch } from './Stopwatch';
import { ProgressBar } from './ProgressBar';
import { FirstChallengerWins } from './FirstChallengerWins';
import { ComparisonDashboard } from './ComparisonDashboard';
import { ResultTable, type TableColumn } from './ResultTable';

interface ExcelChallengeViewProps {
  round: ChallengeRoundState;
  isAdmin: boolean;
  defaultParticipantName?: string;
  facilitatorPin: string | null;
  onBack: () => void;
  onStartManual: () => void;
  onPauseManual: () => void;
  onResumeManual: () => void;
  onEndManual: () => void;
  onRecordAttempt: (attempt: SubmissionAttempt, winner?: WinnerRecord) => void;
  onStartAutomation: () => void;
  onFinishAutomation: (result: ExcelAutomationResult) => void;
  onFailAutomation: () => void;
  onSetPresentationStage: (stage: PresentationStage) => void;
  onResetChallenge: (pin: string) => Promise<void>;
  onOpenFacilitator: () => void;
}

type TabMode = 'manual' | 'automation' | 'comparison';

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function parseRowNumbersInput(raw: string): number[] {
  const tokens = raw
    .split(/[\s,;]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  const nums: number[] = [];
  for (const t of tokens) {
    const n = Number(t);
    if (Number.isInteger(n) && n >= 2) {
      nums.push(n);
    }
  }
  return Array.from(new Set(nums)).sort((a, b) => a - b);
}

export function ExcelChallengeView({
  round,
  isAdmin,
  defaultParticipantName = '',
  facilitatorPin,
  onBack,
  onStartManual,
  onPauseManual,
  onResumeManual,
  onEndManual,
  onRecordAttempt,
  onStartAutomation,
  onFinishAutomation,
  onFailAutomation,
  onSetPresentationStage,
  onResetChallenge,
  onOpenFacilitator,
}: ExcelChallengeViewProps) {
  const [activeTab, setActiveTab] = useState<TabMode>('manual');
  const [presentationMode, setPresentationMode] = useState(false);

  const [participantName, setParticipantName] = useState(defaultParticipantName);
  const [rowsInput, setRowsInput] = useState('');
  const [notesInput, setNotesInput] = useState('');
  const [submitFeedback, setSubmitFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [workbookBytes, setWorkbookBytes] = useState<Uint8Array | null>(null);
  const [workbookName, setWorkbookName] = useState<string>('');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isRunningAuto, setIsRunningAuto] = useState(false);
  const [autoProgress, setAutoProgress] = useState<ExcelAutomationProgress | null>(null);
  const [autoError, setAutoError] = useState<string | null>(null);
  const [downloadMsg, setDownloadMsg] = useState<string | null>(null);
  const [leaderboard, setLeaderboard] = useState<PdfLeaderboardEntry[]>([]);
  const [expectedCount, setExpectedCount] = useState(30);

  const THIRTY_MIN_MS = 30 * 60 * 1000;

  // Poll Excel leaderboard every 5s
  useEffect(() => {
    let active = true;
    const load = () => {
      fetchExcelLeaderboard()
        .then((d) => {
          if (!active) return;
          setLeaderboard(d.leaderboard);
          setExpectedCount(d.expectedCount || 30);
        })
        .catch(() => {});
    };
    load();
    const id = setInterval(load, 5000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, []);

  // Automatic 30-minute fallback close if no perfect 30/30 submission has won
  useEffect(() => {
    if (round.manualTimer.status !== 'running' || round.winner) return;
    const checkId = setInterval(() => {
      if (getElapsedMs(round.manualTimer) >= THIRTY_MIN_MS) {
        clearInterval(checkId);
        onEndManual();
        finalizeExcelChallenge()
          .then((res) => {
            setLeaderboard(res.leaderboard);
            if (res.winner) {
              onRecordAttempt(
                {
                  id: `finalize-${Date.now()}`,
                  participantName: res.winner.participantName,
                  timestamp: res.winner.submissionTimestamp,
                  elapsedMs: res.winner.completionDurationMs,
                  correct: true,
                  isWinner: true,
                  submittedCount: 0,
                },
                res.winner
              );
            }
          })
          .catch(() => {});
      }
    }, 1000);
    return () => clearInterval(checkId);
  }, [round.manualTimer, round.winner, onEndManual, onRecordAttempt]);

  const isManualLocked = Boolean(round.winner) || round.manualTimer.status === 'finished';

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (round.winner) return;

    const name = participantName.trim();
    if (!name) {
      setSubmitFeedback({ type: 'error', text: 'Please enter the participant name or ID.' });
      return;
    }

    const parsedRows = parseRowNumbersInput(rowsInput);
    if (parsedRows.length === 0) {
      setSubmitFeedback({
        type: 'error',
        text: 'Enter the identified Excel row numbers (e.g., 5, 12, 19, ... starting from row 2).',
      });
      return;
    }

    setIsSubmitting(true);
    setSubmitFeedback(null);
    const elapsedMs = getElapsedMs(round.manualTimer);

    try {
      const res = await submitExcelAnswers({
        participantName: name,
        rows: parsedRows,
        elapsedMs,
      });

      const attempt: SubmissionAttempt = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        participantName: name,
        timestamp: new Date().toISOString(),
        elapsedMs,
        correct: res.correct,
        isWinner: res.isWinner,
        submittedCount: parsedRows.length,
      };

      onRecordAttempt(attempt, res.winner);
      if (res.leaderboard) setLeaderboard(res.leaderboard);
      setSubmitFeedback({
        type: res.isWinner ? 'success' : 'error',
        text: res.message,
      });
    } catch (err) {
      setSubmitFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to validate submission.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleWorkbookUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    setAutoError(null);
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      setWorkbookBytes(buf);
      setWorkbookName(file.name);
    } catch (err) {
      setUploadError(
        err instanceof Error ? `Failed to read workbook: ${err.message}` : 'Invalid Excel file.'
      );
    }
  };

  const handleRunAutomation = async () => {
    if (!workbookBytes || isRunningAuto) return;
    setAutoError(null);
    setIsRunningAuto(true);
    onStartAutomation();

    try {
      const result = await runExcelAutomationEngine(workbookBytes, (progress) => {
        setAutoProgress(progress);
      });
      if (facilitatorPin && result.affectedRowNumbers.length > 0) {
        registerExcelAnswerKey(facilitatorPin, result.affectedRowNumbers).catch(() => {});
      }
      onFinishAutomation(result);
    } catch (err) {
      onFailAutomation();
      setAutoError(err instanceof Error ? err.message : 'Excel validation failed.');
    } finally {
      setIsRunningAuto(false);
    }
  };

  const toggleFullscreen = async () => {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen().catch(() => {});
      setPresentationMode(true);
    } else {
      await document.exitFullscreen().catch(() => {});
      setPresentationMode(false);
    }
  };

  const errorColumns: TableColumn<ExcelErrorDetail>[] = [
    {
      key: 'row',
      header: 'Row',
      render: (r) => <span className="font-mono font-bold text-[#171717]">#{r.rowNumber}</span>,
    },
    {
      key: 'usn',
      header: 'USN',
      render: (r) => <span className="font-mono text-xs text-neutral-700">{r.usn}</span>,
    },
    {
      key: 'name',
      header: 'Student Name',
      render: (r) => <span className="text-[#171717] font-medium">{r.studentName}</span>,
    },
    {
      key: 'col',
      header: 'Column',
      render: (r) => (
        <span className="rounded border border-[#0077C8]/30 bg-[#0077C8]/10 px-2 py-0.5 text-xs font-semibold text-[#0077C8]">
          {r.affectedColumn}
        </span>
      ),
    },
    {
      key: 'desc',
      header: 'Error Description',
      render: (r) => <span className="text-xs text-neutral-700">{r.errorDescription}</span>,
    },
    {
      key: 'diff',
      header: 'Difficulty',
      render: (r) => {
        const cls =
          r.difficulty === 'Easy'
            ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
            : r.difficulty === 'Medium'
            ? 'border-amber-300 bg-amber-50 text-amber-800'
            : 'border-rose-300 bg-rose-50 text-rose-700';
        return (
          <span className={`inline-flex rounded border px-2.5 py-0.5 text-xs font-semibold ${cls}`}>
            {r.difficulty}
          </span>
        );
      },
    },
  ];

  const manualMs =
    round.winner?.completionDurationMs ??
    (round.manualTimer.status === 'finished' ? getElapsedMs(round.manualTimer) : null);
  const autoMs = round.excelResult?.durationMs ?? null;

  const presentationStages: { id: PresentationStage; label: string }[] = [
    { id: 'ready', label: '1. Ready' },
    { id: 'manual_active', label: '2. Manual Active' },
    { id: 'winner_announced', label: '3. Winner' },
    { id: 'manual_recorded', label: '4. Manual Recorded' },
    { id: 'facilitator_explain', label: '5. Why RPA?' },
    { id: 'automation_upload', label: '6. Upload XLSX' },
    { id: 'automation_running', label: '7. Bot Running' },
    { id: 'automation_completed', label: '8. Bot Done' },
    { id: 'comparison', label: '9. Comparison' },
  ];

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#D9DEE5] pb-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 rounded border border-[#D9DEE5] bg-white px-3.5 py-2 text-sm font-medium text-[#171717] hover:bg-[#F2F4F7] transition-colors cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            Home
          </button>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#0077C8] flex items-center gap-2">
              <FileSpreadsheet className="h-6 w-6" />
              Excel Data Detective
            </h1>
            <p className="text-xs sm:text-sm text-neutral-600">
              150 student records • 30 intentional errors (10 Easy, 10 Medium, 10 Hard)
            </p>
          </div>
        </div>

        {isAdmin && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                if (!facilitatorPin) {
                  onOpenFacilitator();
                  return;
                }
                await onResetChallenge(facilitatorPin);
                setAutoProgress(null);
                setSubmitFeedback(null);
                setParticipantName('');
                setRowsInput('');
                setNotesInput('');
              }}
              title={facilitatorPin ? 'Reset Excel Challenge' : 'Unlock Facilitator to Reset'}
              className="inline-flex items-center gap-1.5 rounded border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition-colors cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Challenge
            </button>
            <button
              type="button"
              onClick={() => setPresentationMode((v) => !v)}
              className={`inline-flex items-center gap-2 rounded border px-3.5 py-2 text-sm font-semibold transition-colors cursor-pointer ${
                presentationMode
                  ? 'border-[#F36F21] bg-[#F36F21] text-white'
                  : 'border-[#D9DEE5] bg-white text-[#171717] hover:bg-[#F2F4F7]'
              }`}
            >
              {presentationMode ? 'Exit Projector View' : 'Projector View'}
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              title="Toggle Fullscreen"
              className="inline-flex items-center gap-1.5 rounded border border-[#D9DEE5] bg-white px-3 py-2 text-sm text-[#171717] hover:bg-[#F2F4F7] transition-colors cursor-pointer"
            >
              {presentationMode ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>
          </div>
        )}
      </div>

      {presentationMode && (
        <div className="rounded border border-[#D9DEE5] bg-[#F2F4F7] p-3 flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-[#F36F21] mr-2">
            Presentation Stage:
          </span>
          {presentationStages.map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => {
                onSetPresentationStage(st.id);
                if (st.id === 'manual_active' || st.id === 'winner_announced' || st.id === 'manual_recorded') {
                  setActiveTab('manual');
                } else if (
                  st.id === 'automation_upload' ||
                  st.id === 'automation_running' ||
                  st.id === 'automation_completed'
                ) {
                  setActiveTab('automation');
                } else if (st.id === 'comparison') {
                  setActiveTab('comparison');
                }
              }}
              className={`rounded px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                round.presentationStage === st.id
                  ? 'bg-[#0077C8] text-white'
                  : 'bg-white border border-[#D9DEE5] text-[#171717] hover:bg-neutral-100'
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>
      )}

      {/* Stage Navigation Tabs (Admin only) */}
      {isAdmin && (
        <div className="flex flex-wrap gap-2 border-b border-[#D9DEE5] pb-3">
          <button
            type="button"
            onClick={() => setActiveTab('manual')}
            className={`rounded px-4 py-2 text-sm font-semibold transition-colors cursor-pointer ${
              activeTab === 'manual'
                ? 'bg-[#0077C8] text-white'
                : 'bg-[#F2F4F7] text-[#171717] hover:bg-neutral-200'
            }`}
          >
            Stage 1: Human Challenge
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('automation')}
            className={`rounded px-4 py-2 text-sm font-semibold transition-colors cursor-pointer ${
              activeTab === 'automation'
                ? 'bg-[#F36F21] text-white'
                : 'bg-[#F2F4F7] text-[#171717] hover:bg-neutral-200'
            }`}
          >
            Stage 2: Automation Demo
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('comparison')}
            className={`rounded px-4 py-2 text-sm font-semibold transition-colors cursor-pointer ${
              activeTab === 'comparison'
                ? 'bg-[#0077C8] text-white'
                : 'bg-[#F2F4F7] text-[#171717] hover:bg-neutral-200'
            }`}
          >
            Stage 3: Human vs Automation
          </button>
        </div>
      )}

      {/* STAGE 1: MANUAL */}
      {activeTab === 'manual' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-5">
            <Stopwatch
              label="Manual Challenge Timer"
              timer={round.manualTimer}
              size={presentationMode ? 'projector' : 'lg'}
              onStart={isAdmin ? onStartManual : undefined}
              onPause={isAdmin ? onPauseManual : undefined}
              onResume={isAdmin ? onResumeManual : undefined}
              onFinish={isAdmin ? onEndManual : undefined}
              controlsDisabled={Boolean(round.winner)}
            />

            <div className="rounded border border-[#D9DEE5] bg-[#F2F4F7] p-5 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#0077C8]">
                Challenge Instructions
              </h3>
              <ul className="space-y-2 text-sm text-[#171717] list-disc pl-5">
                <li>Download and open <code className="font-mono text-[#0077C8]">Excel_Data_Detective_Student_Records.xlsx</code>.</li>
                <li>Audit all 150 rows in the <strong>Student Records</strong> sheet (rows 2–151).</li>
                <li>Check blanks, USN format &amp; duplicates, marks (0–100), email format &amp; duplicates, 10-digit phone, valid/non-future DOB, and Age as of <strong>27 Nov 2026</strong>.</li>
                <li>Do <strong>not</strong> flag Semester. First participant to identify all error records wins immediately (30:00 fallback).</li>
              </ul>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={async () => {
                    setDownloadMsg(null);
                    const res = await downloadChallengeAsset(
                      '/challenges/Excel_Data_Detective_Student_Records.xlsx',
                      'Excel_Data_Detective_Student_Records.xlsx'
                    );
                    if (!res.ok && res.error) setDownloadMsg(res.error);
                  }}
                  className="inline-flex items-center gap-2 rounded bg-[#0077C8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0062A6] transition-colors cursor-pointer"
                >
                  <Download className="h-4 w-4" />
                  Download Excel_Data_Detective_Student_Records.xlsx
                </button>
                {downloadMsg && (
                  <p className="mt-2 text-xs font-medium text-[#F36F21]">{downloadMsg}</p>
                )}
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 space-y-5">
            <FirstChallengerWins
              winner={round.winner}
              attempts={round.attempts}
              projectorMode={presentationMode}
            />

            {!isManualLocked && (
              <form
                onSubmit={handleManualSubmit}
                className="rounded border border-[#D9DEE5] bg-white p-5 sm:p-6 space-y-4"
              >
                <div className="flex items-center justify-between border-b border-[#D9DEE5] pb-3">
                  <h3 className="text-base font-bold text-[#171717]">Submit Challenger Findings</h3>
                  <span className="text-xs font-semibold text-[#F36F21]">
                    +1 pt per distinct error record (30:00 fallback)
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-neutral-600 mb-1.5">
                    Participant Name
                  </label>
                  <input
                    type="text"
                    value={participantName}
                    onChange={(e) => setParticipantName(e.target.value)}
                    placeholder="e.g., Sneha K (4JK23CS042)"
                    className="w-full rounded border border-[#D9DEE5] bg-white px-4 py-2.5 text-sm text-[#171717] placeholder:text-neutral-400 focus:border-[#0077C8] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-neutral-600 mb-1.5">
                    Erroneous Excel Row Numbers (comma, space, or newline separated)
                  </label>
                  <textarea
                    rows={4}
                    value={rowsInput}
                    onChange={(e) => setRowsInput(e.target.value)}
                    placeholder="e.g., 4, 9, 15, 22, 31, ..."
                    className="w-full rounded border border-[#D9DEE5] bg-[#F2F4F7] px-4 py-2.5 text-sm font-mono text-[#171717] placeholder:text-neutral-400 focus:border-[#0077C8] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-neutral-600 mb-1.5">
                    Suspected Reasons / Notes (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={notesInput}
                    onChange={(e) => setNotesInput(e.target.value)}
                    placeholder="Optional notes on detected issues..."
                    className="w-full rounded border border-[#D9DEE5] bg-[#F2F4F7] px-4 py-2 text-sm text-[#171717] placeholder:text-neutral-400 focus:border-[#0077C8] focus:bg-white focus:outline-none"
                  />
                </div>

                {submitFeedback && (
                  <div
                    className={`flex items-start gap-2.5 rounded border px-4 py-3 text-sm ${
                      submitFeedback.type === 'success'
                        ? 'border-emerald-400 bg-emerald-50 text-emerald-800'
                        : 'border-rose-300 bg-rose-50 text-rose-800'
                    }`}
                  >
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{submitFeedback.text}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSubmitting || (isAdmin && round.manualTimer.status === 'idle')}
                  className="inline-flex items-center gap-2 rounded bg-[#0077C8] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0062A6] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  <Send className="h-4 w-4" />
                  {isSubmitting ? 'Validating...' : 'Submit Findings'}
                </button>
                {isAdmin && round.manualTimer.status === 'idle' && (
                  <p className="text-xs font-medium text-[#F36F21]">
                    Start the manual timer before accepting participant submissions.
                  </p>
                )}
              </form>
            )}

            {/* Live Excel Data Detective Leaderboard */}
            <div className="rounded border border-[#D9DEE5] bg-white p-5">
              <div className="flex items-center justify-between border-b border-[#D9DEE5] pb-3 mb-3">
                <h3 className="text-sm font-bold uppercase tracking-wider text-[#0077C8] flex items-center gap-2">
                  <Trophy className="h-4 w-4 text-[#F36F21]" />
                  Excel Challenge Leaderboard
                </h3>
                <span className="text-xs font-medium text-neutral-500">
                  +1 pt per distinct error record (Target: {expectedCount})
                </span>
              </div>
              {leaderboard.length === 0 ? (
                <p className="text-xs text-neutral-500 py-3 text-center">
                  No submissions yet. Submit your identified row numbers to appear on the leaderboard!
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead className="bg-[#F2F4F7] text-xs uppercase text-neutral-600 border-b border-[#D9DEE5]">
                      <tr>
                        <th className="px-3 py-2 font-bold">Rank</th>
                        <th className="px-3 py-2 font-bold">Participant</th>
                        <th className="px-3 py-2 font-bold">Points</th>
                        <th className="px-3 py-2 font-bold">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#D9DEE5]">
                      {leaderboard.map((entry, idx) => (
                        <tr key={entry.participantName} className="hover:bg-[#F2F4F7]/60">
                          <td className="px-3 py-2 font-mono font-bold text-[#171717]">
                            #{idx + 1}
                          </td>
                          <td className="px-3 py-2 font-semibold text-[#171717]">
                            {entry.participantName}
                          </td>
                          <td className="px-3 py-2 font-mono font-bold text-[#0077C8]">
                            {entry.points} / {expectedCount} pts
                          </td>
                          <td className="px-3 py-2">
                            {entry.isWinner ? (
                              <span className="rounded border border-emerald-400 bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-700">
                                Winner
                              </span>
                            ) : (
                              <span className="rounded border border-[#D9DEE5] bg-[#F2F4F7] px-2 py-0.5 text-xs font-medium text-neutral-600">
                                Submitted
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* STAGE 2: AUTOMATION */}
      {activeTab === 'automation' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 space-y-5">
              <Stopwatch
                label="Automation Execution Timer"
                timer={round.automationTimer}
                size={presentationMode ? 'projector' : 'lg'}
                showMsOnFinish
              />

              <div className="rounded border border-[#D9DEE5] bg-white p-5 space-y-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#0077C8]">
                  Upload Student Records Workbook
                </h3>
                <p className="text-xs text-neutral-600">
                  Upload <code className="font-mono text-[#0077C8]">Excel_Data_Detective_Student_Records.xlsx</code>. The original workbook is never modified.
                </p>

                <label className="flex flex-col items-center justify-center gap-2 rounded border border-dashed border-[#0077C8] bg-[#F2F4F7] p-5 text-center hover:bg-blue-50 transition-colors cursor-pointer">
                  <FileSpreadsheet className="h-7 w-7 text-[#0077C8]" />
                  <span className="text-xs font-semibold text-[#171717]">
                    Choose Excel Workbook (.xlsx)
                  </span>
                  <input
                    type="file"
                    accept=".xlsx,.xls"
                    onChange={handleWorkbookUpload}
                    className="hidden"
                  />
                </label>

                {workbookName && (
                  <div className="flex items-center gap-2 rounded border border-emerald-400 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>Loaded: {workbookName}</span>
                  </div>
                )}

                {uploadError && (
                  <div className="rounded border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                    {uploadError}
                  </div>
                )}

                {autoError && (
                  <div className="rounded border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                    {autoError}
                  </div>
                )}

                <button
                  type="button"
                  disabled={!workbookBytes || isRunningAuto}
                  onClick={handleRunAutomation}
                  className="w-full inline-flex items-center justify-center gap-2 rounded bg-[#0077C8] px-5 py-3 text-sm font-semibold text-white hover:bg-[#0062A6] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  <Play className="h-4 w-4" />
                  {isRunningAuto ? 'Validating Records...' : 'Run Automation'}
                </button>
              </div>
            </div>

            <div className="lg:col-span-7 space-y-5">
              {(autoProgress || round.excelResult) && (
                <ProgressBar
                  current={
                    autoProgress?.processedRecords ??
                    round.excelResult?.totalRecordsProcessed ??
                    0
                  }
                  total={
                    autoProgress?.totalRecords ??
                    round.excelResult?.totalRecordsProcessed ??
                    0
                  }
                  label={
                    autoProgress?.operationMessage ??
                    `Validated ${round.excelResult?.totalRecordsProcessed ?? 0} student records`
                  }
                  sublabel={
                    autoProgress && isRunningAuto
                      ? `Current student: ${autoProgress.currentStudent}`
                      : undefined
                  }
                  status={isRunningAuto ? 'active' : 'complete'}
                />
              )}

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="rounded border border-[#D9DEE5] bg-white p-4">
                  <div className="text-xs font-medium text-neutral-600">Records Processed</div>
                  <div className="mt-1 text-2xl font-bold text-[#171717] tabular-nums">
                    {autoProgress?.processedRecords ??
                      round.excelResult?.totalRecordsProcessed ??
                      0}
                    <span className="text-sm text-neutral-500">
                      {' '}
                      / {autoProgress?.totalRecords ?? round.excelResult?.totalRecordsProcessed ?? 150}
                    </span>
                  </div>
                </div>
                <div className="rounded border border-[#D9DEE5] bg-white p-4">
                  <div className="text-xs font-medium text-neutral-600">Affected Records</div>
                  <div className="mt-1 text-2xl font-bold text-[#F36F21] tabular-nums">
                    {autoProgress?.affectedRecords ?? round.excelResult?.affectedRecords ?? 0}
                  </div>
                </div>
                <div className="rounded border border-[#D9DEE5] bg-white p-4">
                  <div className="text-xs font-medium text-neutral-600">Total Error Instances</div>
                  <div className="mt-1 text-2xl font-bold text-[#0077C8] tabular-nums">
                    {autoProgress?.totalErrorInstances ??
                      round.excelResult?.totalErrorInstances ??
                      0}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="rounded border border-emerald-300 bg-emerald-50 p-3.5 text-center">
                  <div className="text-xs font-semibold text-emerald-700">Easy Errors</div>
                  <div className="mt-1 text-xl font-bold text-[#171717] tabular-nums">
                    {autoProgress?.easyErrors ?? round.excelResult?.easyErrorCount ?? 0}
                  </div>
                </div>
                <div className="rounded border border-amber-300 bg-amber-50 p-3.5 text-center">
                  <div className="text-xs font-semibold text-amber-800">Medium Errors</div>
                  <div className="mt-1 text-xl font-bold text-[#171717] tabular-nums">
                    {autoProgress?.mediumErrors ?? round.excelResult?.mediumErrorCount ?? 0}
                  </div>
                </div>
                <div className="rounded border border-rose-300 bg-rose-50 p-3.5 text-center">
                  <div className="text-xs font-semibold text-rose-700">Hard Errors</div>
                  <div className="mt-1 text-xl font-bold text-[#171717] tabular-nums">
                    {autoProgress?.hardErrors ?? round.excelResult?.hardErrorCount ?? 0}
                  </div>
                </div>
              </div>

              {round.excelResult && (
                <div className="rounded border-2 border-emerald-600 bg-emerald-50/50 p-5 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h3 className="text-base font-bold text-[#171717] flex items-center gap-2">
                      <Bot className="h-5 w-5 text-emerald-700" />
                      Validation Complete
                    </h3>
                    <p className="text-xs text-neutral-700 mt-0.5">
                      {round.excelResult.totalErrorInstances} error instances across{' '}
                      {round.excelResult.affectedRecords} affected rows.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const buf = generateExcelErrorReportBuffer(round.excelResult!);
                      triggerDownload(
                        new Blob([buf], {
                          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                        }),
                        'Excel_Data_Detective_Error_Report.xlsx'
                      );
                    }}
                    className="inline-flex items-center gap-2 rounded bg-[#0077C8] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#0062A6] cursor-pointer"
                  >
                    <Download className="h-4 w-4" />
                    Download Error Report (.xlsx)
                  </button>
                </div>
              )}

              <ResultTable
                columns={errorColumns}
                rows={round.excelResult?.errorDetails ?? []}
                isLoading={isRunningAuto && !round.excelResult}
                emptyMessage="Upload Excel_Data_Detective_Student_Records.xlsx and click Run Automation to view detected validation errors."
              />
            </div>
          </div>
        </div>
      )}

      {/* STAGE 3: COMPARISON */}
      {activeTab === 'comparison' && (
        <div className="rounded border border-[#D9DEE5] bg-[#F2F4F7] p-5 sm:p-6">
          <ComparisonDashboard
            challengeTitle="Excel Data Detective"
            manualMs={manualMs}
            automationMs={autoMs}
            winner={round.winner}
            automationSummaryLabel={
              round.excelResult
                ? `${round.excelResult.totalRecordsProcessed} records audited (${round.excelResult.affectedRecords} affected)`
                : 'Run Excel automation to record bot timing'
            }
            groundTruthAnswers={round.excelResult?.affectedRowNumbers ?? null}
            projectorMode={presentationMode}
          />
        </div>
      )}
    </div>
  );
}
