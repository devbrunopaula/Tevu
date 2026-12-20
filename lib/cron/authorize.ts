const BEARER = /^Bearer\s+(\S+)\s*$/i;

function isDevRuntime(): boolean {
    if (process.env.NODE_ENV === 'development') {
        return true;
    }
    const vercelEnv = process.env.VERCEL_ENV?.trim();
    return vercelEnv === 'development' || vercelEnv === undefined;
}

export function readCronBearerToken(request: Request): string | null {
    const header = request.headers.get('authorization');
    if (!header) {
        return null;
    }
    const match = BEARER.exec(header);
    return match?.[1] ?? null;
}

/** Returns a 401 Response when the cron caller is not authorized; otherwise null. */
export function authorizeCronRequest(request: Request): Response | null {
    const secret = process.env.CRON_SECRET?.trim() ?? '';
    if (!secret) {
        if (!isDevRuntime()) {
            return Response.json({ error: 'Unauthorized' }, { status: 401 });
        }
        return null;
    }

    const token = readCronBearerToken(request);
    if (!token || token !== secret) {
        return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    return null;
}