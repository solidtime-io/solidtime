import { describe, expect, it } from 'vitest';
import { buildActivityRuns } from './activityRuns';
import type { ActivityBox, DayEvent } from './calendarTypes';

function box(slot: number, app: string | null, isIdle = false): ActivityBox {
    const start = new Date(Date.UTC(2026, 11, 10, 8, slot * 15)).toISOString();
    const end = new Date(Date.UTC(2026, 11, 10, 8, slot * 15 + 15)).toISOString();
    return {
        dateStr: '2026-12-10',
        top: slot * 25,
        height: 25,
        isIdle,
        period: {
            start,
            end,
            isIdle,
            windowActivities: app ? [{ appName: app, label: null, count: 10 }] : [],
        },
    };
}

const getTopActivity = (b: ActivityBox) => b.period.windowActivities?.[0] ?? null;

function runs(boxes: ActivityBox[], dayEvents: DayEvent[] = []) {
    return buildActivityRuns({
        boxes,
        dayEvents,
        suggestionBoxes: [],
        getTopActivity,
        isDayView: false,
    });
}

describe('buildActivityRuns', () => {
    it('merges adjacent boxes of the same app into one labelled run', () => {
        const result = runs([box(0, 'Claude'), box(1, 'Claude'), box(2, 'Claude')]);
        expect(result).toHaveLength(1);
        expect(result[0]).toMatchObject({ top: 0, height: 75, kind: 'labelled' });
        expect(result[0]!.label?.appName).toBe('Claude');
        expect(result[0]!.summary.period.start).toBe('2026-12-10T08:00:00.000Z');
        expect(result[0]!.summary.period.end).toBe('2026-12-10T08:45:00.000Z');
        expect(result[0]!.summary.period.windowActivities![0]!.count).toBe(30);
    });

    it('keeps same-app boxes separate when grouping is off', () => {
        const result = buildActivityRuns({
            boxes: [box(0, 'Claude'), box(1, 'Claude'), box(2, null, true), box(3, null, true)],
            dayEvents: [],
            suggestionBoxes: [],
            getTopActivity,
            isDayView: false,
            groupSameApp: false,
        });
        expect(result.map((r) => [r.kind, r.height])).toEqual([
            ['labelled', 25],
            ['labelled', 25],
            ['idle', 50],
        ]);
    });

    it('splits runs on app change and idle time', () => {
        const result = runs([
            box(0, 'Claude'),
            box(1, 'Slack'),
            box(2, null, true),
            box(3, null, true),
        ]);
        expect(result.map((r) => r.kind)).toEqual(['labelled', 'labelled', 'idle']);
        expect(result[2]).toMatchObject({ top: 50, height: 50, label: null });
    });

    it('still splits by app under an entry, without labels', () => {
        const entry = { top: 0, height: 75 } as DayEvent;
        const result = runs([box(0, 'Claude'), box(1, 'Slack'), box(2, 'Slack')], [entry]);
        expect(result.map((r) => [r.kind, r.top, r.height])).toEqual([
            ['active', 0, 25],
            ['active', 25, 50],
        ]);
    });

    it('does not label activity under an entry', () => {
        const entry = { top: 25, height: 25 } as DayEvent;
        const result = runs([box(0, 'Claude'), box(1, 'Claude'), box(2, 'Claude')], [entry]);
        expect(result.map((r) => r.kind)).toEqual(['labelled', 'active', 'labelled']);
        expect(result[1]!.label).toBeNull();
    });

    it('does not merge boxes with a gap between them', () => {
        const later = { ...box(2, 'Claude'), top: 60 };
        expect(runs([box(0, 'Claude'), later])).toHaveLength(2);
    });
});
