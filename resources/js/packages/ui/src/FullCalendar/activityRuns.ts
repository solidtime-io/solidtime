import type { ActivityBox, DayEvent, SuggestionBox } from './calendarTypes';
import type { WindowActivityInPeriod } from './activityTypes';

/**
 * Adjacent activity boxes of the same kind, drawn as one block: the same app
 * (labelled), idle time, or active time under an entry. A long session spans
 * many buckets; each run is drawn once with a small gap to the next run.
 */
export interface ActivityRun {
    top: number;
    height: number;
    kind: 'labelled' | 'active' | 'idle';
    // Top app shown as the label (labelled runs tall enough for one)
    label: WindowActivityInPeriod | null;
    // The run as one box: its full time range and all its activities combined
    summary: ActivityBox;
}

const NO_RUNS: ActivityRun[] = [];

export function overlaps(
    top: number,
    height: number,
    box: { top: number; height: number }
): boolean {
    return top < box.top + box.height && top + height > box.top;
}

/** Share of the box's height covered by any of the given boxes, overlaps counted once */
export function coveredShare(
    box: { top: number; height: number },
    covers: { top: number; height: number }[]
): number {
    if (box.height <= 0) return 0;
    const parts = covers
        .map((cover) => [
            Math.max(box.top, cover.top),
            Math.min(box.top + box.height, cover.top + cover.height),
        ])
        .filter(([start, end]) => end! > start!)
        .sort((a, b) => a[0]! - b[0]!);
    let covered = 0;
    let reached = box.top;
    for (const [start, end] of parts) {
        if (end! <= reached) continue;
        covered += end! - Math.max(start!, reached);
        reached = end!;
    }
    return covered / box.height;
}

// Activity at most this much covered by entries and suggestions keeps its label,
// so a short entry or suggestion doesn't leave the rest of the slot unexplained
const MAX_COVERED_SHARE_FOR_LABEL = 0.2;
// The label sits in this many pixels at the top of a box; a box over them hides it
const LABEL_HEIGHT = 16;

/** Identifies an app + window label pair, to merge counts of the same activity */
export function activityKey(activity: WindowActivityInPeriod): string {
    return `${activity.appName}\u0000${activity.label ?? ''}`;
}

function summarize(boxes: ActivityBox[], height: number): ActivityBox {
    const first = boxes[0]!;
    const last = boxes[boxes.length - 1]!;
    const merged = new Map<string, WindowActivityInPeriod>();
    for (const box of boxes) {
        for (const activity of box.period.windowActivities ?? []) {
            const existing = merged.get(activityKey(activity));
            if (existing) existing.count += activity.count;
            else merged.set(activityKey(activity), { ...activity });
        }
    }
    return {
        ...first,
        height,
        period: {
            start: first.period.start,
            end: last.period.end,
            isIdle: first.isIdle,
            windowActivities: [...merged.values()].sort((a, b) => b.count - a.count),
        },
    };
}

/**
 * Groups one day's activity boxes into runs. Activity not mostly covered by
 * entries or suggestions is labelled with its top app (always in day view); a
 * suggestion already explains its time, so it counts as covered.
 */
export function buildActivityRuns(params: {
    boxes: ActivityBox[];
    dayEvents: DayEvent[];
    suggestionBoxes: SuggestionBox[];
    getTopActivity: (box: ActivityBox) => WindowActivityInPeriod | null;
    isDayView: boolean;
    // When off, each labelled box stays its own run instead of merging with
    // neighbours of the same app
    groupSameApp?: boolean;
}): ActivityRun[] {
    const { boxes } = params;
    if (boxes.length === 0) return NO_RUNS;

    const info = boxes.map((box, index) => {
        const top = box.isIdle ? null : params.getTopActivity(box);
        const covers = [...params.dayEvents, ...params.suggestionBoxes];
        const uncovered =
            !!top &&
            coveredShare(box, covers) <= MAX_COVERED_SHARE_FOR_LABEL &&
            !covers.some((cover) => overlaps(box.top, LABEL_HEIGHT, cover));
        const labelled = !!top && box.height >= 16 && (params.isDayView || uncovered);
        // Grouped by top app everywhere, also under entries and suggestions
        // where there is no label, so the line still shows app changes
        const groupKey = params.groupSameApp === false ? ':' + index : '';
        const appKey = top ? activityKey(top) : '';
        const key = box.isIdle ? 'idle' : (labelled ? 'labelled:' : 'active:') + appKey + groupKey;
        return { top, labelled, key };
    });

    const groups: { top: number; height: number; indexes: number[] }[] = [];
    boxes.forEach((box, index) => {
        const previous = boxes[index - 1];
        const current = groups[groups.length - 1];
        const continuesPrevious =
            current &&
            previous &&
            Math.abs(previous.top + previous.height - box.top) < 0.5 &&
            info[index - 1]!.key === info[index]!.key;
        if (continuesPrevious) {
            current.height = box.top + box.height - current.top;
            current.indexes.push(index);
        } else {
            groups.push({ top: box.top, height: box.height, indexes: [index] });
        }
    });

    return groups.map((group) => {
        const firstIndex = group.indexes[0]!;
        const first = boxes[firstIndex]!;
        const kind = first.isIdle ? 'idle' : info[firstIndex]!.labelled ? 'labelled' : 'active';
        return {
            top: group.top,
            height: group.height,
            kind,
            label: kind === 'labelled' && group.height >= 16 ? info[firstIndex]!.top : null,
            summary: summarize(
                group.indexes.map((index) => boxes[index]!),
                group.height
            ),
        };
    });
}
