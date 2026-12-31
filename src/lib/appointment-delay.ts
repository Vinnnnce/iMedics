export const DELAY_OPTIONS = [5, 10, 15, 30] as const;
const BEFORE_MS = 3 * 60 * 60_000;
const AFTER_MS = 60 * 60_000;

/** "Running late" only makes sense close to the appointment time. */
export function canReportDelay(scheduledAt: Date, now = new Date()): boolean {
  const offset = scheduledAt.getTime() - now.getTime();
  return offset <= BEFORE_MS && offset >= -AFTER_MS;
}
