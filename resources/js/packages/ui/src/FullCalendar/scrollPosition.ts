import type { Dayjs } from 'dayjs';

/**
 * Minutes into its day of an hour before `time`, where the calendar scrolls to show it.
 * When that hour falls on the day before, the start of the day instead.
 */
export function scrollMinutesBefore(time: Dayjs): number {
    const before = time.subtract(1, 'hour');
    return before.isSame(time, 'day') ? before.hour() * 60 + before.minute() : 0;
}
