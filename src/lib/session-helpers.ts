/** Compute deviation percentage between actual and target. */
export function computeDeviationPct(actual: number, target: number): number {
  if (target <= 0) return 0;
  return ((actual - target) / target) * 100;
}