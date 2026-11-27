import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import {
  calculateCompletedAgeAsOfRef,
  generateExcelErrorReportBuffer,
  parseDob,
  runExcelAutomationEngine,
} from '../engines/excelEngine';

function buildTestWorkbook(rows: Record<string, unknown>[]): Uint8Array {
  const wb = XLSX.utils.book_new();
  const readme = XLSX.utils.json_to_sheet([{ Info: 'Excel Data Detective' }]);
  const records = XLSX.utils.json_to_sheet(rows);
  const findings = XLSX.utils.json_to_sheet([{ Row: '', Reason: '' }]);
  XLSX.utils.book_append_sheet(wb, readme, 'Read Me');
  XLSX.utils.book_append_sheet(wb, records, 'Student Records');
  XLSX.utils.book_append_sheet(wb, findings, 'My Findings');
  return new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer);
}

describe('Excel Data Detective Engine', () => {
  it('calculates completed age as of 27 November 2026 accurately', () => {
    const dobBefore = parseDob('2005-11-26')!;
    expect(calculateCompletedAgeAsOfRef(dobBefore)).toBe(21);

    const dobExact = parseDob('2005-11-27')!;
    expect(calculateCompletedAgeAsOfRef(dobExact)).toBe(21);

    const dobAfter = parseDob('2005-11-28')!;
    expect(calculateCompletedAgeAsOfRef(dobAfter)).toBe(20);
  });

  it('validates all 12 rules, flags both duplicates, ignores Semester, and generates 3-sheet report', async () => {
    const wbBytes = buildTestWorkbook([
      // Row 2: completely valid (Semester is unusual text, must NOT be flagged)
      {
        USN: '4JK23CS001',
        'Student Name': 'Asha Rao',
        Department: 'CSE',
        Semester: 'InvalidSem99',
        Marks: 88,
        Email: 'asha@ajiet.edu.in',
        'Date of Birth': '2005-05-10',
        Age: 21,
        'Phone Number': '9876543210',
      },
      // Row 3: duplicate USN + duplicate Email with Row 4, plus Marks > 100
      {
        USN: '4JK23CS002',
        'Student Name': 'Bharat Shetty',
        Department: 'ISE',
        Semester: 5,
        Marks: 105,
        Email: 'dup@ajiet.edu.in',
        'Date of Birth': '2005-01-15',
        Age: 21,
        'Phone Number': '9876543211',
      },
      // Row 4: duplicate USN + duplicate Email with Row 3, plus wrong Age
      {
        USN: '4JK23CS002',
        'Student Name': 'Chetan Kumar',
        Department: 'ISE',
        Semester: 5,
        Marks: 75,
        Email: 'DUP@ajiet.edu.in',
        'Date of Birth': '2005-01-15',
        Age: 20, // should be 21 as of 27 Nov 2026
        'Phone Number': '9876543212',
      },
      // Row 5: blank name, bad USN format, bad phone, future DOB
      {
        USN: 'BADUSN',
        'Student Name': '',
        Department: 'ECE',
        Semester: 3,
        Marks: 60,
        Email: 'bad-email',
        'Date of Birth': '2027-01-01',
        Age: 0,
        'Phone Number': '12345',
      },
    ]);

    const result = await runExcelAutomationEngine(wbBytes);
    expect(result.totalRecordsProcessed).toBe(4);
    // Row 2 must have 0 errors even though Semester is 'InvalidSem99'
    expect(result.affectedRowNumbers).toEqual([3, 4, 5]);
    expect(result.affectedRecords).toBe(3);

    // Both Row 3 and Row 4 must be flagged for duplicate USN & duplicate Email
    const dupUsnRows = result.errorDetails
      .filter((e) => e.affectedColumn === 'USN' && e.difficulty === 'Hard')
      .map((e) => e.rowNumber);
    expect(dupUsnRows).toEqual([3, 4]);

    const dupEmailRows = result.errorDetails
      .filter((e) => e.affectedColumn === 'Email' && e.difficulty === 'Hard')
      .map((e) => e.rowNumber);
    expect(dupEmailRows).toEqual([3, 4]);

    // Generate downloadable 3-sheet report and verify structure
    const reportBuf = generateExcelErrorReportBuffer(result);
    const outWb = XLSX.read(reportBuf, { type: 'array' });
    expect(outWb.SheetNames).toEqual(['Summary', 'Error Details', 'Processing Log']);
  });
});
