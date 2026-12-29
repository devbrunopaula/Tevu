import { MOTIVE_API_BASE, MOTIVE_TOKEN_URL, type MotiveConfig } from '@/lib/integrations/motive/config';

export type MotiveTokenResponse = {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
    token_type?: string;
    scope?: string;
    error?: string;
    error_description?: string;
};

export class MotiveApiError extends Error {
    status: number;
    code: string;

    constructor(message: string, status: number, code: string) {
        super(message);
        this.name = 'MotiveApiError';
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

export async function exchangeMotiveToken(
    config: MotiveConfig,
    body: Record<string, string>,
    fetchImpl: typeof fetch = fetch,
): Promise<MotiveTokenResponse> {
    const params = new URLSearchParams({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        redirect_uri: config.redirectUri,
        ...body,
    });
    const response = await fetchImpl(MOTIVE_TOKEN_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
        body: params.toString(),
    });
    const payload = (await readJson(response)) as MotiveTokenResponse | null;
    if (!response.ok || !payload?.access_token) {
        const code = payload?.error ?? `http_${response.status}`;
        if (code === 'invalid_scope') {
            console.error(
                'Motive returned invalid_scope. MOTIVE_SCOPES is joined with a space by default. If Motive expects a different separator, set MOTIVE_SCOPE_SEPARATOR and retry.',
            );
        }
        throw new MotiveApiError(payload?.error_description || payload?.error || 'Motive token exchange failed.', response.status, code);
    }
    return payload;
}

export async function motiveGetJson(
    accessToken: string,
    path: string,
    query: Record<string, string> = {},
    fetchImpl: typeof fetch = fetch,
): Promise<unknown> {
    const url = new URL(path.startsWith('http') ? path : `${MOTIVE_API_BASE}${path}`);
    for (const [key, value] of Object.entries(query)) {
        url.searchParams.set(key, value);
    }

    let attempt = 0;
    while (attempt < 5) {
        const response = await fetchImpl(url.toString(), {
            headers: { authorization: `Bearer ${accessToken}`, accept: 'application/json' },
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
            throw new MotiveApiError(`Motive rejected the token for ${path}.`, 401, 'unauthorized');
        }
        if (response.status === 403) {
            throw new MotiveApiError(`Motive did not authorize ${path}.`, 403, 'not_authorized');
        }
        if (!response.ok) {
            throw new MotiveApiError(`Motive request failed for ${path}.`, response.status, `http_${response.status}`);
        }
        return payload;
    }
    throw new MotiveApiError(`Motive rate limit persisted for ${path}.`, 429, 'rate_limited');
}

function asRecord(value: unknown): Record<string, unknown> | null {
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function collectionFrom(payload: unknown, keys: string[]): Record<string, unknown>[] {
    if (Array.isArray(payload)) {
        return payload.filter((row): row is Record<string, unknown> => Boolean(asRecord(row)));
    }
    const root = asRecord(payload);
    if (!root) {
        return [];
    }
    for (const key of keys) {
        const value = root[key];
        if (Array.isArray(value)) {
            return value
                .map((row) => {
                    const record = asRecord(row);
                    if (!record) {
                        return null;
                    }
                    const nested =
                        asRecord(record[key.replace(/s$/, '')]) ??
                        asRecord(record.vehicle) ??
                        asRecord(record.fuel_purchase) ??
                        asRecord(record.company) ??
                        asRecord(record.user) ??
                        asRecord(record.driving_period) ??
                        asRecord(record.fault_code) ??
                        asRecord(record.inspection_report) ??
                        asRecord(record.ifta_trip);
                    return nested ?? record;
                })
                .filter((row): row is Record<string, unknown> => Boolean(row));
        }
    }
    return [];
}

export async function motivePaginate(
    accessToken: string,
    path: string,
    collectionKeys: string[],
    extraQuery: Record<string, string> = {},
    fetchImpl: typeof fetch = fetch,
): Promise<Record<string, unknown>[]> {
    const rows: Record<string, unknown>[] = [];
    let page = 1;
    const perPage = 100;
    while (page <= 50) {
        const payload = await motiveGetJson(
            accessToken,
            path,
            { ...extraQuery, per_page: String(perPage), page_no: String(page) },
            fetchImpl,
        );
        const batch = collectionFrom(payload, collectionKeys);
        rows.push(...batch);
        const root = asRecord(payload);
        const pagination = asRecord(root?.pagination);
        const total = typeof pagination?.total === 'number' ? pagination.total : null;
        if (batch.length < perPage || (total != null && rows.length >= total)) {
            break;
        }
        page += 1;
    }
    return rows;
}

export async function motivePostQuery(accessToken: string, url: string, fetchImpl: typeof fetch = fetch): Promise<{ ok: boolean; status: number }> {
    const response = await fetchImpl(url, {
        method: 'POST',
        headers: { authorization: `Bearer ${accessToken}`, accept: 'application/json' },
    });
    return { ok: response.ok, status: response.status };
}

export function firstCompany(payload: unknown): { id: string | null; name: string | null } {
    const companies = collectionFrom(payload, ['companies', 'company']);
    const first = companies[0] ?? asRecord(payload);
    if (!first) {
        return { id: null, name: null };
    }
    const id = first.id != null ? String(first.id) : null;
    const name = typeof first.name === 'string' ? first.name : typeof first.company_name === 'string' ? first.company_name : null;
    return { id, name };
}
