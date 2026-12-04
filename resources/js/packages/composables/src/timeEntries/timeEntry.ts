import type { TimeEntry } from '@/packages/api/src';
import dayjs, { type Dayjs } from 'dayjs';
import utc from 'dayjs/plugin/utc';

dayjs.extend(utc);

export const emptyTimeEntry = {
    id: '',
    description: null,
    user_id: '',
    member_id: '',
    start: '',
    end: null,
    duration: null,
    task_id: null,
    project_id: null,
    tags: [],
    billable: false,
    type: 'work',
    organization_id: '',
} as TimeEntry;

/**
 * Time entries are loaded newest-first. Ignore breaks and scheduled entries so
 * continuing or resuming always uses the latest work entry that has actually
 * started.
 */
export function getLastWorkTimeEntry(
    timeEntries: TimeEntry[],
    currentTime: Dayjs = dayjs().utc()
): TimeEntry | null {
    return (
        timeEntries.find(
            // Servers without break support omit `type`, treat those entries as work
            (entry) =>
                (entry.type ?? 'work') === 'work' && !dayjs(entry.start).utc().isAfter(currentTime)
        ) ?? null
    );
}
