import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ChallengeId,
  ChallengeRoundState,
  ExcelAutomationResult,
  PdfAutomationResult,
  PresentationStage,
  SubmissionAttempt,
  WinnerRecord,
} from '../types/arena';
import {
  createInitialTimerState,
  finishTimer,
  getNow,
  pauseTimer,
  resetTimer,
  resumeTimer,
  startTimer,
} from '../engines/timer';
import { fetchServerChallengeState, resetServerChallenge, setExcelAvailability } from '../services/api';

const STORAGE_KEY = 'rpa_challenge_arena_state_v1';

export interface ArenaPersistedState {
  pdf: ChallengeRoundState;
  excel: ChallengeRoundState;
  excelUnlocked: boolean;
}

function createInitialRoundState(): ChallengeRoundState {
  return {
    manualTimer: createInitialTimerState(),
    automationTimer: createInitialTimerState(),
    winner: null,
    attempts: [],
    manualEndedManually: false,
    presentationStage: 'ready',
    pdfResult: null,
    excelResult: null,
  };
}

function loadInitialState(): ArenaPersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ArenaPersistedState;
      if (parsed?.pdf && parsed?.excel) {
        // If page was reloaded while a timer was running, rebase startedAtPerf to now
        // so performance.now() delta remains accurate without jumping.
        const now = getNow();
        const rebaseTimer = (t: ChallengeRoundState['manualTimer']) => {
          if (t.status === 'running') {
            return { ...t, startedAtPerf: now };
          }
          return t;
        };
        return {
          pdf: {
            ...createInitialRoundState(),
            ...parsed.pdf,
            manualTimer: rebaseTimer(parsed.pdf.manualTimer),
            automationTimer: rebaseTimer(parsed.pdf.automationTimer),
          },
          excel: {
            ...createInitialRoundState(),
            ...parsed.excel,
            manualTimer: rebaseTimer(parsed.excel.manualTimer),
            automationTimer: rebaseTimer(parsed.excel.automationTimer),
          },
          excelUnlocked: Boolean(parsed.excelUnlocked),
        };
      }
    }
  } catch {
    // Ignore corrupt localStorage
  }
  return {
    pdf: createInitialRoundState(),
    excel: createInitialRoundState(),
    excelUnlocked: false,
  };
}

export function useArenaState() {
  const [state, setState] = useState<ArenaPersistedState>(loadInitialState);
  const lastExcelToggleAtRef = useRef<number>(0);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors
    }
  }, [state]);

  // Sync winner locks & Challenge 2 availability from local server on mount and every 5s
  useEffect(() => {
    let active = true;
    const syncState = () => {
      const requestStartedAt = Date.now();
      fetchServerChallengeState()
        .then((srv) => {
          if (!active) return;
          setState((prev) => {
            const ignoreRemoteLock = lastExcelToggleAtRef.current > requestStartedAt - 6000;
            return {
              ...prev,
              pdf: {
                ...prev.pdf,
                winner: srv.pdf.winner ?? prev.pdf.winner,
              },
              excel: {
                ...prev.excel,
                winner: srv.excel.winner ?? prev.excel.winner,
              },
              excelUnlocked: ignoreRemoteLock ? prev.excelUnlocked : srv.excel.unlocked,
            };
          });
        })
        .catch(() => {
          // Server might not be reachable in static-only test mode
        });
    };
    syncState();
    const id = setInterval(syncState, 5000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, []);

  const updateRound = useCallback(
    (id: ChallengeId, updater: (prev: ChallengeRoundState) => ChallengeRoundState) => {
      setState((prev) => ({
        ...prev,
        [id]: updater(prev[id]),
      }));
    },
    []
  );

  // Manual timer controls
  const startManual = useCallback(
    (id: ChallengeId) => {
      updateRound(id, (r) => ({
        ...r,
        manualTimer: startTimer(r.manualTimer),
        presentationStage: r.presentationStage === 'ready' ? 'manual_active' : r.presentationStage,
      }));
    },
    [updateRound]
  );

  const pauseManual = useCallback(
    (id: ChallengeId) => {
      updateRound(id, (r) => ({
        ...r,
        manualTimer: pauseTimer(r.manualTimer),
      }));
    },
    [updateRound]
  );

  const resumeManual = useCallback(
    (id: ChallengeId) => {
      updateRound(id, (r) => ({
        ...r,
        manualTimer: resumeTimer(r.manualTimer),
      }));
    },
    [updateRound]
  );

  const endManualRound = useCallback(
    (id: ChallengeId) => {
      updateRound(id, (r) => ({
        ...r,
        manualTimer: finishTimer(r.manualTimer),
        manualEndedManually: true,
        presentationStage: 'manual_recorded',
      }));
    },
    [updateRound]
  );

  const recordSubmissionAttempt = useCallback(
    (id: ChallengeId, attempt: SubmissionAttempt, winner?: WinnerRecord) => {
      updateRound(id, (r) => {
        const nextWinner = r.winner ?? winner ?? null;
        const shouldStopTimer = Boolean(winner && !r.winner);
        return {
          ...r,
          attempts: [attempt, ...r.attempts],
          winner: nextWinner,
          manualTimer: shouldStopTimer ? finishTimer(r.manualTimer) : r.manualTimer,
          presentationStage: shouldStopTimer ? 'winner_announced' : r.presentationStage,
        };
      });
    },
    [updateRound]
  );

  // Automation timer & result controls (completely independent of manualTimer)
  const startAutomation = useCallback(
    (id: ChallengeId) => {
      updateRound(id, (r) => ({
        ...r,
        automationTimer: startTimer(resetTimer()),
        presentationStage: 'automation_running',
      }));
    },
    [updateRound]
  );

  const finishPdfAutomation = useCallback(
    (result: PdfAutomationResult) => {
      updateRound('pdf', (r) => ({
        ...r,
        automationTimer: {
          status: 'finished',
          accumulatedMs: result.durationMs,
          startedAtPerf: null,
          finalDurationMs: result.durationMs,
        },
        pdfResult: result,
        presentationStage: 'automation_completed',
      }));
    },
    [updateRound]
  );

  const finishExcelAutomation = useCallback(
    (result: ExcelAutomationResult) => {
      updateRound('excel', (r) => ({
        ...r,
        automationTimer: {
          status: 'finished',
          accumulatedMs: result.durationMs,
          startedAtPerf: null,
          finalDurationMs: result.durationMs,
        },
        excelResult: result,
        presentationStage: 'automation_completed',
      }));
    },
    [updateRound]
  );

  const failAutomation = useCallback(
    (id: ChallengeId) => {
      updateRound(id, (r) => ({
        ...r,
        automationTimer: finishTimer(r.automationTimer),
      }));
    },
    [updateRound]
  );

  const setPresentationStage = useCallback(
    (id: ChallengeId, stage: PresentationStage) => {
      updateRound(id, (r) => ({
        ...r,
        presentationStage: stage,
      }));
    },
    [updateRound]
  );

  const resetChallenge = useCallback(
    async (id: ChallengeId, pin: string) => {
      await resetServerChallenge(pin, id);
      setState((prev) => ({
        ...prev,
        [id]: createInitialRoundState(),
      }));
    },
    []
  );

  const toggleExcelUnlocked = useCallback(
    async (pin: string, unlocked: boolean) => {
      lastExcelToggleAtRef.current = Date.now();
      setState((prev) => ({
        ...prev,
        excelUnlocked: unlocked,
      }));
      const res = await setExcelAvailability(pin, unlocked);
      lastExcelToggleAtRef.current = Date.now();
      setState((prev) => ({
        ...prev,
        excelUnlocked: res.unlocked,
      }));
    },
    []
  );

  return {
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
  };
}
