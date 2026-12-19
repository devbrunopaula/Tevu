export class PasskeyError extends Error {
    readonly code: string;
    readonly status: number;

    constructor(code: string, status: number) {
        super(code);
        this.name = 'PasskeyError';
        this.code = code;
        this.status = status;
    }
}

export function passkeyJson(body: unknown, status = 200): Response {
    return Response.json(body, {
        status,
        headers: { 'cache-control': 'no-store' },
    });
}

export function passkeyErrorResponse(error: unknown): Response {
    if (error instanceof PasskeyError) {
        return passkeyJson({ error: error.code }, error.status);
    }
    return passkeyJson({ error: 'passkey_failed' }, 500);
}
