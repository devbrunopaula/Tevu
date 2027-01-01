/** Public site origin for links in outbound email (no trailing slash). */
export function resolveAppOrigin(): string {
    const fromEnv = process.env.NEXT_PUBLIC_APP_URL?.trim();
    if (fromEnv) {
        return fromEnv.replace(/\/$/, '');
    }
    const vercel = process.env.VERCEL_URL?.trim();
    if (vercel) {
        return `https://${vercel.replace(/\/$/, '')}`;
    }
    return 'https://dev.tevu.app';
}

export function absoluteAppUrl(path: string): string {
    const normalized = path.startsWith('/') ? path : `/${path}`;
    return `${resolveAppOrigin()}${normalized}`;
}