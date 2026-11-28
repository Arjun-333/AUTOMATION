import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const FACILITATOR_PIN = process.env.FACILITATOR_PIN || '2026';
const ADMIN_USERNAME = process.env.ADMIN_USERNAME || 'ARJUN_SDC';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'ADMIN@123';

function loadInitialParticipants() {
  try {
    const seedPath = path.join(__dirname, 'participants-seed.json');
    if (fs.existsSync(seedPath)) {
      const parsed = JSON.parse(fs.readFileSync(seedPath, 'utf-8'));
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore seed errors
  }
  return [];
}

app.use(express.json({ limit: '2mb' }));

// Private answer keys & password mapping kept strictly on the server
const PDF_ANSWER_KEY = [
  'File_04.pdf',
  'File_13.pdf',
  'File_22.pdf',
  'File_35.pdf',
  'File_48.pdf',
  'File_56.pdf',
  'File_63.pdf',
];

const PDF_PASSWORD_MAP = {
  'File_08.pdf': '36',
  'File_17.pdf': '25',
  'File_29.pdf': '28',
  'File_44.pdf': '41',
  'File_56.pdf': '36',
};

// In-memory round state (note: in serverless environments, localStorage on the presenter's
// browser also preserves winner locks and results across cold starts).
const STATE_KEY = 'rpa_arena_state_v1';

function getRedisConfig() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ''), token } : null;
}

function createDefaultState() {
  return {
    pdf: {
      winner: null,
      answerKey: PDF_ANSWER_KEY,
      leaderboard: [],
      attemptCounts: {},
      maxAttempts: {},
    },
    excel: {
      winner: null,
      answerKeyRows: null,
      unlocked: false,
      leaderboard: [],
    },
    participants: loadInitialParticipants(),
  };
}

let memoryState = createDefaultState();

async function getArenaState() {
  const redis = getRedisConfig();
  if (!redis) return memoryState;
  try {
    const res = await fetch(`${redis.url}/get/${encodeURIComponent(STATE_KEY)}`, {
      headers: { Authorization: `Bearer ${redis.token}` },
      cache: 'no-store',
    });
    if (!res.ok) return memoryState;
    const data = await res.json();
    if (!data?.result) {
      await saveArenaState(memoryState);
      return memoryState;
    }
    let parsed = JSON.parse(data.result);
    if (typeof parsed === 'string') {
      parsed = JSON.parse(parsed);
    }
    if (parsed && parsed.pdf && parsed.excel) {
      // Merge any newly added seed participants into existing persisted state
      const seedList = loadInitialParticipants();
      const existingList = Array.isArray(parsed.participants) ? parsed.participants : [];
      const seenUsns = new Set(existingList.map((pt) => String(pt.password || '').toUpperCase()));
      for (const s of seedList) {
        if (!seenUsns.has(String(s.password || '').toUpperCase())) {
          existingList.push(s);
          seenUsns.add(String(s.password || '').toUpperCase());
        }
      }
      parsed.participants = existingList;
      memoryState = parsed;
      return parsed;
    }
  } catch {
    // Fallback to memoryState if Redis is temporarily unreachable
  }
  return memoryState;
}

async function saveArenaState(state) {
  memoryState = state;
  const redis = getRedisConfig();
  if (!redis) return;
  try {
    await fetch(redis.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${redis.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(['SET', STATE_KEY, JSON.stringify(state)]),
    });
  } catch {
    // ignore transient Redis write error
  }
}

function normalizePdfFilename(name) {
  const base = String(name || '').trim().split(/[/\\]/).pop() || '';
  if (/^\d{1,2}$/.test(base)) {
    return `file_${base.padStart(2, '0')}.pdf`;
  }
  const fileMatch = /^file_(\d{1,2})(?:\.pdf)?$/i.exec(base);
  if (fileMatch) {
    return `file_${fileMatch[1].padStart(2, '0')}.pdf`;
  }
  return base.toLowerCase();
}

function isValidPin(pin) {
  return String(pin || '').trim() === FACILITATOR_PIN;
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'rpa-challenge-arena',
    redisConfigured: Boolean(getRedisConfig()),
  });
});

const COMPETITOR_USN_REGEX = /^[1-4][A-Za-z]{2}\d{2}[A-Za-z]{2,3}\d{3}$/;

app.post('/api/auth/login', async (req, res) => {
  const roundState = await getArenaState();
  const { username, password } = req.body || {};
  const u = String(username || '').trim();
  const p = String(password || '').trim();

  if (!u || !p) {
    return res.status(400).json({ error: 'Name and USN (or admin password) are required.' });
  }

  if (u === ADMIN_USERNAME) {
    if (p !== ADMIN_PASSWORD) {
      return res.status(401).json({ error: 'Incorrect admin password.' });
    }
    return res.json({
      role: 'admin',
      username: u,
      adminToken: FACILITATOR_PIN,
    });
  }

  const normalizedName = u.replace(/\s+/g, ' ');
  const normalizedUsn = p.toUpperCase();
  const existing = roundState.participants.find(
    (pt) => pt.password.toUpperCase() === normalizedUsn
  );

  if (!existing && (!COMPETITOR_USN_REGEX.test(p) || p === ADMIN_PASSWORD)) {
    return res.status(400).json({
      error: 'Participants must enter a valid USN as the password (e.g., 4JK23CS014).',
    });
  }

  let displayName;
  if (existing) {
    // Keep canonical registered name if case-insensitive match, or update if changed
    if (existing.name.toLowerCase() !== normalizedName.toLowerCase()) {
      existing.name = normalizedName;
      existing.displayName = `${normalizedName} (${normalizedUsn})`;
    }
    existing.lastLoginAt = new Date().toISOString();
    displayName = existing.displayName;
  } else {
    displayName = `${normalizedName} (${normalizedUsn})`;
    roundState.participants.push({
      id: `p-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: normalizedName,
      password: normalizedUsn,
      displayName,
      lastLoginAt: new Date().toISOString(),
    });
  }

  await saveArenaState(roundState);

  return res.json({
    role: 'competitor',
    username: displayName,
  });
});

app.post('/api/facilitator/participants/list', async (req, res) => {
  const { pin } = req.body || {};
  if (!isValidPin(pin)) {
    return res.status(403).json({ error: 'Invalid facilitator PIN' });
  }
  const roundState = await getArenaState();
  res.json({ participants: roundState.participants });
});

app.post('/api/facilitator/participants/upsert', async (req, res) => {
  const { pin, id, name, password } = req.body || {};
  if (!isValidPin(pin)) {
    return res.status(403).json({ error: 'Invalid facilitator PIN' });
  }
  const roundState = await getArenaState();
  const cleanName = String(name || '').trim();
  const cleanPwd = String(password || '').trim().toUpperCase();
  if (!cleanName || !cleanPwd) {
    return res.status(400).json({ error: 'Participant name and password (USN) are required.' });
  }
  if (cleanPwd === ADMIN_PASSWORD) {
    return res.status(400).json({ error: 'Participant password cannot be the admin password.' });
  }

  const newDisplayName = `${cleanName} (${cleanPwd})`;
  if (id) {
    const target = roundState.participants.find((pt) => pt.id === id);
    if (!target) {
      return res.status(404).json({ error: 'Participant not found.' });
    }
    const oldDisplay = target.displayName;
    target.name = cleanName;
    target.password = cleanPwd;
    target.displayName = newDisplayName;

    // Sync renamed displayName on leaderboard and attempt maps
    const oldKey = oldDisplay.toLowerCase();
    const newKey = newDisplayName.toLowerCase();
    if (oldKey !== newKey) {
      if (roundState.pdf.attemptCounts[oldKey] !== undefined) {
        roundState.pdf.attemptCounts[newKey] = roundState.pdf.attemptCounts[oldKey];
        delete roundState.pdf.attemptCounts[oldKey];
      }
      if (roundState.pdf.maxAttempts[oldKey] !== undefined) {
        roundState.pdf.maxAttempts[newKey] = roundState.pdf.maxAttempts[oldKey];
        delete roundState.pdf.maxAttempts[oldKey];
      }
      for (const entry of roundState.pdf.leaderboard) {
        if (entry.participantName.toLowerCase() === oldKey) {
          entry.participantName = newDisplayName;
        }
      }
      if (
        roundState.pdf.winner &&
        roundState.pdf.winner.participantName.toLowerCase() === oldKey
      ) {
        roundState.pdf.winner.participantName = newDisplayName;
      }
    }
    await saveArenaState(roundState);
    return res.json({ ok: true, participant: target, participants: roundState.participants });
  }

  const created = {
    id: `p-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    password: cleanPwd,
    displayName: newDisplayName,
    lastLoginAt: new Date().toISOString(),
  };
  roundState.participants.push(created);
  await saveArenaState(roundState);
  res.json({ ok: true, participant: created, participants: roundState.participants });
});

app.post('/api/facilitator/participants/delete', async (req, res) => {
  const { pin, id } = req.body || {};
  if (!isValidPin(pin)) {
    return res.status(403).json({ error: 'Invalid facilitator PIN' });
  }
  const roundState = await getArenaState();
  roundState.participants = roundState.participants.filter((pt) => pt.id !== id);
  await saveArenaState(roundState);
  res.json({ ok: true, participants: roundState.participants });
});

app.post('/api/facilitator/participants/import', async (req, res) => {
  const { pin, entries } = req.body || {};
  if (!isValidPin(pin)) {
    return res.status(403).json({ error: 'Invalid facilitator PIN' });
  }
  if (!Array.isArray(entries)) {
    return res.status(400).json({ error: 'entries must be an array' });
  }
  const roundState = await getArenaState();

  let added = 0;
  let updated = 0;
  for (const item of entries) {
    const cleanName = String(item?.name || '').trim();
    const cleanPwd = String(item?.password || '').trim().toUpperCase();
    if (!cleanName || !cleanPwd || cleanPwd === ADMIN_PASSWORD) continue;

    const displayName = `${cleanName} (${cleanPwd})`;
    const existing = roundState.participants.find(
      (pt) => pt.password.toUpperCase() === cleanPwd
    );
    if (existing) {
      existing.name = cleanName;
      existing.displayName = displayName;
      updated++;
    } else {
      roundState.participants.push({
        id: `p-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: cleanName,
        password: cleanPwd,
        displayName,
        lastLoginAt: new Date().toISOString(),
      });
      added++;
    }
  }

  await saveArenaState(roundState);

  res.json({
    ok: true,
    added,
    updated,
    participants: roundState.participants,
  });
});

app.get('/api/challenge/state', async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  const roundState = await getArenaState();
  res.json({
    pdf: {
      hasWinner: Boolean(roundState.pdf.winner),
      winner: roundState.pdf.winner,
      leaderboard: getSortedPdfLeaderboard(roundState),
    },
    excel: {
      hasWinner: Boolean(roundState.excel.winner),
      winner: roundState.excel.winner,
      unlocked: Boolean(roundState.excel.unlocked),
      hasRegisteredKey: Array.isArray(roundState.excel.answerKeyRows),
      expectedErrorCount: Array.isArray(roundState.excel.answerKeyRows)
        ? roundState.excel.answerKeyRows.length
        : 30,
    },
  });
});

function getSortedPdfLeaderboard(roundState) {
  return [...roundState.pdf.leaderboard].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    return a.timestamp.localeCompare(b.timestamp);
  });
}

function getSortedExcelLeaderboard(roundState) {
  return [...roundState.excel.leaderboard].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    return a.timestamp.localeCompare(b.timestamp);
  });
}

app.get('/api/challenge/excel/leaderboard', async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  const roundState = await getArenaState();
  res.json({
    leaderboard: getSortedExcelLeaderboard(roundState),
    expectedCount: Array.isArray(roundState.excel.answerKeyRows)
      ? roundState.excel.answerKeyRows.length
      : 30,
  });
});

app.get('/api/challenge/pdf/leaderboard', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  const roundState = await getArenaState();
  const username = String(req.query.username || '').trim().toLowerCase();
  const used = username ? roundState.pdf.attemptCounts[username] || 0 : 0;
  const max = username ? roundState.pdf.maxAttempts[username] || 1 : 1;
  res.json({
    leaderboard: getSortedPdfLeaderboard(roundState),
    attemptsUsed: used,
    maxAttempts: max,
    canSubmit: username ? used < max && !roundState.pdf.winner : !roundState.pdf.winner,
  });
});

app.post('/api/facilitator/pdf-allow-retry', async (req, res) => {
  const { pin, participantName } = req.body || {};
  if (!isValidPin(pin)) {
    return res.status(403).json({ error: 'Invalid facilitator PIN' });
  }
  const key = String(participantName || '').trim().toLowerCase();
  if (!key) {
    return res.status(400).json({ error: 'Participant name is required.' });
  }
  const roundState = await getArenaState();
  const currentUsed = roundState.pdf.attemptCounts[key] || 0;
  const currentMax = roundState.pdf.maxAttempts[key] || 1;
  roundState.pdf.maxAttempts[key] = Math.max(currentMax + 1, currentUsed + 1);
  await saveArenaState(roundState);
  res.json({
    ok: true,
    participantName: String(participantName).trim(),
    maxAttempts: roundState.pdf.maxAttempts[key],
  });
});

app.post('/api/facilitator/verify', (req, res) => {
  const { pin } = req.body || {};
  res.json({ valid: isValidPin(pin) });
});

app.post('/api/facilitator/pdf-passwords', (req, res) => {
  const { pin } = req.body || {};
  if (!isValidPin(pin)) {
    return res.status(403).json({ error: 'Invalid facilitator PIN' });
  }
  res.json({ passwords: PDF_PASSWORD_MAP });
});

app.post('/api/facilitator/excel-availability', async (req, res) => {
  const { pin, unlocked } = req.body || {};
  if (!isValidPin(pin)) {
    return res.status(403).json({ error: 'Invalid facilitator PIN' });
  }
  const roundState = await getArenaState();
  roundState.excel.unlocked = Boolean(unlocked);
  await saveArenaState(roundState);
  res.json({ ok: true, unlocked: roundState.excel.unlocked });
});

app.post('/api/facilitator/reveal-key', async (req, res) => {
  const { pin, challenge } = req.body || {};
  if (!isValidPin(pin)) {
    return res.status(403).json({ error: 'Invalid facilitator PIN' });
  }
  const roundState = await getArenaState();
  if (challenge === 'pdf') {
    return res.json({ answerKey: roundState.pdf.answerKey });
  }
  if (challenge === 'excel') {
    return res.json({ answerKey: roundState.excel.answerKeyRows || [] });
  }
  return res.status(400).json({ error: 'Unknown challenge' });
});

app.post('/api/challenge/pdf/submit', async (req, res) => {
  const { participantName, filenames, elapsedMs, submissionTimestamp } = req.body || {};
  const name = String(participantName || '').trim();
  if (!name) {
    return res.status(400).json({ error: 'Participant name is required.' });
  }
  const roundState = await getArenaState();

  if (roundState.pdf.winner) {
    return res.json({
      correct: false,
      isWinner: false,
      winnerLocked: true,
      winner: roundState.pdf.winner,
      message: `Winner already recorded: ${roundState.pdf.winner.participantName}`,
    });
  }

  const normUser = name.toLowerCase();
  const used = roundState.pdf.attemptCounts[normUser] || 0;
  const maxAllowed = roundState.pdf.maxAttempts[normUser] || 1;
  if (used >= maxAllowed) {
    return res.status(403).json({
      error:
        'You have already used your submission limit. Ask the Admin to grant a second attempt.',
    });
  }

  const submitted = Array.isArray(filenames) ? filenames : [];
  const normalizedUnique = Array.from(
    new Set(submitted.map(normalizePdfFilename).filter(Boolean))
  );
  const expectedSet = new Set(PDF_ANSWER_KEY.map(normalizePdfFilename));

  const matchedCount = normalizedUnique.filter((f) => expectedSet.has(f)).length;
  const points = matchedCount * 100;
  const isExactMatch =
    normalizedUnique.length === expectedSet.size && matchedCount === expectedSet.size;

  roundState.pdf.attemptCounts[normUser] = used + 1;
  const ts = submissionTimestamp || new Date().toISOString();

  // Upsert participant's latest/best entry on the leaderboard
  const existingIdx = roundState.pdf.leaderboard.findIndex(
    (entry) => entry.participantName.toLowerCase() === normUser
  );
  const entry = {
    participantName: name,
    matchedCount,
    points,
    elapsedMs: Number(elapsedMs) || 0,
    timestamp: ts,
    isWinner: isExactMatch,
  };
  if (existingIdx >= 0) {
    roundState.pdf.leaderboard[existingIdx] = entry;
  } else {
    roundState.pdf.leaderboard.push(entry);
  }

  if (!isExactMatch) {
    await saveArenaState(roundState);
    return res.json({
      correct: false,
      isWinner: false,
      winnerLocked: false,
      points,
      matchedCount,
      attemptsUsed: roundState.pdf.attemptCounts[normUser],
      maxAttempts: maxAllowed,
      leaderboard: getSortedPdfLeaderboard(roundState),
      message: `Submitted! Score: ${points} pts (${matchedCount}/7 matches). Timer continues!`,
    });
  }

  const winner = {
    participantName: name,
    challengeId: 'pdf',
    challengeName: 'PDF Mystery Scanner',
    submissionTimestamp: ts,
    completionDurationMs: Number(elapsedMs) || 0,
    correctnessStatus: 'verified_winner',
    submittedAnswers: normalizedUnique,
  };

  roundState.pdf.winner = winner;
  await saveArenaState(roundState);

  return res.json({
    correct: true,
    isWinner: true,
    winnerLocked: true,
    winner,
    points,
    matchedCount,
    attemptsUsed: roundState.pdf.attemptCounts[normUser],
    maxAttempts: maxAllowed,
    leaderboard: getSortedPdfLeaderboard(roundState),
    message: `WE HAVE A WINNER! ${name} (${points} pts)`,
  });
});

app.post('/api/challenge/excel/register-key', async (req, res) => {
  const { pin, erroneousRows } = req.body || {};
  if (!isValidPin(pin)) {
    return res.status(403).json({ error: 'Invalid facilitator PIN' });
  }
  if (!Array.isArray(erroneousRows)) {
    return res.status(400).json({ error: 'erroneousRows must be an array' });
  }
  const roundState = await getArenaState();
  const uniqueRows = Array.from(
    new Set(erroneousRows.map((r) => Number(r)).filter((n) => Number.isInteger(n) && n >= 2))
  ).sort((a, b) => a - b);

  roundState.excel.answerKeyRows = uniqueRows;
  await saveArenaState(roundState);
  res.json({ ok: true, count: uniqueRows.length });
});

app.post('/api/challenge/excel/submit', async (req, res) => {
  const { participantName, rows, elapsedMs, submissionTimestamp } = req.body || {};
  const name = String(participantName || '').trim();
  if (!name) {
    return res.status(400).json({ error: 'Participant name is required.' });
  }
  const roundState = await getArenaState();

  if (roundState.excel.winner) {
    return res.json({
      correct: false,
      isWinner: false,
      winnerLocked: true,
      winner: roundState.excel.winner,
      message: `Winner already recorded: ${roundState.excel.winner.participantName}`,
    });
  }

  if (!Array.isArray(roundState.excel.answerKeyRows) || roundState.excel.answerKeyRows.length === 0) {
    return res.status(409).json({
      error:
        'Excel answer key not yet loaded. Facilitator should load Excel_Data_Detective_Student_Records.xlsx in Facilitator Controls or validate the winner manually.',
    });
  }

  const submittedRows = Array.isArray(rows)
    ? Array.from(new Set(rows.map((r) => Number(r)).filter((n) => Number.isInteger(n) && n >= 2)))
    : [];

  const expectedSet = new Set(roundState.excel.answerKeyRows);
  const matchedCount = submittedRows.filter((r) => expectedSet.has(r)).length;
  const points = matchedCount; // +1 point per distinct correctly identified error record
  const isExactMatch = matchedCount === expectedSet.size;
  const ts = submissionTimestamp || new Date().toISOString();

  const normName = name.toLowerCase();
  const existingIdx = roundState.excel.leaderboard.findIndex(
    (entry) => entry.participantName.toLowerCase() === normName
  );
  const entry = {
    participantName: name,
    matchedCount,
    points,
    elapsedMs: Number(elapsedMs) || 0,
    timestamp: ts,
    isWinner: isExactMatch,
  };
  if (existingIdx >= 0) {
    roundState.excel.leaderboard[existingIdx] = entry;
  } else {
    roundState.excel.leaderboard.push(entry);
  }

  if (!isExactMatch) {
    await saveArenaState(roundState);
    return res.json({
      correct: false,
      isWinner: false,
      winnerLocked: false,
      points,
      matchedCount,
      leaderboard: getSortedExcelLeaderboard(roundState),
      message: `Submitted! Score: ${points} / ${expectedSet.size} pts. Timer continues!`,
    });
  }

  const winner = {
    participantName: name,
    challengeId: 'excel',
    challengeName: 'Excel Data Detective',
    submissionTimestamp: ts,
    completionDurationMs: Number(elapsedMs) || 0,
    correctnessStatus: 'verified_winner',
    submittedAnswers: submittedRows.sort((a, b) => a - b),
  };

  roundState.excel.winner = winner;
  await saveArenaState(roundState);

  return res.json({
    correct: true,
    isWinner: true,
    winnerLocked: true,
    winner,
    points,
    matchedCount,
    leaderboard: getSortedExcelLeaderboard(roundState),
    message: `WE HAVE A WINNER! ${name} (${points}/${expectedSet.size} pts)`,
  });
});

app.post('/api/challenge/excel/finalize', async (_req, res) => {
  const roundState = await getArenaState();
  if (roundState.excel.winner) {
    return res.json({
      finalized: true,
      winner: roundState.excel.winner,
      leaderboard: getSortedExcelLeaderboard(roundState),
    });
  }

  const sorted = getSortedExcelLeaderboard(roundState);
  if (sorted.length === 0) {
    return res.json({
      finalized: true,
      winner: null,
      leaderboard: [],
    });
  }

  const top = sorted[0];
  top.isWinner = true;
  const winner = {
    participantName: top.participantName,
    challengeId: 'excel',
    challengeName: 'Excel Data Detective',
    submissionTimestamp: top.timestamp,
    completionDurationMs: top.elapsedMs,
    correctnessStatus: 'verified_winner',
  };
  roundState.excel.winner = winner;
  await saveArenaState(roundState);

  res.json({
    finalized: true,
    winner,
    leaderboard: getSortedExcelLeaderboard(roundState),
  });
});

app.post('/api/challenge/override-winner', async (req, res) => {
  const { pin, challenge, participantName, elapsedMs, submittedAnswers } = req.body || {};
  if (!isValidPin(pin)) {
    return res.status(403).json({ error: 'Invalid facilitator PIN' });
  }
  if (challenge !== 'pdf' && challenge !== 'excel') {
    return res.status(400).json({ error: 'Invalid challenge' });
  }
  const name = String(participantName || '').trim();
  if (!name) {
    return res.status(400).json({ error: 'Participant name is required.' });
  }
  const roundState = await getArenaState();
  if (roundState[challenge].winner) {
    return res.status(409).json({ error: 'Winner is already locked for this round.' });
  }

  const winner = {
    participantName: name,
    challengeId: challenge,
    challengeName: challenge === 'pdf' ? 'PDF Mystery Scanner' : 'Excel Data Detective',
    submissionTimestamp: new Date().toISOString(),
    completionDurationMs: Number(elapsedMs) || 0,
    correctnessStatus: 'facilitator_override',
    submittedAnswers,
  };

  roundState[challenge].winner = winner;
  await saveArenaState(roundState);
  res.json({ ok: true, winner });
});

app.post('/api/challenge/reset', async (req, res) => {
  const { pin, challenge } = req.body || {};
  if (!isValidPin(pin)) {
    return res.status(403).json({ error: 'Invalid facilitator PIN' });
  }
  const roundState = await getArenaState();
  if (challenge === 'pdf' || challenge === 'all') {
    roundState.pdf.winner = null;
    roundState.pdf.leaderboard = [];
    roundState.pdf.attemptCounts = {};
    roundState.pdf.maxAttempts = {};
  }
  if (challenge === 'excel' || challenge === 'all') {
    roundState.excel.winner = null;
    roundState.excel.leaderboard = [];
  }
  await saveArenaState(roundState);
  res.json({ ok: true });
});

export default app;
