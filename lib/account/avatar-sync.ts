/**
 * Keeps the top-bar avatar in step with a profile photo change on the same frame.
 * The header is a layout client component, so a server refresh can land later.
 * Until that newer signed URL arrives, the staged override is what the bar shows.
 */

export const AVATAR_UPDATED_EVENT = 'tevu:avatar-updated';

export type AvatarOverride = {
    url: string | null;
    version: number;
};

let staged: AvatarOverride | null = null;

export function cacheBustAvatarUrl(url: string | null | undefined, version: number | string = Date.now()): string | null {
    if (typeof url !== 'string') {
        return null;
    }
    const trimmed = url.trim();
    if (!trimmed) {
        return null;
    }
    const versionText = String(version);
    try {
        const parsed = new URL(trimmed);
        parsed.searchParams.set('v', versionText);
        return parsed.toString();
    } catch {
        const hashIndex = trimmed.indexOf('#');
        const hash = hashIndex >= 0 ? trimmed.slice(hashIndex) : '';
        const withoutHash = hashIndex >= 0 ? trimmed.slice(0, hashIndex) : trimmed;
        const queryIndex = withoutHash.indexOf('?');
        const path = queryIndex >= 0 ? withoutHash.slice(0, queryIndex) : withoutHash;
        const query = queryIndex >= 0 ? withoutHash.slice(queryIndex + 1) : '';
        const params = new URLSearchParams(query);
        params.set('v', versionText);
        return `${path}?${params.toString()}${hash}`;
    }
}

export function readAvatarVersion(url: string | null | undefined): number | null {
    if (!url) {
        return null;
    }
    const match = /[?&]v=(\d+)/.exec(url);
    if (!match) {
        return null;
    }
    const value = Number(match[1]);
    return Number.isSafeInteger(value) ? value : null;
}

/**
 * Prefer a staged upload or removal until the server sends a signed URL
 * minted after that change. A refresh that was already in flight stays older
 * and cannot paint the previous photo back over the new one.
 */
export function chooseAvatarUrl(serverUrl: string | null | undefined, override: AvatarOverride | null): string | null {
    const server = typeof serverUrl === 'string' && serverUrl.trim() ? serverUrl : null;
    if (!override) {
        return server;
    }
    const serverVersion = readAvatarVersion(server);
    if (serverVersion !== null && serverVersion > override.version) {
        return server;
    }
    return override.url;
}

export function stageAvatarOverride(override: AvatarOverride | null) {
    staged = override;
}

export function readStagedAvatar(): AvatarOverride | null {
    return staged;
}

export function resetAvatarSyncForTests() {
    staged = null;
}

export function readAvatarUpdatedDetail(detail: unknown): AvatarOverride | null {
    if (!detail || typeof detail !== 'object') {
        return null;
    }
    const record = detail as { avatarUrl?: unknown; version?: unknown };
    const explicitVersion = typeof record.version === 'number' && Number.isFinite(record.version) ? record.version : null;
    if (record.avatarUrl === null) {
        return { url: null, version: explicitVersion ?? Date.now() };
    }
    if (typeof record.avatarUrl !== 'string') {
        return null;
    }
    const urlVersion = readAvatarVersion(record.avatarUrl);
    const version = explicitVersion ?? urlVersion;
    if (version === null) {
        return null;
    }
    const url = urlVersion === version ? record.avatarUrl.trim() : cacheBustAvatarUrl(record.avatarUrl, version);
    if (!url) {
        return null;
    }
    return { url, version };
}

function dispatchAvatarUpdated(override: AvatarOverride) {
    const target = globalThis.window;
    if (!target) {
        return;
    }
    target.dispatchEvent(
        new CustomEvent(AVATAR_UPDATED_EVENT, {
            detail: { avatarUrl: override.url, version: override.version },
        }),
    );
}

/** Publish the photo the top bar, dropdown, and profile card should show right now. */
export function publishAvatarUpdated(avatarUrl: string | null, version = Date.now()): string | null {
    if (avatarUrl === null) {
        const override = { url: null, version };
        staged = override;
        dispatchAvatarUpdated(override);
        return null;
    }
    const next = cacheBustAvatarUrl(avatarUrl, version);
    if (!next) {
        return null;
    }
    const override = { url: next, version };
    staged = override;
    dispatchAvatarUpdated(override);
    return next;
}
