import express from 'express';

const app = express();
const FACILITATOR_PIN = process.env.FACILITATOR_PIN || '2026';
const ADMIN_USERNAME = process.env.ADMIN_USERNAME || 'ARJUN_SDC';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'ADMIN@123';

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
const roundState = {
  pdf: {
    winner: null,
    answerKey: PDF_ANSWER_KEY,
  },
  excel: {
    winner: null,
    answerKeyRows: null,
    unlocked: false,
  },
};

function normalizePdfFilename(name) {
  const base = String(name || '').trim().split(/[/\\]/).pop() || '';
  return base.toLowerCase();
}

function isValidPin(pin) {
  return String(pin || '').trim() === FACILITATOR_PIN;
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'rpa-challenge-arena' });
});

app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body || {};
  const u = String(username || '').trim();
  const p = String(password || '');

  if (!u || !p) {
    return res.status(400).json({ error: 'Username and password are required.' });
  }

  if (u === ADMIN_USERNAME && p === ADMIN_PASSWORD) {
    return res.json({
      role: 'admin',
      username: u,
      adminToken: FACILITATOR_PIN,
    });
  }

  return res.json({
    role: 'competitor',
    username: u,
  });
});

app.get('/api/challenge/state', (_req, res) => {
  res.json({
    pdf: {
      hasWinner: Boolean(roundState.pdf.winner),
      winner: roundState.pdf.winner,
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

app.post('/api/facilitator/excel-availability', (req, res) => {
  const { pin, unlocked } = req.body || {};
  if (!isValidPin(pin)) {
    return res.status(403).json({ error: 'Invalid facilitator PIN' });
  }
  roundState.excel.unlocked = Boolean(unlocked);
  res.json({ ok: true, unlocked: roundState.excel.unlocked });
});

app.post('/api/facilitator/reveal-key', (req, res) => {
  const { pin, challenge } = req.body || {};
  if (!isValidPin(pin)) {
    return res.status(403).json({ error: 'Invalid facilitator PIN' });
  }
  if (challenge === 'pdf') {
    return res.json({ answerKey: roundState.pdf.answerKey });
  }
  if (challenge === 'excel') {
    return res.json({ answerKey: roundState.excel.answerKeyRows || [] });
  }
  return res.status(400).json({ error: 'Unknown challenge' });
});

app.post('/api/challenge/pdf/submit', (req, res) => {
  const { participantName, filenames, elapsedMs, submissionTimestamp } = req.body || {};
  const name = String(participantName || '').trim();
  if (!name) {
    return res.status(400).json({ error: 'Participant name is required.' });
  }

  if (roundState.pdf.winner) {
    return res.json({
      correct: false,
      isWinner: false,
      winnerLocked: true,
      winner: roundState.pdf.winner,
      message: `Winner already recorded: ${roundState.pdf.winner.participantName}`,
    });
  }

  const submitted = Array.isArray(filenames) ? filenames : [];
  const normalizedUnique = Array.from(
    new Set(submitted.map(normalizePdfFilename).filter(Boolean))
  );
  const expectedSet = new Set(PDF_ANSWER_KEY.map(normalizePdfFilename));

  const isExactMatch =
    normalizedUnique.length === expectedSet.size &&
    normalizedUnique.every((f) => expectedSet.has(f));

  if (!isExactMatch) {
    return res.json({
      correct: false,
      isWinner: false,
      winnerLocked: false,
      message: 'Submission is incomplete or does not match all 7 target PDFs. Timer continues!',
    });
  }

  const winner = {
    participantName: name,
    challengeId: 'pdf',
    challengeName: 'PDF Mystery Scanner',
    submissionTimestamp: submissionTimestamp || new Date().toISOString(),
    completionDurationMs: Number(elapsedMs) || 0,
    correctnessStatus: 'verified_winner',
    submittedAnswers: normalizedUnique,
  };

  roundState.pdf.winner = winner;

  return res.json({
    correct: true,
    isWinner: true,
    winnerLocked: true,
    winner,
    message: `WE HAVE A WINNER! ${name}`,
  });
});

app.post('/api/challenge/excel/register-key', (req, res) => {
  const { pin, erroneousRows } = req.body || {};
  if (!isValidPin(pin)) {
    return res.status(403).json({ error: 'Invalid facilitator PIN' });
  }
  if (!Array.isArray(erroneousRows)) {
    return res.status(400).json({ error: 'erroneousRows must be an array' });
  }
  const uniqueRows = Array.from(
    new Set(erroneousRows.map((r) => Number(r)).filter((n) => Number.isInteger(n) && n >= 2))
  ).sort((a, b) => a - b);

  roundState.excel.answerKeyRows = uniqueRows;
  res.json({ ok: true, count: uniqueRows.length });
});

app.post('/api/challenge/excel/submit', (req, res) => {
  const { participantName, rows, elapsedMs, submissionTimestamp } = req.body || {};
  const name = String(participantName || '').trim();
  if (!name) {
    return res.status(400).json({ error: 'Participant name is required.' });
  }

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
  const isExactMatch =
    submittedRows.length === expectedSet.size &&
    submittedRows.every((r) => expectedSet.has(r));

  if (!isExactMatch) {
    return res.json({
      correct: false,
      isWinner: false,
      winnerLocked: false,
      message: `Submission does not match all ${expectedSet.size} erroneous records. Timer continues!`,
    });
  }

  const winner = {
    participantName: name,
    challengeId: 'excel',
    challengeName: 'Excel Data Detective',
    submissionTimestamp: submissionTimestamp || new Date().toISOString(),
    completionDurationMs: Number(elapsedMs) || 0,
    correctnessStatus: 'verified_winner',
    submittedAnswers: submittedRows.sort((a, b) => a - b),
  };

  roundState.excel.winner = winner;

  return res.json({
    correct: true,
    isWinner: true,
    winnerLocked: true,
    winner,
    message: `WE HAVE A WINNER! ${name}`,
  });
});

app.post('/api/challenge/override-winner', (req, res) => {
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
  res.json({ ok: true, winner });
});

app.post('/api/challenge/reset', (req, res) => {
  const { pin, challenge } = req.body || {};
  if (!isValidPin(pin)) {
    return res.status(403).json({ error: 'Invalid facilitator PIN' });
  }
  if (challenge === 'pdf' || challenge === 'all') {
    roundState.pdf.winner = null;
  }
  if (challenge === 'excel' || challenge === 'all') {
    roundState.excel.winner = null;
  }
  res.json({ ok: true });
});

export default app;
