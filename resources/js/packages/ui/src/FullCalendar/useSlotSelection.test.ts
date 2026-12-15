import { computed, defineComponent, ref } from 'vue';
import { mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getLocalizedDayJs } from '../utils/time';
import { SLOT_HEIGHT } from './calendarTypes';
import { useSlotSelection } from './useSlotSelection';

const dayStr = '2026-12-10';
const toPixels = (minutes: number) => (minutes / 15) * SLOT_HEIGHT;
const wrappers: VueWrapper[] = [];

afterEach(() => {
    for (const wrapper of wrappers.splice(0)) wrapper.unmount();
});

function setupSelection(edgeTimes: string[]) {
    const edges = edgeTimes.map((value) => {
        const time = getLocalizedDayJs(`${dayStr}T${value}Z`);
        return { time, minutes: time.hour() * 60 + time.minute() + time.second() / 60 };
    });
    const complete = vi.fn();
    let selection!: ReturnType<typeof useSlotSelection>;
    const wrapper = mount(
        defineComponent({
            setup() {
                selection = useSlotSelection({
                    calendarSettings: ref({
                        snapMinutes: 15,
                        startHour: 0,
                        endHour: 24,
                        slotMinutes: 15,
                        eventTimeDisplay: 'duration',
                        groupActivity: true,
                    }),
                    viewDays: computed(() => [getLocalizedDayJs(`${dayStr}T00:00:00Z`)]),
                    totalGridHeight: computed(() => toPixels(1440)),
                    pixelsToMinutesFromMidnight: (px) => (px / SLOT_HEIGHT) * 15,
                    getDayFromClientX: () => dayStr,
                    clientYToGridPixels: (y) => y,
                    onSelectionComplete: complete,
                    findEdge: (_, minutes) =>
                        edges.find((edge) => Math.abs(toPixels(edge.minutes - minutes)) <= 8) ??
                        null,
                });
                return () => null;
            },
        })
    );
    wrappers.push(wrapper);

    return {
        complete,
        selection,
        drag(from: number, to: number) {
            selection.onSlotPointerDown({
                button: 0,
                target: document.createElement('div'),
                clientX: 0,
                clientY: toPixels(from),
                preventDefault() {},
            } as unknown as PointerEvent);
            document.dispatchEvent(
                new PointerEvent('pointermove', { clientX: 0, clientY: toPixels(to) })
            );
        },
    };
}

describe('useSlotSelection edge snapping', () => {
    it.each([
        [607.5, 620],
        [620, 607.5],
    ])('selects a short gap exactly when dragging from %s to %s', (from, to) => {
        const { complete, selection, drag } = setupSelection(['10:07:30', '10:20:00']);
        drag(from, to);
        const range = selection.liveSelectionRange.value!;
        expect(range.start.format('HH:mm:ss')).toBe('10:07:30');
        expect(range.end.format('HH:mm:ss')).toBe('10:20:00');
        expect(selection.selectionHeight.value).toBeCloseTo(toPixels(12.5));
        document.dispatchEvent(new PointerEvent('pointerup'));
        expect(complete).toHaveBeenCalledWith(range.start.utc(), range.end.utc());
    });

    it('allows a snapped anchor to end at the next grid boundary', () => {
        const { selection, drag } = setupSelection(['10:07:30']);
        drag(607.5, 615);
        expect(selection.liveSelectionRange.value!.end.format('HH:mm:ss')).toBe('10:15:00');
    });

    it('keeps grid snapping when no neighbouring edges are present', () => {
        const { selection, drag } = setupSelection([]);
        drag(601, 619);
        expect(selection.liveSelectionRange.value!.start.format('HH:mm:ss')).toBe('10:00:00');
        expect(selection.liveSelectionRange.value!.end.format('HH:mm:ss')).toBe('10:30:00');
    });
});
