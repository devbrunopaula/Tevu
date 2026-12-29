import {
    QUICKBOOKS_MINOR_VERSION,
    QUICKBOOKS_REVOKE_URL,
    QUICKBOOKS_TOKEN_URL,
    type QuickBooksConfig,
} from '@/lib/integrations/quickbooks/config';

export type QuickBooksTokenResponse = {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
    x_refresh_token_expires_in?: number;
    token_type?: string;
    error?: string;
    error_description?: string;
};

export class QuickBooksApiError extends Error {
    status: number;
    code: string;

    constructor(message: string, status: number, code: string) {
        super(message);
        this.name = 'QuickBooksApiError';
        this.status = status;
        this.code = code;
    }
}

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

async function readJson(response: Response): Promise<unknown> {
    try {
        return await response.json();
    } catch {
        return null;
    }
}

function basicAuth(config: QuickBooksConfig): string {
    return Buffer.from(`${config.clientId}:${config.clientSecret}`, 'utf8').toString('base64');
}

export function qboFaultMessage(payload: unknown): { message: string; code: string } {
    const root = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : null;
    const fault = root?.Fault && typeof root.Fault === 'object' ? (root.Fault as Record<string, unknown>) : null;
    const errors = Array.isArray(fault?.Error) ? fault.Error : [];
    const first = errors[0] && typeof errors[0] === 'object' ? (errors[0] as Record<string, unknown>) : null;
    const message =
        (typeof first?.Detail === 'string' && first.Detail) ||
        (typeof first?.Message === 'string' && first.Message) ||
        (typeof root?.error_description === 'string' && root.error_description) ||
        (typeof root?.error === 'string' && root.error) ||
        'QuickBooks request failed.';
    const code = typeof first?.code === 'string' ? first.code : typeof root?.error === 'string' ? root.error : 'qbo_error';
    return { message, code };
}

export async function exchangeQuickBooksToken(
    config: QuickBooksConfig,
    body: Record<string, string>,
    fetchImpl: typeof fetch = fetch,
): Promise<QuickBooksTokenResponse> {
    const params = new URLSearchParams(body);
    if (body.grant_type === 'authorization_code') {
        params.set('redirect_uri', config.redirectUri);
    }
    const response = await fetchImpl(QUICKBOOKS_TOKEN_URL, {
        method: 'POST',
        headers: {
            authorization: `Basic ${basicAuth(config)}`,
            accept: 'application/json',
            'content-type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
    });
    const payload = (await readJson(response)) as QuickBooksTokenResponse | null;
    if (!response.ok || !payload?.access_token) {
        const code = payload?.error ?? `http_${response.status}`;
        throw new QuickBooksApiError(payload?.error_description || payload?.error || 'QuickBooks token exchange failed.', response.status, code);
    }
    return payload;
}

export async function revokeQuickBooksToken(config: QuickBooksConfig, token: string, fetchImpl: typeof fetch = fetch): Promise<void> {
    await fetchImpl(QUICKBOOKS_REVOKE_URL, {
        method: 'POST',
        headers: {
            authorization: `Basic ${basicAuth(config)}`,
            accept: 'application/json',
            'content-type': 'application/json',
        },
        body: JSON.stringify({ token }),
    });
}

export async function qboRequest(input: {
    config: QuickBooksConfig;
    accessToken: string;
    realmId: string;
    method?: string;
    path: string;
    query?: Record<string, string>;
    body?: unknown;
    fetchImpl?: typeof fetch;
}): Promise<unknown> {
    const fetchImpl = input.fetchImpl ?? fetch;
    const url = new URL(`${input.config.apiBase}/v3/company/${encodeURIComponent(input.realmId)}${input.path}`);
    url.searchParams.set('minorversion', QUICKBOOKS_MINOR_VERSION);
    for (const [key, value] of Object.entries(input.query ?? {})) {
        url.searchParams.set(key, value);
    }

    let attempt = 0;
    while (attempt < 5) {
        const response = await fetchImpl(url.toString(), {
            method: input.method ?? 'GET',
            headers: {
                authorization: `Bearer ${input.accessToken}`,
                accept: 'application/json',
                ...(input.body !== undefined ? { 'content-type': 'application/json' } : {}),
            },
            body: input.body !== undefined ? JSON.stringify(input.body) : undefined,
        });
        if (response.status === 429 || response.status >= 500) {
            const retryAfter = Number(response.headers.get('retry-after'));
            const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 400 * 2 ** attempt;
            await sleep(waitMs);
            attempt += 1;
            continue;
        }
        const payload = await readJson(response);
        if (response.status === 401) {
            throw new QuickBooksApiError('QuickBooks rejected the token.', 401, 'unauthorized');
        }
        if (!response.ok) {
            const fault = qboFaultMessage(payload);
            throw new QuickBooksApiError(fault.message, response.status, fault.code);
        }
        return payload;
    }
    throw new QuickBooksApiError('QuickBooks rate limit persisted.', 429, 'rate_limited');
}

export async function qboQuery(
    config: QuickBooksConfig,
    accessToken: string,
    realmId: string,
    query: string,
    fetchImpl: typeof fetch = fetch,
): Promise<Record<string, unknown>[]> {
    const payload = await qboRequest({
        config,
        accessToken,
        realmId,
        path: '/query',
        query: { query },
        fetchImpl,
    });
    const root = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : null;
    const response = root?.QueryResponse && typeof root.QueryResponse === 'object' ? (root.QueryResponse as Record<string, unknown>) : null;
    if (!response) {
        return [];
    }
    for (const value of Object.values(response)) {
        if (Array.isArray(value)) {
            return value.filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === 'object');
        }
    }
    return [];
}

export function parseAttachableUpload(payload: unknown): Record<string, unknown> | null {
    const root = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : null;
    if (root?.Attachable && typeof root.Attachable === 'object') {
        return root.Attachable as Record<string, unknown>;
    }
    const responses = Array.isArray(root?.AttachableResponse) ? root.AttachableResponse : [];
    for (const entry of responses) {
        if (!entry || typeof entry !== 'object') {
            continue;
        }
        const attachable = (entry as { Attachable?: unknown }).Attachable;
        if (attachable && typeof attachable === 'object') {
            return attachable as Record<string, unknown>;
        }
    }
    return null;
}

export async function qboUploadAttachable(input: {
    config: QuickBooksConfig;
    accessToken: string;
    realmId: string;
    fileName: string;
    contentType: string;
    bytes: Buffer;
    entityType: string;
    entityId: string;
    fetchImpl?: typeof fetch;
}): Promise<Record<string, unknown> | null> {
    const fetchImpl = input.fetchImpl ?? fetch;
    const url = new URL(`${input.config.apiBase}/v3/company/${encodeURIComponent(input.realmId)}/upload`);
    url.searchParams.set('minorversion', QUICKBOOKS_MINOR_VERSION);
    let attempt = 0;
    while (attempt < 5) {
    const metadata = {
        AttachableRef: [{ EntityRef: { type: input.entityType, value: input.entityId } }],
        FileName: input.fileName,
        ContentType: input.contentType,
    };
    const boundary = `tevu${Date.now()}`;
    const preamble = `--${boundary}\r\nContent-Disposition: form-data; name="file_metadata_0"\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Disposition: form-data; name="file_content_0"; filename="${input.fileName}"\r\nContent-Type: ${input.contentType}\r\n\r\n`;
    const closing = `\r\n--${boundary}--\r\n`;
    const body = Buffer.concat([Buffer.from(preamble, 'utf8'), input.bytes, Buffer.from(closing, 'utf8')]);
    const response = await fetchImpl(url.toString(), {
        method: 'POST',
        headers: {
            authorization: `Bearer ${input.accessToken}`,
            accept: 'application/json',
            'content-type': `multipart/form-data; boundary=${boundary}`,
        },
        body,
    });
    if (response.status === 429 || response.status >= 500) {
        const retryAfter = Number(response.headers.get('retry-after'));
        const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 400 * 2 ** attempt;
        await sleep(waitMs);
        attempt += 1;
        continue;
    }
    const payload = await readJson(response);
    if (!response.ok) {
        const fault = qboFaultMessage(payload);
        throw new QuickBooksApiError(fault.message, response.status, fault.code);
    }
    return parseAttachableUpload(payload);
    }
    throw new QuickBooksApiError('QuickBooks rate limit persisted.', 429, 'rate_limited');
}
