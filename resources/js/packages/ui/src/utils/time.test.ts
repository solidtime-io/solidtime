import { afterEach, describe, expect, test, vi } from 'vitest';
import {
    formatHumanReadableDuration,
    formatMonth,
    formatReportingDuration,
    formatWeekRange,
    getLocalizedDayJsFromMinutes,
    getWeekStartForDate,
    parseLocalDate,
} from './time';

const seconds = 14 * 3600 + 45 * 60 + 6; // 14h 45m 06s

describe('formatHumanReadableDuration', () => {
    test('decimal', () => {
        expect(formatHumanReadableDuration(seconds, 'decimal', 'comma-point')).toBe('14.75 h');
    });

    test('hours-minutes', () => {
        expect(formatHumanReadableDuration(seconds, 'hours-minutes')).toBe('14h 45min');
    });

    test('hours-minutes-colon-separated', () => {
        expect(formatHumanReadableDuration(seconds, 'hours-minutes-colon-separated')).toBe('14:45');
    });

    test('hours-minutes-seconds-colon-separated', () => {
        expect(formatHumanReadableDuration(seconds, 'hours-minutes-seconds-colon-separated')).toBe(
            '14:45:06'
        );
    });
});

describe('formatReportingDuration', () => {
    test('decimal', () => {
        expect(formatReportingDuration(seconds, 'decimal', 'comma-point')).toBe('14.75 h');
    });

    test('hours-minutes', () => {
        expect(formatReportingDuration(seconds, 'hours-minutes')).toBe('14:45:06');
    });

    test('hours-minutes-colon-separated', () => {
        expect(formatReportingDuration(seconds, 'hours-minutes-colon-separated')).toBe('14:45:06');
    });

    test('hours-minutes-seconds-colon-separated', () => {
        expect(formatReportingDuration(seconds, 'hours-minutes-seconds-colon-separated')).toBe(
            '14:45:06'
        );
    });
});

describe('formatWeekRange', () => {
    test('renders the six days following the given first day of the week', () => {
        expect(formatWeekRange('2026-07-27', 'slash-separated-dd-mm-yyyy')).toBe(
            '27/07/2026 - 02/08/2026'
        );
    });

    test('spans a month boundary', () => {
        expect(formatWeekRange('2026-07-27')).toBe('27.7.2026 - 2.8.2026');
    });

    test('spans a year boundary', () => {
        expect(formatWeekRange('2025-12-29', 'slash-separated-dd-mm-yyyy')).toBe(
            '29/12/2025 - 04/01/2026'
        );
    });
});

describe('formatMonth', () => {
    test('renders the name of the month that the key covers', () => {
        expect(formatMonth('2001-02')).toBe('February 2001');
    });
});

describe('parseLocalDate', () => {
    afterEach(() => {
        vi.mocked(window.getTimezoneSetting).mockReturnValue('UTC');
    });

    test('parses a valid YYYY-MM-DD string in the user timezone', () => {
        vi.mocked(window.getTimezoneSetting).mockReturnValue('America/New_York');

        const parsed = parseLocalDate('2026-03-18');

        expect(parsed).not.toBeNull();
        expect(parsed!.format('YYYY-MM-DD HH:mm')).toBe('2026-03-18 00:00');
    });

    test('returns null for missing, malformed, or impossible dates', () => {
        expect(parseLocalDate(null)).toBeNull();
        expect(parseLocalDate('')).toBeNull();
        expect(parseLocalDate('2026-3-18')).toBeNull();
        expect(parseLocalDate('not-a-date')).toBeNull();
        expect(parseLocalDate('2026-03-18T00:00:00Z')).toBeNull();
        expect(parseLocalDate('2026-02-30')).toBeNull();
        expect(parseLocalDate('2026-13-01')).toBeNull();
    });
});

describe('getWeekStartForDate', () => {
    afterEach(() => {
        vi.mocked(window.getWeekStartSetting).mockReturnValue('monday');
    });

    test('respects monday week start', () => {
        vi.mocked(window.getWeekStartSetting).mockReturnValue('monday');
        const date = getLocalizedDayJsFromMinutes('2026-03-18', 0);

        expect(getWeekStartForDate(date).format('YYYY-MM-DD')).toBe('2026-03-16');
    });

    test('respects sunday week start', () => {
        vi.mocked(window.getWeekStartSetting).mockReturnValue('sunday');
        const date = getLocalizedDayJsFromMinutes('2026-03-18', 0);

        expect(getWeekStartForDate(date).format('YYYY-MM-DD')).toBe('2026-03-15');
    });
});
