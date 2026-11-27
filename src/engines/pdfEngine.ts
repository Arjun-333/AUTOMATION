import JSZip from 'jszip';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import * as XLSX from 'xlsx';
import type { PdfAutomationProgress, PdfAutomationResult, PdfScanResultRow } from '../types/arena';
import { getNow } from './timer';

// Configure PDF.js worker only in real browser environments with Web Worker support
if (
  typeof window !== 'undefined' &&
  typeof Worker !== 'undefined' &&
  pdfjsLib.GlobalWorkerOptions
) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/legacy/build/pdf.worker.min.mjs',
    import.meta.url
  ).toString();
}

export interface PdfInputFile {
  filename: string;
  data: Uint8Array;
}

const DIGIT_REGEX = /\d/;

function getBasename(filepath: string): string {
  return filepath.split(/[/\\]/).pop() || filepath;
}

/**
 * Extract all PDF files from an uploaded ZIP archive.
 */
export async function extractPdfsFromZip(zipBytes: ArrayBuffer | Uint8Array): Promise<PdfInputFile[]> {
  const zip = await JSZip.loadAsync(zipBytes);
  const pdfEntries: { filename: string; entry: JSZip.JSZipObject }[] = [];

  zip.forEach((relativePath, entry) => {
    if (entry.dir) return;
    if (relativePath.startsWith('__MACOSX/') || relativePath.includes('/__MACOSX/')) return;
    const base = getBasename(relativePath);
    if (base.startsWith('._')) return;
    if (base.toLowerCase().endsWith('.pdf')) {
      pdfEntries.push({ filename: base, entry });
    }
  });

  pdfEntries.sort((a, b) => a.filename.localeCompare(b.filename, undefined, { numeric: true }));

  const files: PdfInputFile[] = [];
  for (const item of pdfEntries) {
    const data = await item.entry.async('uint8array');
    files.push({ filename: item.filename, data });
  }
  return files;
}

/**
 * Convert browser FileList / File[] (direct PDF uploads) into PdfInputFile[].
 */
export async function readDirectPdfFiles(fileList: File[]): Promise<PdfInputFile[]> {
  const pdfs = fileList.filter((f) => f.name.toLowerCase().endsWith('.pdf'));
  pdfs.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

  const results: PdfInputFile[] = [];
  for (const f of pdfs) {
    const buf = await f.arrayBuffer();
    results.push({ filename: getBasename(f.name), data: new Uint8Array(buf) });
  }
  return results;
}

function isPasswordError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; message?: string; code?: number };
  return (
    e.name === 'PasswordException' ||
    e.code === 1 ||
    e.code === 2 ||
    String(e.message || '').toLowerCase().includes('password')
  );
}

async function extractTextFromPdfBytes(
  data: Uint8Array,
  password?: string
): Promise<string> {
  const loadingTask = pdfjsLib.getDocument({
    data: data.slice(), // copy so PDF.js worker transfer doesn't detach caller's buffer
    password,
    verbosity: 0,
    isEvalSupported: false,
    useWorkerFetch: false,
  });

  const pdfDoc = await loadingTask.promise;
  try {
    let fullText = '';
    for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
      const page = await pdfDoc.getPage(pageNum);
      const textContent = await page.getTextContent();
      const pageText = textContent.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ');
      fullText += (fullText ? '\n' : '') + pageText;
    }
    return fullText;
  } finally {
    await pdfDoc.destroy();
  }
}

/**
 * Process all PDFs, handling encrypted PDFs via the supplied passwordMap,
 * searching extracted text with /\d/, and measuring real execution duration.
 */
export async function runPdfAutomationEngine(
  pdfFiles: PdfInputFile[],
  passwordMap: Record<string, string>,
  onProgress?: (progress: PdfAutomationProgress) => void
): Promise<PdfAutomationResult> {
  const startPerf = getNow();

  const totalDiscovered = pdfFiles.length;
  const rows: PdfScanResultRow[] = new Array(totalDiscovered);
  const matchingFiles: string[] = [];
  let processed = 0;
  let successfulExtractions = 0;
  let passwordProtectedProcessed = 0;
  let errorCount = 0;

  // Build case-insensitive password lookup
  const passwordLookup = new Map<string, string>();
  for (const [k, v] of Object.entries(passwordMap)) {
    passwordLookup.set(getBasename(k).toLowerCase(), v);
  }

  onProgress?.({
    totalDiscovered,
    processed: 0,
    remaining: totalDiscovered,
    currentFilename: pdfFiles[0]?.filename ?? '—',
    successfulExtractions: 0,
    passwordProtectedProcessed: 0,
    matchingCount: 0,
    errorCount: 0,
    operationMessage: `Starting parallel scan of ${totalDiscovered} PDFs...`,
  });

  // Process PDFs concurrently in a worker pool for fast real-time throughput
  const CONCURRENCY = Math.min(8, Math.max(1, totalDiscovered));
  let nextIndex = 0;

  async function processOne(idx: number): Promise<void> {
    const file = pdfFiles[idx];
    const filename = file.filename;

    let passwordProtected = false;
    let extractedText = '';
    let extractionStatus: 'Success' | 'Failed' = 'Success';
    let errorDetails = '';

    try {
      extractedText = await extractTextFromPdfBytes(file.data);
    } catch (err) {
      if (isPasswordError(err)) {
        passwordProtected = true;
        const pwd = passwordLookup.get(filename.toLowerCase());
        if (!pwd) {
          extractionStatus = 'Failed';
          errorDetails = 'PDF is password-protected and no password was found in the predefined mapping.';
        } else {
          try {
            extractedText = await extractTextFromPdfBytes(file.data, pwd);
          } catch (retryErr) {
            extractionStatus = 'Failed';
            errorDetails =
              retryErr instanceof Error
                ? `Password unlock failed: ${retryErr.message}`
                : 'Password unlock failed';
          }
        }
      } else {
        extractionStatus = 'Failed';
        errorDetails = err instanceof Error ? err.message : String(err);
      }
    }

    const containsDigits =
      extractionStatus === 'Success' ? DIGIT_REGEX.test(extractedText) : false;

    if (extractionStatus === 'Success') {
      successfulExtractions++;
      if (passwordProtected) {
        passwordProtectedProcessed++;
      }
      if (containsDigits) {
        matchingFiles.push(filename);
      }
    } else {
      errorCount++;
    }

    rows[idx] = {
      filename,
      extractionStatus,
      containsDigits,
      passwordProtected,
      errorDetails,
      extractedTextLength: extractedText.length,
    };

    processed++;
    onProgress?.({
      totalDiscovered,
      processed,
      remaining: totalDiscovered - processed,
      currentFilename: filename,
      successfulExtractions,
      passwordProtectedProcessed,
      matchingCount: matchingFiles.length,
      errorCount,
      operationMessage: `Processing ${filename} (${processed} / ${totalDiscovered})`,
    });
  }

  async function worker(): Promise<void> {
    while (nextIndex < totalDiscovered) {
      const idx = nextIndex++;
      await processOne(idx);
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

  // Preserve natural filename order in matchingFiles
  matchingFiles.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  onProgress?.({
    totalDiscovered,
    processed: totalDiscovered,
    remaining: 0,
    currentFilename: 'Completed',
    successfulExtractions,
    passwordProtectedProcessed,
    matchingCount: matchingFiles.length,
    errorCount,
    operationMessage: `Completed scanning ${totalDiscovered} PDFs`,
  });

  const durationMs = Math.max(0, getNow() - startPerf);

  return {
    totalDiscovered,
    processed: totalDiscovered,
    successfulExtractions,
    passwordProtectedProcessed,
    matchingFiles,
    errorCount,
    rows,
    durationMs,
    completedAt: new Date().toISOString(),
  };
}

export function generatePdfCsvReport(result: PdfAutomationResult): string {
  const escapeCsv = (val: string) => {
    if (val.includes(',') || val.includes('"') || val.includes('\n')) {
      return `"${val.replace(/"/g, '""')}"`;
    }
    return val;
  };

  const header = [
    'Filename',
    'Extraction Status',
    'Contains Digits',
    'Password Protected',
    'Error Details',
  ].join(',');

  const lines = result.rows.map((r) =>
    [
      escapeCsv(r.filename),
      escapeCsv(r.extractionStatus),
      r.containsDigits ? 'Yes' : 'No',
      r.passwordProtected ? 'Yes' : 'No',
      escapeCsv(r.errorDetails || ''),
    ].join(',')
  );

  return [header, ...lines].join('\n');
}

export function generatePdfExcelReportBuffer(result: PdfAutomationResult): Uint8Array {
  const wb = XLSX.utils.book_new();
  const dataRows = result.rows.map((r) => ({
    Filename: r.filename,
    'Extraction Status': r.extractionStatus,
    'Contains Digits': r.containsDigits ? 'Yes' : 'No',
    'Password Protected': r.passwordProtected ? 'Yes' : 'No',
    'Error Details': r.errorDetails || '',
  }));

  const ws = XLSX.utils.json_to_sheet(dataRows);
  XLSX.utils.book_append_sheet(wb, ws, 'PDF Scan Report');

  const summaryRows = [
    { Metric: 'Total PDFs Discovered', Value: result.totalDiscovered },
    { Metric: 'PDFs Processed', Value: result.processed },
    { Metric: 'Successful Extractions', Value: result.successfulExtractions },
    { Metric: 'Password-Protected Processed', Value: result.passwordProtectedProcessed },
    { Metric: 'Matching PDFs (Contains Digits)', Value: result.matchingFiles.length },
    { Metric: 'Processing Errors', Value: result.errorCount },
    { Metric: 'Duration (ms)', Value: Math.round(result.durationMs) },
  ];
  const summaryWs = XLSX.utils.json_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, summaryWs, 'Summary');

  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return new Uint8Array(out);
}
