export interface ComparisonMetrics {
  manualMs: number | null;
  automationMs: number | null;
  timeSavedMs: number | null;
  timeReductionPercent: number | null;
  speedImprovementFactor: number | null;
  hasValidComparison: boolean;
}

export function computeComparison(
  manualMs: number | null | undefined,
  automationMs: number | null | undefined
): ComparisonMetrics {
  const hasManual = typeof manualMs === 'number' && Number.isFinite(manualMs) && manualMs >= 0;
  const hasAuto =
    typeof automationMs === 'number' && Number.isFinite(automationMs) && automationMs >= 0;

  if (!hasManual || !hasAuto) {
    return {
      manualMs: hasManual ? manualMs : null,
      automationMs: hasAuto ? automationMs : null,
      timeSavedMs: null,
      timeReductionPercent: null,
      speedImprovementFactor: null,
      hasValidComparison: false,
    };
  }

  const timeSavedMs = manualMs - automationMs;
  const timeReductionPercent =
    manualMs > 0 ? ((manualMs - automationMs) / manualMs) * 100 : null;
  const speedImprovementFactor =
    automationMs > 0 ? manualMs / automationMs : null;

  return {
    manualMs,
    automationMs,
    timeSavedMs,
    timeReductionPercent,
    speedImprovementFactor,
    hasValidComparison: true,
  };
}

export interface AccuracyComparisonResult {
  totalExpected: number;
  submittedCount: number;
  correctCount: number;
  incorrectCount: number;
  missedCount: number;
  accuracyPercent: number;
}

export function compareAnswers<T extends string | number>(
  submitted: T[],
  groundTruth: T[],
  normalize?: (v: T) => string
): AccuracyComparisonResult {
  const norm = normalize ?? ((v: T) => String(v).trim().toLowerCase());
  const truthSet = new Set(groundTruth.map(norm));
  const subSet = new Set(submitted.map(norm));

  let correctCount = 0;
  let incorrectCount = 0;

  for (const item of subSet) {
    if (truthSet.has(item)) {
      correctCount++;
    } else {
      incorrectCount++;
    }
  }

  const missedCount = Math.max(0, truthSet.size - correctCount);
  const accuracyPercent =
    truthSet.size > 0 ? (correctCount / truthSet.size) * 100 : 0;

  return {
    totalExpected: truthSet.size,
    submittedCount: subSet.size,
    correctCount,
    incorrectCount,
    missedCount,
    accuracyPercent,
  };
}
