import { useEffect, useState, type ChangeEvent } from 'react';
import {
  ArrowLeft,
  Award,
  Bot,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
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
  overrideChallengeWinner,
  downloadChallengeAsset,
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

export function ExcelChallengeView({
  round,
  isAdmin,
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

  const [winnerNameInput, setWinnerNameInput] = useState('');
  const [winnerMsg, setWinnerMsg] = useState<string | null>(null);
  const [isRecordingWinner, setIsRecordingWinner] = useState(false);

  const [workbookBytes, setWorkbookBytes] = useState<Uint8Array | null>(null);
  const [workbookName, setWorkbookName] = useState<string>('');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isRunningAuto, setIsRunningAuto] = useState(false);
  const [autoProgress, setAutoProgress] = useState<ExcelAutomationProgress | null>(null);
  const [autoError, setAutoError] = useState<string | null>(null);
  const [downloadMsg, setDownloadMsg] = useState<string | null>(null);

  const THIRTY_MIN_MS = 30 * 60 * 1000;

  // Automatic 30-minute fallback close if nobody has won yet
  useEffect(() => {
    if (round.manualTimer.status !== 'running' || round.winner) return;
    const checkId = setInterval(() => {
      if (getElapsedMs(round.manualTimer) >= THIRTY_MIN_MS) {
        clearInterval(checkId);
        onEndManual();
      }
    }, 1000);
    return () => clearInterval(checkId);
  }, [round.manualTimer, round.winner, onEndManual]);

  const isManualLocked = Boolean(round.winner) || round.manualTimer.status === 'finished';

  const handleDeclarePaperWinner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !facilitatorPin || round.winner) return;
    const name = winnerNameInput.trim();
    if (!name) {
      setWinnerMsg('Please enter the winning participant’s name.');
      return;
    }

    setIsRecordingWinner(true);
    setWinnerMsg(null);
    const elapsedMs = getElapsedMs(round.manualTimer);

    try {
      const res = await overrideChallengeWinner({
        pin: facilitatorPin,
        challenge: 'excel',
        participantName: name,
        elapsedMs,
      });
      onRecordAttempt(
        {
          id: `paper-winner-${Date.now()}`,
          participantName: res.winner.participantName,
          timestamp: res.winner.submissionTimestamp,
          elapsedMs: res.winner.completionDurationMs,
          correct: true,
          isWinner: true,
          submittedCount: 30,
        },
        res.winner
      );
      setWinnerNameInput('');
    } catch (err) {
      setWinnerMsg(err instanceof Error ? err.message : 'Failed to record winner.');
    } finally {
      setIsRecordingWinner(false);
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
                setWinnerMsg(null);
                setWinnerNameInput('');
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
                <li>Inspect all 150 rows in the <strong>Student Records</strong> sheet (rows 2–151) on your laptop.</li>
                <li>Write the erroneous Excel row numbers and issues on your paper sheet.</li>
                <li>First participant to submit all 30 correct error records on paper wins (30:00 fallback).</li>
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

            {!isManualLocked && !isAdmin && (
              <div className="rounded border border-[#D9DEE5] bg-[#F2F4F7] p-6 space-y-2">
                <h3 className="text-base font-bold text-[#171717]">
                  Paper-Based Submission
                </h3>
                <p className="text-sm text-neutral-700 leading-relaxed">
                  Download the Excel workbook, inspect the 150 student records, and write your identified error row numbers and issues on paper. Hand your paper to the facilitator when ready — the first verified 30/30 wins immediately (or highest score at 30:00).
                </p>
              </div>
            )}

            {!isManualLocked && isAdmin && (
              <form
                onSubmit={handleDeclarePaperWinner}
                className="rounded border border-[#D9DEE5] bg-white p-5 sm:p-6 space-y-4"
              >
                <div className="flex items-center justify-between border-b border-[#D9DEE5] pb-3">
                  <h3 className="text-base font-bold text-[#171717]">
                    Record Verified Paper Winner
                  </h3>
                  <span className="text-xs font-semibold text-[#F36F21]">
                    Stops timer &amp; locks winner
                  </span>
                </div>
                <p className="text-xs text-neutral-600">
                  After verifying a participant’s paper sheet against your answer key (or selecting the highest scorer at 30:00), enter their name below to declare the winner.
                </p>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-neutral-600 mb-1.5">
                    Winning Participant Name
                  </label>
                  <input
                    type="text"
                    value={winnerNameInput}
                    onChange={(e) => setWinnerNameInput(e.target.value)}
                    placeholder="e.g., Sneha K (4JK23CS042)"
                    className="w-full rounded border border-[#D9DEE5] bg-white px-4 py-2.5 text-sm text-[#171717] placeholder:text-neutral-400 focus:border-[#0077C8] focus:outline-none"
                  />
                </div>

                {winnerMsg && (
                  <p className="text-xs font-medium text-rose-700">{winnerMsg}</p>
                )}

                <button
                  type="submit"
                  disabled={isRecordingWinner || !winnerNameInput.trim()}
                  className="inline-flex items-center gap-2 rounded bg-[#F36F21] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#D95E16] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  <Award className="h-4 w-4" />
                  {isRecordingWinner ? 'Recording...' : 'Declare Winner & Stop Timer'}
                </button>
              </form>
            )}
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
                      const buf =
                        round.excelResult!.reportBuffer ??
                        generateExcelErrorReportBuffer(round.excelResult!);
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
