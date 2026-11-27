import { useEffect, useState, type ChangeEvent } from 'react';
import {
  Award,
  Eye,
  FileSpreadsheet,
  KeyRound,
  Lock,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Shield,
  Square,
  Trash2,
  Unlock,
  Upload,
  Users,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import type { ChallengeId, ChallengeRoundState, WinnerRecord } from '../types/arena';
import { formatDuration, getElapsedMs } from '../engines/timer';
import { runExcelAutomationEngine } from '../engines/excelEngine';
import {
  allowPdfRetry,
  deleteParticipant,
  fetchParticipants,
  fetchPdfLeaderboard,
  importParticipants,
  overrideChallengeWinner,
  registerExcelAnswerKey,
  revealPrivateAnswerKey,
  upsertParticipant,
  verifyFacilitatorPin,
  type ParticipantRecord,
  type PdfLeaderboardEntry,
} from '../services/api';

interface FacilitatorPanelProps {
  isOpen: boolean;
  onClose: () => void;
  pin: string | null;
  onUnlockPin: (pin: string) => void;
  onLockPin: () => void;
  pdfRound: ChallengeRoundState;
  excelRound: ChallengeRoundState;
  excelUnlocked: boolean;
  onToggleExcelUnlocked: (pin: string, unlocked: boolean) => Promise<void>;
  onSelectChallenge: (id: ChallengeId) => void;
  onStartManual: (id: ChallengeId) => void;
  onPauseManual: (id: ChallengeId) => void;
  onResumeManual: (id: ChallengeId) => void;
  onEndManual: (id: ChallengeId) => void;
  onOverrideWinner: (id: ChallengeId, winner: WinnerRecord) => void;
  onResetChallenge: (id: ChallengeId, pin: string) => Promise<void>;
}

export function FacilitatorPanel({
  isOpen,
  onClose,
  pin,
  onUnlockPin,
  onLockPin,
  pdfRound,
  excelRound,
  excelUnlocked,
  onToggleExcelUnlocked,
  onSelectChallenge,
  onStartManual,
  onPauseManual,
  onResumeManual,
  onEndManual,
  onOverrideWinner,
  onResetChallenge,
}: FacilitatorPanelProps) {
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [selected, setSelected] = useState<ChallengeId>('pdf');
  const [revealedKey, setRevealedKey] = useState<(string | number)[] | null>(null);
  const [overrideName, setOverrideName] = useState('');
  const [retryName, setRetryName] = useState('');
  const [pdfLeaderboard, setPdfLeaderboard] = useState<PdfLeaderboardEntry[]>([]);
  const [participants, setParticipants] = useState<ParticipantRecord[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editPassword, setEditPassword] = useState('');
  const [pendingImport, setPendingImport] = useState<{
    filename: string;
    headers: string[];
    rows: Record<string, unknown>[];
    nameCol: string;
    usnCol: string;
  } | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isOpen || !pin) return;
    fetchParticipants(pin)
      .then(setParticipants)
      .catch(() => {});
    if (selected === 'pdf') {
      fetchPdfLeaderboard()
        .then((d) => setPdfLeaderboard(d.leaderboard))
        .catch(() => {});
    }
  }, [isOpen, pin, selected]);

  if (!isOpen) return null;

  const activeRound = selected === 'pdf' ? pdfRound : excelRound;
  const isManualFinished =
    Boolean(activeRound.winner) || activeRound.manualTimer.status === 'finished';

  const handleVerifyPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError(null);
    setBusy(true);
    try {
      const valid = await verifyFacilitatorPin(pinInput);
      if (valid) {
        onUnlockPin(pinInput);
        setPinInput('');
      } else {
        setPinError('Incorrect facilitator PIN.');
      }
    } catch (err) {
      setPinError(err instanceof Error ? err.message : 'Unable to verify PIN with local server.');
    } finally {
      setBusy(false);
    }
  };

  const handleRevealKey = async () => {
    if (!pin) return;
    setStatusMsg(null);
    try {
      const key = await revealPrivateAnswerKey(pin, selected);
      setRevealedKey(key);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to reveal answer key.');
    }
  };

  const handlePreloadExcelKey = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !pin) return;
    setStatusMsg(null);
    setBusy(true);
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      const res = await runExcelAutomationEngine(buf);
      await registerExcelAnswerKey(pin, res.affectedRowNumbers);
      setStatusMsg(
        `Registered ${res.affectedRowNumbers.length} erroneous row numbers privately on the server (answer key remains hidden).`
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to register Excel key.');
    } finally {
      setBusy(false);
    }
  };

  const handleOverride = async () => {
    if (!pin || !overrideName.trim()) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const elapsedMs = getElapsedMs(activeRound.manualTimer);
      const res = await overrideChallengeWinner({
        pin,
        challenge: selected,
        participantName: overrideName.trim(),
        elapsedMs,
      });
      onOverrideWinner(selected, res.winner);
      setOverrideName('');
      setStatusMsg(`Recorded winner: ${res.winner.participantName}`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Override failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    if (!pin) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      await onResetChallenge(selected, pin);
      setRevealedKey(null);
      setStatusMsg(`Reset ${selected.toUpperCase()} challenge state and winner lock.`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Reset failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleImportParticipantsExcel = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !pin) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      const wb = XLSX.read(buf, { type: 'array' });
      const sheetName = wb.SheetNames[0];
      if (!sheetName) throw new Error('Excel file has no sheets.');
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[sheetName], {
        defval: '',
      });
      if (rows.length === 0) throw new Error('Excel sheet is empty.');

      const keys = Object.keys(rows[0]);
      const findCol = (patterns: RegExp[]) =>
        keys.find((k) => patterns.some((re) => re.test(k.trim())));

      const nameCol = findCol([
        /^(participant\s*)?(full\s*)?(student\s*)?name$/i,
        /name/i,
      ]);
      const usnCol = findCol([
        /^usn$/i,
        /^password$/i,
        /usn/i,
        /seat\s*number/i,
        /roll/i,
      ]);

      if (!nameCol || !usnCol) {
        setPendingImport({
          filename: file.name,
          headers: keys,
          rows,
          nameCol: nameCol || keys[0] || '',
          usnCol: usnCol || keys[1] || keys[0] || '',
        });
        setStatusMsg(
          `Could not auto-detect both columns in ${file.name}. Please choose the Name and USN/Password columns below.`
        );
        return;
      }

      const entries = rows
        .map((r) => ({
          name: String(r[nameCol] ?? '').trim(),
          password: String(r[usnCol] ?? '').trim(),
        }))
        .filter((item) => item.name && item.password);

      if (entries.length === 0) {
        throw new Error('No valid Name + USN rows found in the Excel sheet.');
      }

      const res = await importParticipants(pin, entries);
      setParticipants(res.participants);
      setPendingImport(null);
      setStatusMsg(
        `Imported from ${file.name}: ${res.added} added, ${res.updated} updated (Total: ${res.participants.length}).`
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Excel import failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmPendingImport = async () => {
    if (!pendingImport || !pin) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const entries = pendingImport.rows
        .map((r) => ({
          name: String(r[pendingImport.nameCol] ?? '').trim(),
          password: String(r[pendingImport.usnCol] ?? '').trim(),
        }))
        .filter((item) => item.name && item.password);

      if (entries.length === 0) {
        throw new Error('No valid Name + USN rows found with the selected columns.');
      }

      const res = await importParticipants(pin, entries);
      setParticipants(res.participants);
      setStatusMsg(
        `Imported from ${pendingImport.filename}: ${res.added} added, ${res.updated} updated (Total: ${res.participants.length}).`
      );
      setPendingImport(null);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Excel import failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded border border-[#D9DEE5] bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between border-b border-[#D9DEE5] pb-4">
          <div className="flex items-center gap-2.5">
            <Shield className="h-5 w-5 text-[#0077C8]" />
            <h2 className="text-lg font-bold text-[#171717]">Facilitator Control Center</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1.5 text-neutral-500 hover:bg-[#F2F4F7] hover:text-[#171717] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {!pin ? (
          <form onSubmit={handleVerifyPin} className="mt-6 space-y-4">
            <div className="rounded border border-[#D9DEE5] bg-[#F2F4F7] p-4 text-sm text-neutral-700">
              <p className="flex items-center gap-2 font-bold text-[#171717]">
                <Lock className="h-4 w-4 text-[#F36F21]" />
                Enter Facilitator PIN
              </p>
              <p className="mt-1 text-xs text-neutral-600">
                Enter the facilitator PIN to manage rounds, unlock PDF passwords, reveal answer keys, and reset challenges.
              </p>
            </div>

            <div className="flex gap-3">
              <input
                type="password"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="Enter PIN..."
                autoFocus
                className="flex-1 rounded border border-[#D9DEE5] bg-white px-4 py-2.5 text-sm text-[#171717] focus:border-[#0077C8] focus:outline-none"
              />
              <button
                type="submit"
                disabled={busy || !pinInput.trim()}
                className="inline-flex items-center gap-2 rounded bg-[#0077C8] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0062A6] disabled:opacity-50 cursor-pointer"
              >
                <KeyRound className="h-4 w-4" />
                Unlock
              </button>
            </div>
            {pinError && <p className="text-xs font-medium text-rose-700">{pinError}</p>}
          </form>
        ) : (
          <div className="mt-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelected('pdf');
                    setRevealedKey(null);
                    setStatusMsg(null);
                  }}
                  className={`rounded px-4 py-2 text-sm font-semibold cursor-pointer ${
                    selected === 'pdf'
                      ? 'bg-[#0077C8] text-white'
                      : 'bg-[#F2F4F7] text-[#171717] hover:bg-neutral-200'
                  }`}
                >
                  PDF Mystery Scanner
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelected('excel');
                    setRevealedKey(null);
                    setStatusMsg(null);
                  }}
                  className={`rounded px-4 py-2 text-sm font-semibold cursor-pointer ${
                    selected === 'excel'
                      ? 'bg-[#0077C8] text-white'
                      : 'bg-[#F2F4F7] text-[#171717] hover:bg-neutral-200'
                  }`}
                >
                  Excel Data Detective
                </button>
              </div>

              <button
                type="button"
                onClick={onLockPin}
                className="inline-flex items-center gap-1.5 rounded border border-[#D9DEE5] bg-white px-3 py-1.5 text-xs font-semibold text-[#171717] hover:bg-[#F2F4F7] cursor-pointer"
              >
                <Unlock className="h-3.5 w-3.5 text-emerald-600" />
                Lock Panel
              </button>
            </div>

            {/* Timer & Round Controls */}
            <div className="rounded border border-[#D9DEE5] bg-[#F2F4F7] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-neutral-600">
                  Manual Round Controls
                </span>
                <span className="font-mono text-sm font-bold text-[#171717]">
                  {formatDuration(getElapsedMs(activeRound.manualTimer))} ({activeRound.manualTimer.status})
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {activeRound.manualTimer.status === 'idle' && (
                  <button
                    type="button"
                    onClick={() => onStartManual(selected)}
                    className="inline-flex items-center gap-1.5 rounded bg-[#0077C8] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0062A6] cursor-pointer"
                  >
                    <Play className="h-3.5 w-3.5" /> Start Round
                  </button>
                )}
                {activeRound.manualTimer.status === 'running' && (
                  <button
                    type="button"
                    onClick={() => onPauseManual(selected)}
                    className="inline-flex items-center gap-1.5 rounded bg-[#F36F21] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#D95E16] cursor-pointer"
                  >
                    <Pause className="h-3.5 w-3.5" /> Pause
                  </button>
                )}
                {activeRound.manualTimer.status === 'paused' && (
                  <button
                    type="button"
                    onClick={() => onResumeManual(selected)}
                    className="inline-flex items-center gap-1.5 rounded bg-[#0077C8] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0062A6] cursor-pointer"
                  >
                    <Play className="h-3.5 w-3.5" /> Resume
                  </button>
                )}
                {(activeRound.manualTimer.status === 'running' ||
                  activeRound.manualTimer.status === 'paused') && (
                  <button
                    type="button"
                    onClick={() => onEndManual(selected)}
                    className="inline-flex items-center gap-1.5 rounded border border-[#D9DEE5] bg-white px-3.5 py-2 text-xs font-semibold text-[#171717] hover:bg-neutral-100 cursor-pointer"
                  >
                    <Square className="h-3.5 w-3.5" /> End Manual Round
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onSelectChallenge(selected);
                    onClose();
                  }}
                  className="ml-auto rounded border border-[#D9DEE5] bg-white px-3.5 py-2 text-xs font-semibold text-[#0077C8] hover:bg-blue-50 cursor-pointer"
                >
                  Open Challenge View
                </button>
              </div>
            </div>

            {/* PDF Retry Permission Control */}
            {selected === 'pdf' && (
              <div className="rounded border border-[#D9DEE5] bg-[#F2F4F7] p-4 space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-[#171717]">
                  Participant Retry Permissions (Challenge 1)
                </div>
                <p className="text-xs text-neutral-600">
                  Contestants are limited to 1 submission. Grant an extra attempt to a participant below:
                </p>

                {pdfLeaderboard.length > 0 && (
                  <div className="space-y-1.5 max-h-36 overflow-y-auto">
                    {pdfLeaderboard.map((entry) => (
                      <div
                        key={entry.participantName}
                        className="flex items-center justify-between gap-2 rounded border border-[#D9DEE5] bg-white px-3 py-1.5 text-xs"
                      >
                        <div>
                          <span className="font-semibold text-[#171717]">
                            {entry.participantName}
                          </span>
                          <span className="ml-2 font-mono text-[#0077C8]">
                            {entry.points} pts ({entry.matchedCount}/7)
                          </span>
                        </div>
                        <button
                          type="button"
                          disabled={busy || entry.isWinner}
                          onClick={async () => {
                            if (!pin) return;
                            setBusy(true);
                            try {
                              const r = await allowPdfRetry(pin, entry.participantName);
                              setStatusMsg(
                                `Granted attempt #${r.maxAttempts} to ${r.participantName}.`
                              );
                            } catch (err) {
                              setStatusMsg(
                                err instanceof Error ? err.message : 'Failed to allow retry.'
                              );
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded bg-[#0077C8] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#0062A6] disabled:opacity-40 cursor-pointer"
                        >
                          <RefreshCw className="h-3 w-3" />
                          Allow Retry
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={retryName}
                    onChange={(e) => setRetryName(e.target.value)}
                    placeholder="Or type participant username..."
                    className="flex-1 rounded border border-[#D9DEE5] bg-white px-3 py-1.5 text-xs text-[#171717] focus:border-[#0077C8] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={busy || !retryName.trim()}
                    onClick={async () => {
                      if (!pin || !retryName.trim()) return;
                      setBusy(true);
                      try {
                        const r = await allowPdfRetry(pin, retryName.trim());
                        setStatusMsg(
                          `Granted attempt #${r.maxAttempts} to ${r.participantName}.`
                        );
                        setRetryName('');
                      } catch (err) {
                        setStatusMsg(
                          err instanceof Error ? err.message : 'Failed to allow retry.'
                        );
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded bg-[#F36F21] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#D95E16] disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Allow 2nd Attempt
                  </button>
                </div>
              </div>
            )}

            {/* Excel Challenge Availability Gate + Silent Key Pre-registration */}
            {selected === 'excel' && (
              <div className="space-y-3">
                <div className="rounded border border-[#D9DEE5] bg-[#F2F4F7] p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider text-[#171717]">
                      Challenge 2 Student Access
                    </div>
                    <p className="text-xs text-neutral-600 mt-0.5">
                      {excelUnlocked
                        ? 'Excel Data Detective is currently UNLOCKED for participants.'
                        : 'Excel Data Detective is currently LOCKED until you make it available.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      setStatusMsg(null);
                      try {
                        await onToggleExcelUnlocked(pin, !excelUnlocked);
                        setStatusMsg(
                          !excelUnlocked
                            ? 'Challenge 2 (Excel Data Detective) is now UNLOCKED for participants.'
                            : 'Challenge 2 (Excel Data Detective) is now LOCKED.'
                        );
                      } catch (err) {
                        setStatusMsg(
                          err instanceof Error ? err.message : 'Failed to update Challenge 2 lock.'
                        );
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className={`inline-flex items-center gap-1.5 rounded px-4 py-2 text-xs font-semibold text-white cursor-pointer ${
                      excelUnlocked
                        ? 'bg-[#F36F21] hover:bg-[#D95E16]'
                        : 'bg-[#0077C8] hover:bg-[#0062A6]'
                    }`}
                  >
                    {excelUnlocked ? (
                      <>
                        <Lock className="h-3.5 w-3.5" /> Lock Challenge 2
                      </>
                    ) : (
                      <>
                        <Unlock className="h-3.5 w-3.5" /> Make Challenge 2 Available
                      </>
                    )}
                  </button>
                </div>

                <div className="rounded border border-[#D9DEE5] bg-[#F2F4F7] p-4 space-y-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-[#171717]">
                    Pre-Load Excel Answer Key (Private)
                  </div>
                  <p className="text-xs text-neutral-600">
                    Upload <code className="font-mono text-[#0077C8]">Excel_Data_Detective_Student_Records.xlsx</code> before the manual round so student row submissions can be auto-validated on the server without revealing answers.
                  </p>
                  <label className="inline-flex items-center gap-2 rounded border border-[#0077C8] bg-white px-3.5 py-2 text-xs font-semibold text-[#0077C8] hover:bg-blue-50 cursor-pointer">
                    <FileSpreadsheet className="h-4 w-4" />
                    Register Workbook Key Privately
                    <input
                      type="file"
                      accept=".xlsx,.xls"
                      onChange={handlePreloadExcelKey}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
            )}

            {/* Winner override */}
            {!activeRound.winner && (
              <div className="rounded border border-[#D9DEE5] bg-[#F2F4F7] p-4 space-y-2.5">
                <div className="text-xs font-bold uppercase tracking-wider text-neutral-600">
                  Manual Winner Override
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={overrideName}
                    onChange={(e) => setOverrideName(e.target.value)}
                    placeholder="Participant name..."
                    className="flex-1 rounded border border-[#D9DEE5] bg-white px-3 py-2 text-xs text-[#171717] focus:border-[#0077C8] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={busy || !overrideName.trim()}
                    onClick={handleOverride}
                    className="inline-flex items-center gap-1.5 rounded bg-[#F36F21] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#D95E16] disabled:opacity-50 cursor-pointer"
                  >
                    <Award className="h-3.5 w-3.5" /> Record Winner
                  </button>
                </div>
              </div>
            )}

            {/* Participant Management (Edit Name & Password/USN) */}
            <div className="rounded border border-[#D9DEE5] bg-[#F2F4F7] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-[#171717] flex items-center gap-1.5">
                  <Users className="h-4 w-4 text-[#0077C8]" />
                  Manage Participants ({participants.length})
                </span>
                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 rounded border border-[#0077C8] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0077C8] hover:bg-blue-50 cursor-pointer">
                    <Upload className="h-3 w-3" />
                    Import Excel (.xlsx)
                    <input
                      type="file"
                      accept=".xlsx,.xls,.csv"
                      onChange={handleImportParticipantsExcel}
                      className="hidden"
                    />
                  </label>
                  {editingId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(null);
                        setEditName('');
                        setEditPassword('');
                      }}
                      className="text-xs font-medium text-neutral-600 hover:text-[#171717] cursor-pointer"
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>
              </div>

              {pendingImport && (
                <div className="rounded border border-[#F36F21]/50 bg-orange-50 p-3 space-y-2.5">
                  <div className="text-xs font-bold text-[#F36F21]">
                    Select Columns for {pendingImport.filename}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                        Name Column
                      </label>
                      <select
                        value={pendingImport.nameCol}
                        onChange={(e) =>
                          setPendingImport((p) => (p ? { ...p, nameCol: e.target.value } : p))
                        }
                        className="w-full rounded border border-[#D9DEE5] bg-white px-2.5 py-1.5 text-xs text-[#171717]"
                      >
                        {pendingImport.headers.map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                        USN / Password Column
                      </label>
                      <select
                        value={pendingImport.usnCol}
                        onChange={(e) =>
                          setPendingImport((p) => (p ? { ...p, usnCol: e.target.value } : p))
                        }
                        className="w-full rounded border border-[#D9DEE5] bg-white px-2.5 py-1.5 text-xs text-[#171717]"
                      >
                        {pendingImport.headers.map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleConfirmPendingImport}
                      className="rounded bg-[#0077C8] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0062A6] cursor-pointer"
                    >
                      Confirm &amp; Import
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingImport(null)}
                      className="rounded border border-[#D9DEE5] bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  placeholder="Participant Name"
                  className="flex-1 min-w-[140px] rounded border border-[#D9DEE5] bg-white px-3 py-1.5 text-xs text-[#171717] focus:border-[#0077C8] focus:outline-none"
                />
                <input
                  type="text"
                  value={editPassword}
                  onChange={(e) => setEditPassword(e.target.value)}
                  placeholder="Password / USN (e.g., 4JK23CS014)"
                  className="flex-1 min-w-[150px] rounded border border-[#D9DEE5] bg-white px-3 py-1.5 text-xs font-mono text-[#171717] focus:border-[#0077C8] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={busy || !editName.trim() || !editPassword.trim()}
                  onClick={async () => {
                    if (!pin) return;
                    setBusy(true);
                    setStatusMsg(null);
                    try {
                      const res = await upsertParticipant(pin, {
                        id: editingId ?? undefined,
                        name: editName.trim(),
                        password: editPassword.trim(),
                      });
                      setParticipants(res.participants);
                      setStatusMsg(
                        editingId
                          ? `Updated participant: ${res.participant.displayName}`
                          : `Added participant: ${res.participant.displayName}`
                      );
                      setEditingId(null);
                      setEditName('');
                      setEditPassword('');
                      if (selected === 'pdf') {
                        fetchPdfLeaderboard()
                          .then((d) => setPdfLeaderboard(d.leaderboard))
                          .catch(() => {});
                      }
                    } catch (err) {
                      setStatusMsg(err instanceof Error ? err.message : 'Save failed.');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded bg-[#0077C8] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#0062A6] disabled:opacity-50 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {editingId ? 'Save Changes' : 'Add'}
                </button>
              </div>

              {participants.length > 0 && (
                <div className="space-y-1.5 max-h-36 overflow-y-auto">
                  {participants.map((pt) => (
                    <div
                      key={pt.id}
                      className="flex items-center justify-between gap-2 rounded border border-[#D9DEE5] bg-white px-3 py-1.5 text-xs"
                    >
                      <div>
                        <span className="font-semibold text-[#171717]">{pt.name}</span>
                        <span className="ml-2 font-mono text-[#0077C8]">{pt.password}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(pt.id);
                            setEditName(pt.name);
                            setEditPassword(pt.password);
                          }}
                          title="Edit Name & Password"
                          className="inline-flex items-center gap-1 rounded border border-[#D9DEE5] bg-[#F2F4F7] px-2 py-1 text-[11px] font-medium text-[#171717] hover:bg-neutral-200 cursor-pointer"
                        >
                          <Pencil className="h-3 w-3" /> Edit
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            if (!pin) return;
                            setBusy(true);
                            try {
                              const res = await deleteParticipant(pin, pt.id);
                              setParticipants(res.participants);
                            } finally {
                              setBusy(false);
                            }
                          }}
                          title="Remove"
                          className="inline-flex items-center rounded border border-rose-200 bg-rose-50 p-1 text-rose-700 hover:bg-rose-100 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Answer key reveal & reset */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#D9DEE5]">
              <button
                type="button"
                disabled={!isManualFinished}
                onClick={handleRevealKey}
                title={
                  isManualFinished
                    ? 'Reveal answer key'
                    : 'Complete or end the manual round before revealing the answer key'
                }
                className="inline-flex items-center gap-1.5 rounded border border-[#D9DEE5] bg-[#F2F4F7] px-4 py-2 text-xs font-semibold text-[#171717] hover:bg-neutral-200 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <Eye className="h-4 w-4" />
                {isManualFinished ? 'Reveal Answer Key' : 'Reveal Key (Finish Manual Round First)'}
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 rounded border border-rose-300 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
                Reset {selected.toUpperCase()} Challenge
              </button>
            </div>

            {statusMsg && (
              <div className="rounded border border-[#0077C8]/30 bg-blue-50 px-4 py-2.5 text-xs font-medium text-[#0077C8]">
                {statusMsg}
              </div>
            )}

            {revealedKey && (
              <div className="rounded border border-[#F36F21]/50 bg-orange-50 p-4 space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-[#F36F21]">
                  Private Answer Key ({revealedKey.length} items)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {revealedKey.length > 0 ? (
                    revealedKey.map((item) => (
                      <span
                        key={String(item)}
                        className="rounded border border-[#D9DEE5] bg-white px-2.5 py-1 font-mono text-xs font-semibold text-[#171717]"
                      >
                        {String(item)}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-neutral-600">
                      No Excel answer key registered yet. Upload the workbook in Stage 2 or Facilitator Panel.
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
