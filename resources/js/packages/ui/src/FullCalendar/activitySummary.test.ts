import { describe, expect, it } from 'vitest';
import { parseActivityPeriods, summarizeActivity } from './activitySummary';

const at = (minutes: number) => new Date(Date.UTC(2026, 0, 5, 9, minutes)).toISOString();
const ms = (minutes: number) => Date.UTC(2026, 0, 5, 9, minutes);

describe('summarizeActivity', () => {
    const periods = parseActivityPeriods([
        {
            start: at(0),
            end: at(10),
            isIdle: false,
            windowActivities: [
                { appName: 'Code', label: null, count: 8 },
                { appName: 'Slack', label: null, count: 2 },
            ],
        },
        { start: at(10), end: at(20), isIdle: true },
        {
            start: at(20),
            end: at(30),
            isIdle: false,
            windowActivities: [{ appName: 'Slack', label: null, count: 10 }],
        },
    ]);

    it('weights apps by how much of each period is inside the range', () => {
        // All of the first period, half of the last
        const summary = summarizeActivity(periods, ms(0), ms(25));
        expect(summary.activeSeconds).toBe(15 * 60);
        expect(summary.activities.map((a) => [a.appName, a.share])).toEqual([
            ['Code', 8 / 15],
            ['Slack', 7 / 15],
        ]);
    });

    it('leaves idle time out', () => {
        expect(summarizeActivity(periods, ms(10), ms(20))).toEqual({
            activeSeconds: 0,
            activities: [],
        });
    });
});
