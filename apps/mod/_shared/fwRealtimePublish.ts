import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

type HubLike = {
    publish: (target: { userId?: string; channel: string }, event: string, data: unknown) => void;
};

let hubPromise: Promise<HubLike | null> | null = null;

/** Parse master switch realtime dari env proses Node. */
function isRealtimeEnabledInEnv(): boolean {
    const raw = (process.env.FW_REALTIME_ENABLED ?? '').trim().toLowerCase();

    return raw === '1' || raw === 'true' || raw === 'yes' || raw === 'on';
}

/** Resolve path modul hub API (dev tsx / artifact build). */
function resolveHubModulePath(): string | null {
    const here = dirname(fileURLToPath(import.meta.url));
    const candidates = [
        join(here, '..', '..', 'api', 'src', 'services', 'realtime', 'realtimeHub.ts'),
        join(here, '..', '..', 'api', 'services', 'realtime', 'realtimeHub.js'),
        join(here, '..', '..', '..', 'artifact', 'api', 'services', 'realtime', 'realtimeHub.js'),
    ];
    for (const p of candidates) {
        if (existsSync(p)) {
            return p;
        }
    }

    return null;
}

/** Muat singleton hub API — cache promise agar publish async ringan. */
async function loadHub(): Promise<HubLike | null> {
    if (!isRealtimeEnabledInEnv()) {
        return null;
    }
    if (hubPromise !== null) {
        return hubPromise;
    }
    hubPromise = (async () => {
        const filePath = resolveHubModulePath();
        if (filePath === null) {
            return null;
        }
        const mod = (await import(pathToFileURL(filePath).href)) as {
            getRealtimeHub?: () => HubLike;
        };
        if (typeof mod.getRealtimeHub !== 'function') {
            return null;
        }

        return mod.getRealtimeHub();
    })();

    return hubPromise;
}

/**
 * Publish event realtime ke user/channel — no-op bila FW_REALTIME_ENABLED=false
 * atau hub belum tersedia (dev tanpa build API).
 */
export function publishFwRealtimeEvent(
    target: { userId?: string; channel: string },
    event: string,
    data: unknown,
): void {
    void loadHub()
        .then((hub) => {
            if (hub === null) {
                return;
            }
            hub.publish(target, event, data);
        })
        .catch(() => {
            /* abaikan — fallback polling HTTP di Vue */
        });
}

/** Reset cache hub — unit test. */
export function resetFwRealtimePublishCacheForTests(): void {
    hubPromise = null;
}
