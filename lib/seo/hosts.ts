/** Hostname only (no port). */
export function normalizeHostname(host: string | null | undefined): string {
    if (!host) {
        return '';
    }
    const trimmed = host.split(',')[0]?.trim() ?? '';
    const withoutPort = trimmed.split(':')[0] ?? '';
    return withoutPort.toLowerCase();
}

/** Production hosts that may be indexed by search engines. */
export function isProductionSeoHost(host: string | null | undefined): boolean {
    const hostname = normalizeHostname(host);
    return hostname === 'tevu.app' || hostname === 'www.tevu.app';
}

/**
 * Staging, previews, and local dev must not be indexed.
 * Matches dev.tevu.app, *.vercel.app, and localhost by default.
 */
export function shouldNoIndexSeoHost(host: string | null | undefined): boolean {
    const hostname = normalizeHostname(host);
    if (!hostname) {
        return true;
    }
    if (isProductionSeoHost(hostname)) {
        return false;
    }
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
        return true;
    }
    if (hostname === 'dev.tevu.app') {
        return true;
    }
    if (hostname.endsWith('.vercel.app')) {
        return true;
    }
    return true;
}

export function hostFromForwardedHeaders(forwardedHost: string | null | undefined, host: string | null | undefined): string {
    return normalizeHostname(forwardedHost) || normalizeHostname(host);
}