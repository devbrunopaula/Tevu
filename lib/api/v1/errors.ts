import type { ZodError } from 'zod';

export function apiError(status: number, code: string, message: string, headers?: HeadersInit): Response {
    return Response.json({ error: { code, message } }, { status, headers: { 'cache-control': 'no-store', ...Object.fromEntries(new Headers(headers)) } });
}

export function validationError(error: ZodError): Response {
    return Response.json(
        {
            error: {
                code: 'invalid_request',
                message: 'Check the request fields.',
                details: error.issues.map((issue) => ({
                    path: issue.path.join('.') || 'body',
                    message: issue.message,
                })),
            },
        },
        { status: 400, headers: { 'cache-control': 'no-store' } },
    );
}

export function rateLimitHeaders(limit: number, remaining: number, resetSeconds: number, retry = false): Record<string, string> {
    const headers: Record<string, string> = {
        'RateLimit-Limit': String(limit),
        'RateLimit-Remaining': String(Math.max(0, remaining)),
        'RateLimit-Reset': String(resetSeconds),
    };
    if (retry) {
        headers['Retry-After'] = String(resetSeconds);
    }
    return headers;
}
