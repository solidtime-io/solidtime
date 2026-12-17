import { describe, expect, it } from 'vitest';
import dayjs from 'dayjs';
import { scrollMinutesBefore } from './scrollPosition';

describe('scrollMinutesBefore', () => {
    it('is an hour before the time', () => {
        expect(scrollMinutesBefore(dayjs('2026-12-13T14:30:00'))).toBe(13 * 60 + 30);
    });

    it('stays at the start of the day for times shortly after midnight', () => {
        expect(scrollMinutesBefore(dayjs('2026-12-13T00:50:00'))).toBe(0);
    });
});
