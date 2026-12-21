const LAST_RELOAD_KEY = 'solidtime:stale-assets-reload';
const MIN_RELOAD_INTERVAL_MS = 10_000;

function readLastReload(): number {
    try {
        return Number(window.sessionStorage.getItem(LAST_RELOAD_KEY) ?? 0);
    } catch {
        return 0;
    }
}

function writeLastReload(timestamp: number): void {
    try {
        window.sessionStorage.setItem(LAST_RELOAD_KEY, String(timestamp));
    } catch {
        // Without storage the interval check cannot work, so reloading may repeat.
    }
}

/**
 * After a deploy, a tab still running the previous build asks for chunks that are gone.
 * Vite reports that as `vite:preloadError`; reload once so the tab picks up the new build.
 * A second failure within a few seconds is left to surface, so a chunk that is really
 * missing does not cause a reload loop.
 */
export function reloadOnStaleAssets(): () => void {
    const onPreloadError = (event: Event): void => {
        const now = Date.now();
        if (now - readLastReload() < MIN_RELOAD_INTERVAL_MS) {
            return;
        }

        event.preventDefault();
        writeLastReload(now);
        window.location.reload();
    };

    window.addEventListener('vite:preloadError', onPreloadError);

    return () => window.removeEventListener('vite:preloadError', onPreloadError);
}
