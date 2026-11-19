// Shared numeric helpers for chart components — currently just the simple
// least-squares linear regression that powers the Copilot-style trend-line
// sparklines (lib/chart-colors.ts holds the color-scale helpers those
// sparklines consume; this file is purely the math).

export type LinearRegressionResult = {
  slope: number;
  intercept: number;
  trendLine: number[];
};

/** Least-squares linear regression over an evenly-spaced series (x = 0..n-1).
 * Returns the fitted slope/intercept and the trend line resampled at each
 * of the input's own x positions, so callers can zip it directly against
 * the original series. */
export function linearRegression(values: number[]): LinearRegressionResult {
  const n = values.length;
  const xMean = (n - 1) / 2;
  const yMean = values.reduce((a, b) => a + b, 0) / n;
  let numerator = 0;
  let denominator = 0;
  for (let i = 0; i < n; i++) {
    numerator += (i - xMean) * (values[i] - yMean);
    denominator += (i - xMean) ** 2;
  }
  const slope = denominator === 0 ? 0 : numerator / denominator;
  const intercept = yMean - slope * xMean;
  const trendLine = values.map((_, i) => slope * i + intercept);
  return { slope, intercept, trendLine };
}
