/**
 * Whether the phone tab bar should fold to icons only after the page scrolled from prevY to y.
 * Down past the threshold folds it, up past it unfolds it, small jitters keep the current state,
 * and near the top (or in iOS overscroll) it is always full size.
 */
export function barCompact(prevY: number, y: number, compact: boolean, threshold = 8): boolean {
  if (y < 32) return false;
  if (y - prevY > threshold) return true;
  if (prevY - y > threshold) return false;
  return compact;
}
