import * as XLSX from 'xlsx';
import type {
  ErrorDifficulty,
  ExcelAutomationProgress,
  ExcelAutomationResult,
  ExcelErrorDetail,
  ExcelProcessingLogEntry,
} from '../types/arena';
import { getNow } from './timer';

export interface ParsedStudentRow {
  rowNumber: number; // Excel 1-based row number (first data record = 2)
  usn: string;
  studentName: string;
  department: string;
  semester: string;
  marksRaw: unknown;
  email: string;
  dobRaw: unknown;
  ageRaw: unknown;
  phoneRaw: unknown;
}

// Reference date specified by Rule 12: 27 November 2026
const REFERENCE_YEAR = 2026;
const REFERENCE_MONTH = 11; // 1-based (November)
const REFERENCE_DAY = 27;

// Expected VTU/AJIET USN format e.g. 4JK23CS014
const USN_FORMAT_REGEX = /^[1-4][A-Za-z]{2}\d{2}[A-Za-z]{2,3}\d{3}$/;
const BASIC_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_10_DIGITS_REGEX = /^\d{10}$/;

function isValidEmail(email: string): boolean {
  if (!BASIC_EMAIL_REGEX.test(email)) return false;
  const [local, domain] = email.split('@');
  if (!local || !domain) return false;
  // Reject consecutive dots, leading dot, or trailing dot in local/domain parts
  if (local.includes('..') || local.startsWith('.') || local.endsWith('.')) return false;
  if (domain.includes('..') || domain.startsWith('.') || domain.endsWith('.')) return false;
  return true;
}

function isBlank(val: unknown): boolean {
  if (val === null || val === undefined) return true;
  return String(val).trim() === '';
}

function normalizeStr(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val).trim();
}

/**
 * Parse Date of Birth from Excel serial number, Date object, or string (YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY).
 * Returns { year, month (1-12), day (1-31) } or null if invalid.
 */
export function parseDob(
  raw: unknown
): { year: number; month: number; day: number } | null {
  if (raw === null || raw === undefined || String(raw).trim() === '') {
    return null;
  }

  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return {
      year: raw.getUTCFullYear(),
      month: raw.getUTCMonth() + 1,
      day: raw.getUTCDate(),
    };
  }

  if (typeof raw === 'number' && Number.isFinite(raw)) {
    // Excel serial date
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return { year: parsed.y, month: parsed.m, day: parsed.d };
    }
    return null;
  }

  const str = String(raw).trim();

  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(str);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    return validateCalendarDate(y, m, d);
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(str);
  if (dmyMatch) {
    const d = Number(dmyMatch[1]);
    const m = Number(dmyMatch[2]);
    const y = Number(dmyMatch[3]);
    return validateCalendarDate(y, m, d);
  }

  // Fallback JS Date parse for formats like "15 Aug 2004"
  const parsedMs = Date.parse(str);
  if (!Number.isNaN(parsedMs)) {
    const dt = new Date(parsedMs);
    return {
      year: dt.getUTCFullYear(),
      month: dt.getUTCMonth() + 1,
      day: dt.getUTCDate(),
    };
  }

  return null;
}

function validateCalendarDate(
  year: number,
  month: number,
  day: number
): { year: number; month: number; day: number } | null {
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() + 1 !== month ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function isFutureDob(dob: { year: number; month: number; day: number }): boolean {
  if (dob.year > REFERENCE_YEAR) return true;
  if (dob.year < REFERENCE_YEAR) return false;
  if (dob.month > REFERENCE_MONTH) return true;
  if (dob.month < REFERENCE_MONTH) return false;
  return dob.day > REFERENCE_DAY;
}

export function calculateCompletedAgeAsOfRef(dob: {
  year: number;
  month: number;
  day: number;
}): number {
  let age = REFERENCE_YEAR - dob.year;
  if (
    REFERENCE_MONTH < dob.month ||
    (REFERENCE_MONTH === dob.month && REFERENCE_DAY < dob.day)
  ) {
    age -= 1;
  }
  return age;
}

function findColumnKey(headers: string[], candidates: string[]): string | undefined {
  const lowerMap = new Map<string, string>();
  for (const h of headers) {
    lowerMap.set(h.trim().toLowerCase(), h);
  }
  for (const c of candidates) {
    const found = lowerMap.get(c.toLowerCase());
    if (found) return found;
  }
  return undefined;
}

/**
 * Read Student Records worksheet without mutating the original workbook.
 */
export function parseStudentRecordsWorkbook(
  workbookBytes: ArrayBuffer | Uint8Array
): ParsedStudentRow[] {
  const wb = XLSX.read(workbookBytes, { type: 'array', cellDates: false });
  const targetSheetName =
    wb.SheetNames.find((n) => n.trim().toLowerCase() === 'student records') ??
    wb.SheetNames[0];

  if (!targetSheetName) {
    throw new Error('Workbook contains no worksheets.');
  }

  const sheet = wb.Sheets[targetSheetName];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    raw: true,
  });

  if (matrix.length < 2) {
    throw new Error(`Worksheet "${targetSheetName}" has no student data rows.`);
  }

  const headerRow = (matrix[0] || []).map((h) => String(h ?? '').trim());
  const colIdx = {
    usn: headerRow.indexOf(findColumnKey(headerRow, ['USN']) ?? 'USN'),
    name: headerRow.indexOf(findColumnKey(headerRow, ['Student Name', 'Name']) ?? 'Student Name'),
    dept: headerRow.indexOf(findColumnKey(headerRow, ['Department', 'Dept']) ?? 'Department'),
    sem: headerRow.indexOf(findColumnKey(headerRow, ['Semester', 'Sem']) ?? 'Semester'),
    marks: headerRow.indexOf(findColumnKey(headerRow, ['Marks', 'Score']) ?? 'Marks'),
    email: headerRow.indexOf(findColumnKey(headerRow, ['Email', 'Email ID']) ?? 'Email'),
    dob: headerRow.indexOf(findColumnKey(headerRow, ['Date of Birth', 'DOB']) ?? 'Date of Birth'),
    age: headerRow.indexOf(findColumnKey(headerRow, ['Age']) ?? 'Age'),
    phone: headerRow.indexOf(
      findColumnKey(headerRow, ['Phone Number', 'Phone', 'Mobile']) ?? 'Phone Number'
    ),
  };

  const rows: ParsedStudentRow[] = [];
  for (let i = 1; i < matrix.length; i++) {
    const rawRow = matrix[i] || [];
    // Skip completely trailing empty rows if all cells are blank
    const hasAnyValue = rawRow.some((cell) => !isBlank(cell));
    if (!hasAnyValue) continue;

    rows.push({
      rowNumber: i + 1, // Excel 1-based row number (first student = row 2)
      usn: colIdx.usn >= 0 ? normalizeStr(rawRow[colIdx.usn]) : '',
      studentName: colIdx.name >= 0 ? normalizeStr(rawRow[colIdx.name]) : '',
      department: colIdx.dept >= 0 ? normalizeStr(rawRow[colIdx.dept]) : '',
      semester: colIdx.sem >= 0 ? normalizeStr(rawRow[colIdx.sem]) : '',
      marksRaw: colIdx.marks >= 0 ? rawRow[colIdx.marks] : '',
      email: colIdx.email >= 0 ? normalizeStr(rawRow[colIdx.email]) : '',
      dobRaw: colIdx.dob >= 0 ? rawRow[colIdx.dob] : '',
      ageRaw: colIdx.age >= 0 ? rawRow[colIdx.age] : '',
      phoneRaw: colIdx.phone >= 0 ? rawRow[colIdx.phone] : '',
    });
  }

  return rows;
}

/**
 * Validate all student records against the 12 exact rules.
 * Measures actual execution duration from start to report readiness.
 */
export async function runExcelAutomationEngine(
  workbookBytes: ArrayBuffer | Uint8Array,
  onProgress?: (progress: ExcelAutomationProgress) => void
): Promise<ExcelAutomationResult> {
  const startPerf = getNow();
  const processingLog: ExcelProcessingLogEntry[] = [];

  const log = (activity: string, result: string, errors = '') => {
    processingLog.push({
      timestamp: new Date().toISOString(),
      activity,
      result,
      errors,
    });
  };

  onProgress?.({
    totalRecords: 0,
    processedRecords: 0,
    remainingRecords: 0,
    currentStudent: '—',
    totalErrorInstances: 0,
    affectedRecords: 0,
    easyErrors: 0,
    mediumErrors: 0,
    hardErrors: 0,
    operationMessage: 'Reading Excel workbook...',
  });

  const rows = parseStudentRecordsWorkbook(workbookBytes);
  const totalRecords = rows.length;
  log('Reading workbook', `Loaded ${totalRecords} student records from Student Records sheet`);

  const errorDetails: ExcelErrorDetail[] = [];
  const affectedRowsSet = new Set<number>();
  let easyErrors = 0;
  let mediumErrors = 0;
  let hardErrors = 0;

  const pushError = (
    row: ParsedStudentRow,
    affectedColumn: string,
    errorDescription: string,
    difficulty: ErrorDifficulty
  ) => {
    errorDetails.push({
      rowNumber: row.rowNumber,
      usn: row.usn || '(blank)',
      studentName: row.studentName || '(blank)',
      affectedColumn,
      errorDescription,
      difficulty,
    });
    affectedRowsSet.add(row.rowNumber);
    if (difficulty === 'Easy') easyErrors++;
    else if (difficulty === 'Medium') mediumErrors++;
    else hardErrors++;
  };

  // Pre-compute duplicate maps for USN and Email (Rule 4 & Rule 9)
  const usnCounts = new Map<string, number>();
  const emailCounts = new Map<string, number>();
  for (const row of rows) {
    if (row.usn) {
      const key = row.usn.toUpperCase();
      usnCounts.set(key, (usnCounts.get(key) ?? 0) + 1);
    }
    if (row.email) {
      const key = row.email.toLowerCase();
      emailCounts.set(key, (emailCounts.get(key) ?? 0) + 1);
    }
  }

  const emitProgress = (processed: number, currentStudent: string, operationMessage: string) => {
    onProgress?.({
      totalRecords,
      processedRecords: processed,
      remainingRecords: totalRecords - processed,
      currentStudent,
      totalErrorInstances: errorDetails.length,
      affectedRecords: affectedRowsSet.size,
      easyErrors,
      mediumErrors,
      hardErrors,
      operationMessage,
    });
  };

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const label = row.studentName || row.usn || `Row ${row.rowNumber}`;

    let opMsg = 'Validating required fields...';
    if (i % 5 === 1) opMsg = 'Checking USN formats & duplicates...';
    else if (i % 5 === 2) opMsg = 'Checking email formats & duplicates...';
    else if (i % 5 === 3) opMsg = 'Checking marks & phone numbers...';
    else if (i % 5 === 4) opMsg = 'Checking date of birth and age...';

    emitProgress(i, label, opMsg);

    // Rule 1: Student Name cannot be blank
    if (isBlank(row.studentName)) {
      pushError(row, 'Student Name', 'Student Name cannot be blank', 'Easy');
    }

    // Rule 2 & 3 & 4: USN cannot be blank, must match format, must be unique
    if (isBlank(row.usn)) {
      pushError(row, 'USN', 'USN cannot be blank', 'Easy');
    } else {
      if (!USN_FORMAT_REGEX.test(row.usn)) {
        pushError(
          row,
          'USN',
          `USN "${row.usn}" does not match expected format (e.g., 4JK23CS001)`,
          'Medium'
        );
      }
      if ((usnCounts.get(row.usn.toUpperCase()) ?? 0) > 1) {
        pushError(
          row,
          'USN',
          `Duplicate USN "${row.usn}" found multiple times in dataset`,
          'Hard'
        );
      }
    }

    // Rule 5: Department cannot be blank
    if (isBlank(row.department)) {
      pushError(row, 'Department', 'Department cannot be blank', 'Easy');
    }

    // Rule 6: Marks must be numeric and between 0 and 100 inclusive
    if (isBlank(row.marksRaw)) {
      pushError(row, 'Marks', 'Marks cannot be blank', 'Easy');
    } else {
      const marksNum = Number(row.marksRaw);
      if (!Number.isFinite(marksNum)) {
        pushError(
          row,
          'Marks',
          `Marks "${String(row.marksRaw)}" is not a valid number`,
          'Easy'
        );
      } else if (marksNum < 0 || marksNum > 100) {
        pushError(
          row,
          'Marks',
          `Marks ${marksNum} is out of valid range (0–100)`,
          'Hard'
        );
      }
    }

    // Rule 7, 8, 9: Email cannot be blank, valid format, unique
    if (isBlank(row.email)) {
      pushError(row, 'Email', 'Email cannot be blank', 'Easy');
    } else {
      if (!isValidEmail(row.email)) {
        pushError(
          row,
          'Email',
          `Email "${row.email}" does not have a valid email format`,
          'Medium'
        );
      }
      if ((emailCounts.get(row.email.toLowerCase()) ?? 0) > 1) {
        pushError(
          row,
          'Email',
          `Duplicate Email "${row.email}" found multiple times in dataset`,
          'Hard'
        );
      }
    }

    // Rule 10: Phone Number must contain exactly 10 digits
    if (isBlank(row.phoneRaw)) {
      pushError(row, 'Phone Number', 'Phone Number cannot be blank', 'Medium');
    } else {
      const phoneStr =
        typeof row.phoneRaw === 'number'
          ? String(Math.trunc(row.phoneRaw))
          : normalizeStr(row.phoneRaw);
      if (!PHONE_10_DIGITS_REGEX.test(phoneStr)) {
        pushError(
          row,
          'Phone Number',
          `Phone Number "${phoneStr}" must contain exactly 10 digits`,
          'Medium'
        );
      }
    }

    // Rule 11 & 12: DOB valid & not in future; Age matches completed age as of 27 Nov 2026
    const parsedDob = parseDob(row.dobRaw);
    if (!parsedDob) {
      pushError(
        row,
        'Date of Birth',
        `Date of Birth "${normalizeStr(row.dobRaw) || '(blank)'}" is missing or invalid`,
        'Medium'
      );
    } else if (isFutureDob(parsedDob)) {
      pushError(
        row,
        'Date of Birth',
        `Date of Birth "${parsedDob.year}-${String(parsedDob.month).padStart(2, '0')}-${String(parsedDob.day).padStart(2, '0')}" cannot be in the future (after 27 Nov 2026)`,
        'Medium'
      );
    } else {
      const expectedAge = calculateCompletedAgeAsOfRef(parsedDob);
      if (isBlank(row.ageRaw)) {
        pushError(
          row,
          'Age',
          `Age is blank (expected ${expectedAge} based on DOB as of 27 Nov 2026)`,
          'Hard'
        );
      } else {
        const ageNum = Number(row.ageRaw);
        if (!Number.isFinite(ageNum) || !Number.isInteger(ageNum)) {
          pushError(
            row,
            'Age',
            `Age "${String(row.ageRaw)}" must be a valid integer`,
            'Hard'
          );
        } else if (ageNum !== expectedAge) {
          pushError(
            row,
            'Age',
            `Age ${ageNum} does not match completed age ${expectedAge} as of 27 Nov 2026`,
            'Hard'
          );
        }
      }
    }

    if (typeof window !== 'undefined' && i % 15 === 14) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  emitProgress(totalRecords, 'Finalizing', 'Generating error report...');

  log(
    'Required fields & format validation',
    `Checked ${totalRecords} records across Name, USN, Department, Marks, Email, Phone, DOB`,
    `${easyErrors} Easy, ${mediumErrors} Medium issues`
  );
  log(
    'Uniqueness & age cross-checks',
    `Checked duplicate USNs, duplicate Emails, and completed Age as of 27 Nov 2026`,
    `${hardErrors} Hard issues`
  );
  log(
    'Generating Excel_Data_Detective_Error_Report.xlsx',
    `Detected ${errorDetails.length} total error instances across ${affectedRowsSet.size} affected records`,
    ''
  );

  const completedAt = new Date().toISOString();
  const draftResult: ExcelAutomationResult = {
    totalRecordsProcessed: totalRecords,
    totalErrorInstances: errorDetails.length,
    affectedRecords: affectedRowsSet.size,
    affectedRowNumbers: Array.from(affectedRowsSet).sort((a, b) => a - b),
    easyErrorCount: easyErrors,
    mediumErrorCount: mediumErrors,
    hardErrorCount: hardErrors,
    durationMs: Math.max(0, getNow() - startPerf),
    errorDetails,
    processingLog,
    completedAt,
  };

  // Generate the downloadable 3-sheet Excel report BEFORE stopping the automation timer
  const reportBuffer = generateExcelErrorReportBuffer(draftResult);
  const durationMs = Math.max(0, getNow() - startPerf);

  return {
    ...draftResult,
    durationMs,
    reportBuffer,
  };
}

export function generateExcelErrorReportBuffer(result: ExcelAutomationResult): Uint8Array {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Summary
  const summaryRows = [
    { Metric: 'Total Records Processed', Value: result.totalRecordsProcessed },
    { Metric: 'Total Error Instances', Value: result.totalErrorInstances },
    { Metric: 'Total Affected Records', Value: result.affectedRecords },
    { Metric: 'Easy Error Count', Value: result.easyErrorCount },
    { Metric: 'Medium Error Count', Value: result.mediumErrorCount },
    { Metric: 'Hard Error Count', Value: result.hardErrorCount },
    { Metric: 'Processing Duration (ms)', Value: Math.round(result.durationMs) },
    { Metric: 'Processing Duration (s)', Value: Number((result.durationMs / 1000).toFixed(3)) },
    { Metric: 'Completed At', Value: result.completedAt },
  ];
  const summarySheet = XLSX.utils.json_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, summarySheet, 'Summary');

  // Sheet 2: Error Details
  const detailRows = result.errorDetails.map((e) => ({
    'Original Excel Row': e.rowNumber,
    USN: e.usn,
    'Student Name': e.studentName,
    'Affected Column': e.affectedColumn,
    'Error Description': e.errorDescription,
    Difficulty: e.difficulty,
  }));
  const detailSheet = XLSX.utils.json_to_sheet(detailRows);
  XLSX.utils.book_append_sheet(wb, detailSheet, 'Error Details');

  // Sheet 3: Processing Log
  const logRows = result.processingLog.map((l) => ({
    Timestamp: l.timestamp,
    'Processing Activity': l.activity,
    Result: l.result,
    Errors: l.errors,
  }));
  const logSheet = XLSX.utils.json_to_sheet(logRows);
  XLSX.utils.book_append_sheet(wb, logSheet, 'Processing Log');

  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return new Uint8Array(out);
}
