import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { extractPdfsFromZip, runPdfAutomationEngine } from '../engines/pdfEngine';
import { runExcelAutomationEngine } from '../engines/excelEngine';

describe('Real Challenge Files Verification', () => {
  it('scans 67_PDF_Mystery_Challenge.zip and finds the exact 7 matching PDFs', async () => {
    const zipPath = path.resolve(process.cwd(), 'public/challenges/67_PDF_Mystery_Challenge.zip');
    const zipBytes = fs.readFileSync(zipPath);
    const pdfs = await extractPdfsFromZip(zipBytes);
    expect(pdfs.length).toBe(67);

    const result = await runPdfAutomationEngine(pdfs, {
      'File_08.pdf': '36',
      'File_17.pdf': '25',
      'File_29.pdf': '28',
      'File_44.pdf': '41',
      'File_56.pdf': '36',
    });

    expect(result.processed).toBe(67);
    expect(result.successfulExtractions).toBe(67);
    expect(result.passwordProtectedProcessed).toBe(5);
    expect(result.errorCount).toBe(0);
    expect(result.matchingFiles).toEqual([
      'File_04.pdf',
      'File_13.pdf',
      'File_22.pdf',
      'File_35.pdf',
      'File_48.pdf',
      'File_56.pdf',
      'File_63.pdf',
    ]);
  });

  it('validates all 150 records in Excel_Data_Detective_Student_Records.xlsx', async () => {
    const xlsxPath = path.resolve(
      process.cwd(),
      'public/challenges/Excel_Data_Detective_Student_Records.xlsx'
    );
    const xlsxBytes = fs.readFileSync(xlsxPath);
    const result = await runExcelAutomationEngine(xlsxBytes);

    expect(result.totalRecordsProcessed).toBe(150);
    // Flagging every occurrence of duplicate USNs/Emails yields 42 affected rows (30 + 12 duplicate occurrences)
    expect(result.affectedRecords).toBe(42);
    expect(result.totalErrorInstances).toBeGreaterThanOrEqual(42);
    expect(result.easyErrorCount).toBeGreaterThan(0);
    expect(result.mediumErrorCount).toBeGreaterThan(0);
    expect(result.hardErrorCount).toBeGreaterThan(0);
  });
});
