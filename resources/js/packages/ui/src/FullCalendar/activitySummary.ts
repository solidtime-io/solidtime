import { activityKey } from './activityRuns';
import type { ActivityPeriod, WindowActivityInPeriod } from './activityTypes';

export interface ParsedActivityPeriod {
    start: number;
    end: number;
    windowActivities: WindowActivityInPeriod[];
}

export interface ActivitySummary {
    activeSeconds: number;
    /** The apps with the most activity, each with its share of the whole range */
    activities: (WindowActivityInPeriod & { share: number })[];
}

/** Non-idle periods with parsed timestamps (stored as ISO/UTC), ready for summarizing */
export function parseActivityPeriods(periods: ActivityPeriod[]): ParsedActivityPeriod[] {
    return periods
        .filter((period) => !period.isIdle)
        .map((period) => ({
            start: Date.parse(period.start),
            end: Date.parse(period.end),
            windowActivities: period.windowActivities ?? [],
        }))
        .filter((period) => period.end > period.start);
}

/**
 * Activity inside a time range, with each period's apps weighted by how much of
 * the period falls inside it.
 */
export function summarizeActivity(
    periods: ParsedActivityPeriod[],
    startMs: number,
    endMs: number,
    limit = 5
): ActivitySummary {
    let activeSeconds = 0;
    const byKey = new Map<string, WindowActivityInPeriod>();

    for (const period of periods) {
        const overlap = Math.min(period.end, endMs) - Math.max(period.start, startMs);
        if (overlap <= 0) continue;

        activeSeconds += overlap / 1000;
        const fraction = overlap / (period.end - period.start);
        for (const activity of period.windowActivities) {
            const key = activityKey(activity);
            const existing = byKey.get(key);
            if (existing) existing.count += activity.count * fraction;
            else byKey.set(key, { ...activity, count: activity.count * fraction });
        }
    }

    const sorted = [...byKey.values()].sort((a, b) => b.count - a.count);
    const total = sorted.reduce((sum, a) => sum + a.count, 0);
    return {
        activeSeconds,
        activities: sorted
            .slice(0, limit)
            .map((a) => ({ ...a, share: total ? a.count / total : 0 })),
    };
}
