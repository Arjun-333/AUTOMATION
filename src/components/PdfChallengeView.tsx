import { useEffect, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Bot,
  CheckCircle2,
  Download,
  FileArchive,
  FileText,
  Lock,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
  Send,
  Trophy,
  Upload,
} from 'lucide-react';
import type {
  ChallengeRoundState,
  PdfAutomationProgress,
  PdfAutomationResult,
  PdfScanResultRow,
  PresentationStage,
  SubmissionAttempt,
  WinnerRecord,
} from '../types/arena';
import { getElapsedMs } from '../engines/timer';
import {
  extractPdfsFromZip,
  generatePdfCsvReport,
  generatePdfExcelReportBuffer,
  readDirectPdfFiles,
  runPdfAutomationEngine,
  type PdfInputFile,
} from '../engines/pdfEngine';
import {
  fetchPdfLeaderboard,
  fetchPdfPasswords,
  submitPdfAnswers,
  downloadChallengeAsset,
  type PdfLeaderboardEntry,
} from '../services/api';
import { Stopwatch } from './Stopwatch';
import { ProgressBar } from './ProgressBar';
import { FirstChallengerWins } from './FirstChallengerWins';
import { ComparisonDashboard } from './ComparisonDashboard';
import { ResultTable, type TableColumn } from './ResultTable';

interface PdfChallengeViewProps {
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
  onFinishAutomation: (result: PdfAutomationResult) => void;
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

export function PdfChallengeView({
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
}: PdfChallengeViewProps) {
  const [activeTab, setActiveTab] = useState<TabMode>('manual');
  const [presentationMode, setPresentationMode] = useState(false);

  const [participantName, setParticipantName] = useState(defaultParticipantName);
  const [filenameInputs, setFilenameInputs] = useState<string[]>(Array(7).fill(''));
  const [submitFeedback, setSubmitFeedback] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [loadedPdfs, setLoadedPdfs] = useState<PdfInputFile[]>([]);
  const [uploadLabel, setUploadLabel] = useState<string>('');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isRunningAuto, setIsRunningAuto] = useState(false);
  const [autoProgress, setAutoProgress] = useState<PdfAutomationProgress | null>(null);
  const [autoError, setAutoError] = useState<string | null>(null);
  const [downloadMsg, setDownloadMsg] = useState<string | null>(null);

  const [leaderboard, setLeaderboard] = useState<PdfLeaderboardEntry[]>([]);
  const [attemptsUsed, setAttemptsUsed] = useState(0);
  const [maxAttempts, setMaxAttempts] = useState(1);

  const activeLookupName = (participantName || defaultParticipantName).trim();

  useEffect(() => {
    let active = true;
    const load = () => {
      fetchPdfLeaderboard(activeLookupName || undefined)
        .then((data) => {
          if (!active) return;
          setLeaderboard(data.leaderboard);
          setAttemptsUsed(data.attemptsUsed);
          setMaxAttempts(data.maxAttempts);
        })
        .catch(() => {});
    };
    load();
    const timerId = setInterval(load, 5000);
    return () => {
      active = false;
      clearInterval(timerId);
    };
  }, [activeLookupName]);

  const isManualLocked = Boolean(round.winner) || round.manualTimer.status === 'finished';

  const handleFilenameChange = (idx: number, val: string) => {
    setFilenameInputs((prev) => {
      const next = [...prev];
      next[idx] = val;
      return next;
    });
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (round.winner) return;

    const name = participantName.trim();
    if (!name) {
      setSubmitFeedback({ type: 'error', text: 'Please enter the participant name or ID.' });
      return;
    }

    const cleaned = filenameInputs.map((f) => f.trim()).filter(Boolean);
    if (cleaned.length < 7) {
      setSubmitFeedback({
        type: 'error',
        text: 'Please enter all 7 suspected matching PDF filenames before submitting.',
      });
      return;
    }

    setIsSubmitting(true);
    setSubmitFeedback(null);
    const elapsedMs = getElapsedMs(round.manualTimer);

    try {
      const res = await submitPdfAnswers({
        participantName: name,
        filenames: cleaned,
        elapsedMs,
      });

      const attempt: SubmissionAttempt = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        participantName: name,
        timestamp: new Date().toISOString(),
        elapsedMs,
        correct: res.correct,
        isWinner: res.isWinner,
        submittedCount: cleaned.length,
      };

      onRecordAttempt(attempt, res.winner);

      if (res.leaderboard) setLeaderboard(res.leaderboard);
      if (typeof res.attemptsUsed === 'number') setAttemptsUsed(res.attemptsUsed);
      if (typeof res.maxAttempts === 'number') setMaxAttempts(res.maxAttempts);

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

  const handleZipUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    setAutoError(null);
    try {
      const buf = await file.arrayBuffer();
      const pdfs = await extractPdfsFromZip(buf);
      if (pdfs.length === 0) {
        setUploadError('No PDF files were found inside the uploaded ZIP archive.');
        return;
      }
      setLoadedPdfs(pdfs);
      setUploadLabel(`${file.name} (${pdfs.length} PDFs extracted)`);
    } catch (err) {
      setUploadError(
        err instanceof Error ? `ZIP extraction failed: ${err.message}` : 'Invalid ZIP file.'
      );
    }
  };

  const handleDirectPdfsUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setUploadError(null);
    setAutoError(null);
    try {
      const pdfs = await readDirectPdfFiles(files);
      if (pdfs.length === 0) {
        setUploadError('No .pdf files were selected.');
        return;
      }
      setLoadedPdfs(pdfs);
      setUploadLabel(`${pdfs.length} PDF files selected`);
    } catch (err) {
      setUploadError(
        err instanceof Error ? `Failed to read PDF files: ${err.message}` : 'Failed to read PDFs.'
      );
    }
  };

  const handleRunAutomation = async () => {
    if (loadedPdfs.length === 0 || isRunningAuto) return;
    setAutoError(null);

    if (!facilitatorPin) {
      setAutoError(
        'Facilitator PIN is required to supply the predefined passwords for encrypted PDFs. Unlock Facilitator Controls first.'
      );
      onOpenFacilitator();
      return;
    }

    setIsRunningAuto(true);
    onStartAutomation();

    try {
      const passwords = await fetchPdfPasswords(facilitatorPin);
      const result = await runPdfAutomationEngine(loadedPdfs, passwords, (progress) => {
        setAutoProgress(progress);
      });
      onFinishAutomation(result);
    } catch (err) {
      onFailAutomation();
      setAutoError(err instanceof Error ? err.message : 'PDF automation failed.');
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

  const pdfColumns: TableColumn<PdfScanResultRow>[] = [
    {
      key: 'filename',
      header: 'Filename',
      render: (r) => <span className="font-mono font-semibold text-[#171717]">{r.filename}</span>,
    },
    {
      key: 'status',
      header: 'Extraction',
      render: (r) => (
        <span
          className={`inline-flex rounded border px-2.5 py-0.5 text-xs font-semibold ${
            r.extractionStatus === 'Success'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
              : 'border-rose-300 bg-rose-50 text-rose-700'
          }`}
        >
          {r.extractionStatus}
        </span>
      ),
    },
    {
      key: 'digits',
      header: 'Contains Digits',
      render: (r) =>
        r.containsDigits ? (
          <span className="inline-flex rounded border border-[#0077C8]/30 bg-[#0077C8]/10 px-2.5 py-0.5 text-xs font-bold text-[#0077C8]">
            Yes
          </span>
        ) : (
          <span className="text-neutral-500">No</span>
        ),
    },
    {
      key: 'pwd',
      header: 'Password Protected',
      render: (r) =>
        r.passwordProtected ? (
          <span className="inline-flex items-center gap-1 text-[#F36F21] text-xs font-semibold">
            <Lock className="h-3.5 w-3.5" /> Yes
          </span>
        ) : (
          <span className="text-neutral-500">No</span>
        ),
    },
    {
      key: 'err',
      header: 'Error Details',
      render: (r) => <span className="text-xs text-rose-700">{r.errorDetails || '—'}</span>,
    },
  ];

  const manualMs =
    round.winner?.completionDurationMs ??
    (round.manualTimer.status === 'finished' ? getElapsedMs(round.manualTimer) : null);
  const autoMs = round.pdfResult?.durationMs ?? null;

  const presentationStages: { id: PresentationStage; label: string }[] = [
    { id: 'ready', label: '1. Ready' },
    { id: 'manual_active', label: '2. Manual Active' },
    { id: 'winner_announced', label: '3. Winner' },
    { id: 'manual_recorded', label: '4. Manual Recorded' },
    { id: 'facilitator_explain', label: '5. Why RPA?' },
    { id: 'automation_upload', label: '6. Upload ZIP' },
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
              <FileText className="h-6 w-6" />
              PDF Mystery Scanner
            </h1>
            <p className="text-xs sm:text-sm text-neutral-600">
              67 PDFs • 7 containing numerical digits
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
                setParticipantName(defaultParticipantName);
                setFilenameInputs(Array(7).fill(''));
              }}
              title={facilitatorPin ? 'Reset PDF Challenge' : 'Unlock Facilitator to Reset'}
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

      {/* Presentation Mode Stage Bar */}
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

      {/* STAGE 1: MANUAL CHALLENGE */}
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
                <li>Download and open <code className="font-mono text-[#0077C8]">67_PDF_Mystery_Challenge.zip</code>.</li>
                <li>Inspect all 67 PDF documents.</li>
                <li>Identify the exact <strong>7 PDFs</strong> containing at least one numerical digit (0–9).</li>
                <li>First participant to submit all 7 correct filenames wins and stops the clock.</li>
              </ul>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={async () => {
                    setDownloadMsg(null);
                    const res = await downloadChallengeAsset(
                      '/challenges/67_PDF_Mystery_Challenge.zip',
                      '67_PDF_Mystery_Challenge.zip'
                    );
                    if (!res.ok && res.error) setDownloadMsg(res.error);
                  }}
                  className="inline-flex items-center gap-2 rounded bg-[#0077C8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0062A6] transition-colors cursor-pointer"
                >
                  <Download className="h-4 w-4" />
                  Download 67_PDF_Mystery_Challenge.zip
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
                  <h3 className="text-base font-bold text-[#171717]">Submit Challenger Answers</h3>
                  <span className="text-xs font-semibold text-[#F36F21]">
                    {isAdmin
                      ? 'All 7 filenames required'
                      : `Attempts: ${attemptsUsed} / ${maxAttempts}`}
                  </span>
                </div>

                {!isAdmin && attemptsUsed >= maxAttempts && (
                  <div className="flex items-start gap-2.5 rounded border border-[#F36F21]/50 bg-orange-50 px-4 py-3 text-xs font-medium text-[#171717]">
                    <Lock className="h-4 w-4 text-[#F36F21] shrink-0 mt-0.5" />
                    <span>
                      You have used your {maxAttempts} allowed submission. Ask the Admin to grant a second attempt if needed.
                    </span>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-neutral-600 mb-1.5">
                    Participant Name
                  </label>
                  <input
                    type="text"
                    value={participantName}
                    onChange={(e) => setParticipantName(e.target.value)}
                    placeholder="e.g., Arjun R (4JK23CS014)"
                    className="w-full rounded border border-[#D9DEE5] bg-white px-4 py-2.5 text-sm text-[#171717] placeholder:text-neutral-400 focus:border-[#0077C8] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-neutral-600 mb-1">
                    7 Suspected Matching PDF Numbers
                  </label>
                  <p className="text-xs text-neutral-600 mb-2.5">
                    <strong>Example:</strong> Enter just the PDF number from 1 to 67 (e.g., <code className="font-mono text-[#171717] font-semibold">1</code>, <code className="font-mono text-[#171717] font-semibold">12</code>, <code className="font-mono text-[#171717] font-semibold">45</code> for <code className="font-mono text-[#0077C8]">File_01.pdf</code>, <code className="font-mono text-[#0077C8]">File_12.pdf</code>, <code className="font-mono text-[#0077C8]">File_45.pdf</code>).
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {filenameInputs.map((val, idx) => (
                      <input
                        key={idx}
                        type="text"
                        value={val}
                        onChange={(e) => handleFilenameChange(idx, e.target.value)}
                        placeholder={`PDF #${idx + 1} (e.g., 12)`}
                        className="rounded border border-[#D9DEE5] bg-[#F2F4F7] px-3.5 py-2 text-sm font-mono text-[#171717] placeholder:text-neutral-400 focus:border-[#0077C8] focus:bg-white focus:outline-none"
                      />
                    ))}
                  </div>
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
                  disabled={
                    isSubmitting ||
                    (isAdmin && round.manualTimer.status === 'idle') ||
                    (!isAdmin && attemptsUsed >= maxAttempts)
                  }
                  className="inline-flex items-center gap-2 rounded bg-[#0077C8] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0062A6] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  <Send className="h-4 w-4" />
                  {isSubmitting ? 'Validating...' : 'Submit Answers'}
                </button>
                {isAdmin && round.manualTimer.status === 'idle' && (
                  <p className="text-xs font-medium text-[#F36F21]">
                    Start the manual timer before accepting participant submissions.
                  </p>
                )}
              </form>
            )}

            {/* Live Challenge 1 Leaderboard (visible to all participants & admin) */}
            <div className="rounded border border-[#D9DEE5] bg-white p-5">
              <div className="flex items-center justify-between border-b border-[#D9DEE5] pb-3 mb-3">
                <h3 className="text-sm font-bold uppercase tracking-wider text-[#0077C8] flex items-center gap-2">
                  <Trophy className="h-4 w-4 text-[#F36F21]" />
                  Challenge 1 Leaderboard
                </h3>
                <span className="text-xs font-medium text-neutral-500">
                  100 pts per matching PDF (Max 700 pts)
                </span>
              </div>
              {leaderboard.length === 0 ? (
                <p className="text-xs text-neutral-500 py-3 text-center">
                  No submissions yet. Be the first on the leaderboard!
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead className="bg-[#F2F4F7] text-xs uppercase text-neutral-600 border-b border-[#D9DEE5]">
                      <tr>
                        <th className="px-3 py-2 font-bold">Rank</th>
                        <th className="px-3 py-2 font-bold">Participant</th>
                        <th className="px-3 py-2 font-bold">Matches</th>
                        <th className="px-3 py-2 font-bold">Points</th>
                        <th className="px-3 py-2 font-bold">Submitted At</th>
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
                          <td className="px-3 py-2 font-mono text-neutral-700">
                            {entry.matchedCount} / 7
                          </td>
                          <td className="px-3 py-2 font-mono font-bold text-[#0077C8]">
                            {entry.points} pts
                          </td>
                          <td className="px-3 py-2 font-mono text-xs text-neutral-600">
                            {new Date(entry.timestamp).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                              second: '2-digit',
                            })}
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

      {/* STAGE 2: AUTOMATION DEMONSTRATION */}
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
                  Upload Challenge Files
                </h3>
                <p className="text-xs text-neutral-600">
                  Upload <code className="font-mono text-[#0077C8]">67_PDF_Mystery_Challenge.zip</code> or select the extracted PDF files directly.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex flex-col items-center justify-center gap-2 rounded border border-dashed border-[#0077C8] bg-[#F2F4F7] p-4 text-center hover:bg-blue-50 transition-colors cursor-pointer">
                    <FileArchive className="h-6 w-6 text-[#0077C8]" />
                    <span className="text-xs font-semibold text-[#171717]">Upload ZIP</span>
                    <input
                      type="file"
                      accept=".zip"
                      onChange={handleZipUpload}
                      className="hidden"
                    />
                  </label>

                  <label className="flex flex-col items-center justify-center gap-2 rounded border border-dashed border-[#D9DEE5] bg-[#F2F4F7] p-4 text-center hover:border-[#0077C8] transition-colors cursor-pointer">
                    <Upload className="h-6 w-6 text-[#F36F21]" />
                    <span className="text-xs font-semibold text-[#171717]">Select PDFs</span>
                    <input
                      type="file"
                      accept=".pdf"
                      multiple
                      onChange={handleDirectPdfsUpload}
                      className="hidden"
                    />
                  </label>
                </div>

                {uploadLabel && (
                  <div className="flex items-center gap-2 rounded border border-emerald-400 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>{uploadLabel}</span>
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
                  disabled={loadedPdfs.length === 0 || isRunningAuto}
                  onClick={handleRunAutomation}
                  className="w-full inline-flex items-center justify-center gap-2 rounded bg-[#0077C8] px-5 py-3 text-sm font-semibold text-white hover:bg-[#0062A6] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  <Play className="h-4 w-4" />
                  {isRunningAuto ? 'Running PDF Automation...' : 'Run Automation'}
                </button>
              </div>
            </div>

            <div className="lg:col-span-7 space-y-5">
              {(autoProgress || round.pdfResult) && (
                <ProgressBar
                  current={autoProgress?.processed ?? round.pdfResult?.processed ?? 0}
                  total={autoProgress?.totalDiscovered ?? round.pdfResult?.totalDiscovered ?? 0}
                  label={
                    autoProgress?.operationMessage ??
                    `Completed scanning ${round.pdfResult?.processed ?? 0} PDFs`
                  }
                  sublabel={
                    autoProgress && isRunningAuto
                      ? `Current file: ${autoProgress.currentFilename}`
                      : undefined
                  }
                  status={isRunningAuto ? 'active' : 'complete'}
                />
              )}

              {/* Live Automation Metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded border border-[#D9DEE5] bg-white p-4">
                  <div className="text-xs font-medium text-neutral-600">PDFs Discovered</div>
                  <div className="mt-1 text-2xl font-bold text-[#171717] tabular-nums">
                    {autoProgress?.totalDiscovered ?? round.pdfResult?.totalDiscovered ?? loadedPdfs.length}
                  </div>
                </div>
                <div className="rounded border border-[#D9DEE5] bg-white p-4">
                  <div className="text-xs font-medium text-neutral-600">Processed / Remaining</div>
                  <div className="mt-1 text-2xl font-bold text-[#F36F21] tabular-nums">
                    {autoProgress?.processed ?? round.pdfResult?.processed ?? 0}
                    <span className="text-sm text-neutral-500">
                      {' '}
                      / {autoProgress?.remaining ?? 0}
                    </span>
                  </div>
                </div>
                <div className="rounded border border-[#D9DEE5] bg-white p-4">
                  <div className="text-xs font-medium text-neutral-600">Protected Unlocked</div>
                  <div className="mt-1 text-2xl font-bold text-[#0077C8] tabular-nums">
                    {autoProgress?.passwordProtectedProcessed ??
                      round.pdfResult?.passwordProtectedProcessed ??
                      0}
                  </div>
                </div>
                <div className="rounded border border-[#D9DEE5] bg-white p-4">
                  <div className="text-xs font-medium text-neutral-600">Matches (Digits)</div>
                  <div className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums">
                    {autoProgress?.matchingCount ?? round.pdfResult?.matchingFiles.length ?? 0}
                  </div>
                </div>
              </div>

              {round.pdfResult && (
                <div className="rounded border-2 border-emerald-600 bg-emerald-50/50 p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-base font-bold text-[#171717] flex items-center gap-2">
                        <Bot className="h-5 w-5 text-emerald-700" />
                        Identified Matching PDFs ({round.pdfResult.matchingFiles.length})
                      </h3>
                      <p className="text-xs text-neutral-600 mt-0.5">
                        {round.pdfResult.successfulExtractions} extracted successfully •{' '}
                        {round.pdfResult.errorCount} errors
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const csv = generatePdfCsvReport(round.pdfResult!);
                          triggerDownload(
                            new Blob([csv], { type: 'text/csv;charset=utf-8;' }),
                            'PDF_Mystery_Scanner_Report.csv'
                          );
                        }}
                        className="inline-flex items-center gap-1.5 rounded border border-[#D9DEE5] bg-white px-3.5 py-2 text-xs font-semibold text-[#171717] hover:bg-[#F2F4F7] cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" />
                        CSV Report
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const buf = generatePdfExcelReportBuffer(round.pdfResult!);
                          triggerDownload(
                            new Blob([buf], {
                              type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                            }),
                            'PDF_Mystery_Scanner_Report.xlsx'
                          );
                        }}
                        className="inline-flex items-center gap-1.5 rounded bg-[#0077C8] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0062A6] cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Excel Report
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {round.pdfResult.matchingFiles.map((f) => (
                      <span
                        key={f}
                        className="rounded border border-emerald-500 bg-white px-3 py-1.5 font-mono text-sm font-bold text-emerald-800"
                      >
                        {f}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <ResultTable
                columns={pdfColumns}
                rows={round.pdfResult?.rows ?? []}
                isLoading={isRunningAuto && !round.pdfResult}
                emptyMessage="Upload the challenge ZIP or PDFs and click Run Automation to inspect per-file results."
              />
            </div>
          </div>
        </div>
      )}

      {/* STAGE 3: COMPARISON */}
      {activeTab === 'comparison' && (
        <div className="rounded border border-[#D9DEE5] bg-[#F2F4F7] p-5 sm:p-6">
          <ComparisonDashboard
            challengeTitle="PDF Mystery Scanner"
            manualMs={manualMs}
            automationMs={autoMs}
            winner={round.winner}
            automationSummaryLabel={
              round.pdfResult
                ? `${round.pdfResult.processed} PDFs scanned (${round.pdfResult.matchingFiles.length} matches)`
                : 'Run PDF automation to record bot timing'
            }
            groundTruthAnswers={round.pdfResult?.matchingFiles ?? null}
            projectorMode={presentationMode}
          />
        </div>
      )}
    </div>
  );
}
