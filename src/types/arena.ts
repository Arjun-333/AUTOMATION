export type ChallengeId = 'pdf' | 'excel';

export type TimerStatus = 'idle' | 'running' | 'paused' | 'finished';

export interface TimerState {
  status: TimerStatus;
  /** Accumulated elapsed milliseconds from completed intervals before current run */
  accumulatedMs: number;
  /** performance.now() timestamp when current running interval started, or null */
  startedAtPerf: number | null;
  /** Final frozen duration in milliseconds when status === 'finished' */
  finalDurationMs: number | null;
}

export interface WinnerRecord {
  participantName: string;
  challengeId: ChallengeId;
  challengeName: string;
  submissionTimestamp: string;
  completionDurationMs: number;
  correctnessStatus: 'verified_winner' | 'facilitator_override';
  submittedAnswers?: string[] | number[];
}

export interface SubmissionAttempt {
  id: string;
  participantName: string;
  timestamp: string;
  elapsedMs: number;
  correct: boolean;
  isWinner: boolean;
  submittedCount: number;
}

export interface PdfScanResultRow {
  filename: string;
  extractionStatus: 'Success' | 'Failed';
  containsDigits: boolean;
  passwordProtected: boolean;
  errorDetails: string;
  extractedTextLength?: number;
}

export interface PdfAutomationProgress {
  totalDiscovered: number;
  processed: number;
  remaining: number;
  currentFilename: string;
  successfulExtractions: number;
  passwordProtectedProcessed: number;
  matchingCount: number;
  errorCount: number;
  operationMessage: string;
}

export interface PdfAutomationResult {
  totalDiscovered: number;
  processed: number;
  successfulExtractions: number;
  passwordProtectedProcessed: number;
  matchingFiles: string[];
  errorCount: number;
  rows: PdfScanResultRow[];
  durationMs: number;
  completedAt: string;
}

export type ErrorDifficulty = 'Easy' | 'Medium' | 'Hard';

export interface ExcelErrorDetail {
  rowNumber: number;
  usn: string;
  studentName: string;
  affectedColumn: string;
  errorDescription: string;
  difficulty: ErrorDifficulty;
}

export interface ExcelProcessingLogEntry {
  timestamp: string;
  activity: string;
  result: string;
  errors: string;
}

export interface ExcelAutomationProgress {
  totalRecords: number;
  processedRecords: number;
  remainingRecords: number;
  currentStudent: string;
  totalErrorInstances: number;
  affectedRecords: number;
  easyErrors: number;
  mediumErrors: number;
  hardErrors: number;
  operationMessage: string;
}

export interface ExcelAutomationResult {
  totalRecordsProcessed: number;
  totalErrorInstances: number;
  affectedRecords: number;
  affectedRowNumbers: number[];
  easyErrorCount: number;
  mediumErrorCount: number;
  hardErrorCount: number;
  durationMs: number;
  errorDetails: ExcelErrorDetail[];
  processingLog: ExcelProcessingLogEntry[];
  reportBuffer?: Uint8Array;
  completedAt: string;
}

export type PresentationStage =
  | 'ready'
  | 'manual_active'
  | 'winner_announced'
  | 'manual_recorded'
  | 'facilitator_explain'
  | 'automation_upload'
  | 'automation_running'
  | 'automation_completed'
  | 'comparison';

export interface ChallengeRoundState {
  manualTimer: TimerState;
  automationTimer: TimerState;
  winner: WinnerRecord | null;
  attempts: SubmissionAttempt[];
  manualEndedManually: boolean;
  presentationStage: PresentationStage;
  pdfResult: PdfAutomationResult | null;
  excelResult: ExcelAutomationResult | null;
}
