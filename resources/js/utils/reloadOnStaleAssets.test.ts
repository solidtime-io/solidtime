import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reloadOnStaleAssets } from './reloadOnStaleAssets';

function dispatchPreloadError(): Event {
    const event = new Event('vite:preloadError', { cancelable: true });
    window.dispatchEvent(event);
    return event;
}

describe('reloadOnStaleAssets', () => {
    const reload = vi.fn();
    let stopListening: () => void;

    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-12-21T10:00:00Z'));
        window.sessionStorage.clear();
        reload.mockReset();
        vi.spyOn(window, 'location', 'get').mockReturnValue({
            ...window.location,
            reload,
        } as Location);
        stopListening = reloadOnStaleAssets();
    });

    afterEach(() => {
        stopListening();
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it('reloads the page once when a chunk fails to load', () => {
        const event = dispatchPreloadError();

        expect(reload).toHaveBeenCalledTimes(1);
        expect(event.defaultPrevented).toBe(true);
    });

    it('lets a second failure right after a reload surface instead of looping', () => {
        dispatchPreloadError();
        reload.mockReset();

        vi.advanceTimersByTime(2_000);
        const event = dispatchPreloadError();

        expect(reload).not.toHaveBeenCalled();
        expect(event.defaultPrevented).toBe(false);
    });

    it('reloads again once the guard interval has passed', () => {
        dispatchPreloadError();
        reload.mockReset();

        vi.advanceTimersByTime(11_000);
        dispatchPreloadError();

        expect(reload).toHaveBeenCalledTimes(1);
    });
});
