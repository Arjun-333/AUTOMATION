import { describe, expect, it } from 'vitest';
import { compareAnswers, computeComparison } from '../engines/comparison';

describe('Comparison & Accuracy Engine', () => {
  it('computes time saved, reduction %, and speed factor accurately', () => {
    const res = computeComparison(1_122_000, 8_000);
    expect(res.hasValidComparison).toBe(true);
    expect(res.timeSavedMs).toBe(1_114_000);
    expect(res.timeReductionPercent).toBeCloseTo(99.2869, 2);
    expect(res.speedImprovementFactor).toBeCloseTo(140.25, 2);
  });

  it('handles zero and missing timings safely', () => {
    const missing = computeComparison(null, 5000);
    expect(missing.hasValidComparison).toBe(false);
    expect(missing.timeSavedMs).toBeNull();

    const zeroAuto = computeComparison(10_000, 0);
    expect(zeroAuto.hasValidComparison).toBe(true);
    expect(zeroAuto.speedImprovementFactor).toBeNull();
    expect(zeroAuto.timeReductionPercent).toBe(100);

    const zeroManual = computeComparison(0, 500);
    expect(zeroManual.hasValidComparison).toBe(true);
    expect(zeroManual.timeReductionPercent).toBeNull();
  });

  it('compares submitted answers against ground truth', () => {
    const acc = compareAnswers(
      ['File_04.pdf', 'File_13.pdf', 'File_99.pdf'],
      ['File_04.pdf', 'File_13.pdf', 'File_22.pdf']
    );
    expect(acc.correctCount).toBe(2);
    expect(acc.incorrectCount).toBe(1);
    expect(acc.missedCount).toBe(1);
    expect(acc.accuracyPercent).toBeCloseTo(66.666, 1);
  });
});
