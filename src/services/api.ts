import type { ChallengeId, WinnerRecord } from '../types/arena';

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed with status ${res.status}`);
  }
  return data as T;
}

export interface LoginResponse {
  role: 'admin' | 'competitor';
  username: string;
  adminToken?: string;
}

export async function loginUser(
  username: string,
  password: string
): Promise<LoginResponse> {
  return postJson<LoginResponse>('/api/auth/login', { username, password });
}

export async function fetchServerChallengeState(): Promise<{
  pdf: { hasWinner: boolean; winner: WinnerRecord | null };
  excel: {
    hasWinner: boolean;
    winner: WinnerRecord | null;
    unlocked: boolean;
    hasRegisteredKey: boolean;
    expectedErrorCount: number;
  };
}> {
  const res = await fetch('/api/challenge/state');
  if (!res.ok) {
    throw new Error('Failed to fetch challenge state from local server');
  }
  return res.json();
}

export async function verifyFacilitatorPin(pin: string): Promise<boolean> {
  const data = await postJson<{ valid: boolean }>('/api/facilitator/verify', { pin });
  return data.valid;
}

export async function fetchPdfPasswords(pin: string): Promise<Record<string, string>> {
  const data = await postJson<{ passwords: Record<string, string> }>(
    '/api/facilitator/pdf-passwords',
    { pin }
  );
  return data.passwords;
}

export async function setExcelAvailability(
  pin: string,
  unlocked: boolean
): Promise<{ ok: boolean; unlocked: boolean }> {
  return postJson('/api/facilitator/excel-availability', { pin, unlocked });
}

export async function revealPrivateAnswerKey(
  pin: string,
  challenge: ChallengeId
): Promise<(string | number)[]> {
  const data = await postJson<{ answerKey: (string | number)[] }>(
    '/api/facilitator/reveal-key',
    { pin, challenge }
  );
  return data.answerKey;
}

export interface PdfLeaderboardEntry {
  participantName: string;
  matchedCount: number;
  points: number;
  elapsedMs: number;
  timestamp: string;
  isWinner: boolean;
}

export interface PdfLeaderboardResponse {
  leaderboard: PdfLeaderboardEntry[];
  attemptsUsed: number;
  maxAttempts: number;
  canSubmit: boolean;
}

export async function fetchPdfLeaderboard(
  username?: string
): Promise<PdfLeaderboardResponse> {
  const qs = username ? `?username=${encodeURIComponent(username)}` : '';
  const res = await fetch(`/api/challenge/pdf/leaderboard${qs}`);
  if (!res.ok) {
    throw new Error('Failed to fetch leaderboard');
  }
  return res.json();
}

export interface ParticipantRecord {
  id: string;
  name: string;
  password: string;
  displayName: string;
  lastLoginAt: string;
}

export async function fetchParticipants(pin: string): Promise<ParticipantRecord[]> {
  const data = await postJson<{ participants: ParticipantRecord[] }>(
    '/api/facilitator/participants/list',
    { pin }
  );
  return data.participants;
}

export async function upsertParticipant(
  pin: string,
  payload: { id?: string; name: string; password: string }
): Promise<{ ok: boolean; participant: ParticipantRecord; participants: ParticipantRecord[] }> {
  return postJson('/api/facilitator/participants/upsert', { pin, ...payload });
}

export async function deleteParticipant(
  pin: string,
  id: string
): Promise<{ ok: boolean; participants: ParticipantRecord[] }> {
  return postJson('/api/facilitator/participants/delete', { pin, id });
}

export async function importParticipants(
  pin: string,
  entries: { name: string; password: string }[]
): Promise<{
  ok: boolean;
  added: number;
  updated: number;
  participants: ParticipantRecord[];
}> {
  return postJson('/api/facilitator/participants/import', { pin, entries });
}

export async function fetchExcelLeaderboard(): Promise<{
  leaderboard: PdfLeaderboardEntry[];
  expectedCount: number;
}> {
  const res = await fetch('/api/challenge/excel/leaderboard');
  if (!res.ok) {
    throw new Error('Failed to fetch Excel leaderboard');
  }
  return res.json();
}

export async function finalizeExcelChallenge(): Promise<{
  finalized: boolean;
  winner: WinnerRecord | null;
  leaderboard: PdfLeaderboardEntry[];
}> {
  return postJson('/api/challenge/excel/finalize', {});
}

export async function allowPdfRetry(
  pin: string,
  participantName: string
): Promise<{ ok: boolean; participantName: string; maxAttempts: number }> {
  return postJson('/api/facilitator/pdf-allow-retry', { pin, participantName });
}

export interface SubmitResponse {
  correct: boolean;
  isWinner: boolean;
  winnerLocked: boolean;
  winner?: WinnerRecord;
  points?: number;
  matchedCount?: number;
  attemptsUsed?: number;
  maxAttempts?: number;
  leaderboard?: PdfLeaderboardEntry[];
  message: string;
}

export async function submitPdfAnswers(payload: {
  participantName: string;
  filenames: string[];
  elapsedMs: number;
}): Promise<SubmitResponse> {
  return postJson<SubmitResponse>('/api/challenge/pdf/submit', {
    ...payload,
    submissionTimestamp: new Date().toISOString(),
  });
}

export async function registerExcelAnswerKey(
  pin: string,
  erroneousRows: number[]
): Promise<{ ok: boolean; count: number }> {
  return postJson('/api/challenge/excel/register-key', { pin, erroneousRows });
}

export async function submitExcelAnswers(payload: {
  participantName: string;
  rows: number[];
  elapsedMs: number;
}): Promise<SubmitResponse> {
  return postJson<SubmitResponse>('/api/challenge/excel/submit', {
    ...payload,
    submissionTimestamp: new Date().toISOString(),
  });
}

export async function overrideChallengeWinner(payload: {
  pin: string;
  challenge: ChallengeId;
  participantName: string;
  elapsedMs: number;
  submittedAnswers?: string[] | number[];
}): Promise<{ ok: boolean; winner: WinnerRecord }> {
  return postJson('/api/challenge/override-winner', payload);
}

export async function resetServerChallenge(
  pin: string,
  challenge: ChallengeId | 'all'
): Promise<void> {
  await postJson('/api/challenge/reset', { pin, challenge });
}

export async function downloadChallengeAsset(
  url: string,
  filename: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(url, { method: 'HEAD' });
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || contentType.includes('text/html')) {
      return {
        ok: false,
        error: `File "${filename}" is not yet hosted in public/challenges/. Place ${filename} inside public/challenges/ and redeploy.`,
      };
    }
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: `Unable to download ${filename}. Ensure it is placed in public/challenges/.`,
    };
  }
}
