import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import {
  extractPdfsFromZip,
  generatePdfCsvReport,
  generatePdfExcelReportBuffer,
  runPdfAutomationEngine,
} from '../engines/pdfEngine';

/**
 * Create a minimal valid single-page PDF containing the given ASCII text.
 */
function createMinimalPdfBytes(text: string): Uint8Array {
  const escaped = text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const stream = `BT /F1 12 Tf 72 720 Td (${escaped}) Tj ET`;
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}

describe('PDF Mystery Scanner Engine', () => {
  it('extracts PDFs from ZIP, detects digits using /\\d/, and generates CSV & Excel reports', async () => {
    const zip = new JSZip();
    zip.file('File_01.pdf', createMinimalPdfBytes('Hello world without numbers'));
    zip.file('File_04.pdf', createMinimalPdfBytes('Invoice number 42 confirmed'));
    zip.file('File_02.pdf', createMinimalPdfBytes('Another plain text document'));

    const zipBytes = await zip.generateAsync({ type: 'uint8array' });
    const pdfs = await extractPdfsFromZip(zipBytes);

    expect(pdfs.map((p) => p.filename)).toEqual(['File_01.pdf', 'File_02.pdf', 'File_04.pdf']);

    const result = await runPdfAutomationEngine(pdfs, {});
    expect(result.totalDiscovered).toBe(3);
    expect(result.processed).toBe(3);
    expect(result.successfulExtractions).toBe(3);
    expect(result.errorCount).toBe(0);
    expect(result.matchingFiles).toEqual(['File_04.pdf']);

    const csv = generatePdfCsvReport(result);
    expect(csv).toContain('File_04.pdf,Success,Yes,No,');
    expect(csv).toContain('File_01.pdf,Success,No,No,');

    const xlsxBuf = generatePdfExcelReportBuffer(result);
    expect(xlsxBuf.byteLength).toBeGreaterThan(0);
  });
});
