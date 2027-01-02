/** Live routes on the public API (path suffix after `/api/v1`). */
export const LIVE_API_SUFFIXES = [
    '',
    '/openapi.json',
    '/loads',
    '/loads/{id}',
    '/loads/{id}/documents',
    '/profit-map',
    '/freight-intel/calculate',
    '/freight-intel/in-out',
    '/freight-intel/market',
    '/cost-profile',
    '/ifta/smart-optimize',
    '/ifta/reports',
    '/ifta/reports/{quarter}',
    '/fuel/purchases',
    '/telematics/gps',
    '/integrations',
    '/integrations/{slug}',
    '/integrations/motive/locations',
    '/integrations/motive/hos',
    '/integrations/motive/drivers',
    '/dashboard/summary',
    '/reports/summary',
    '/reports/sheets',
    '/reports/export',
    '/billing/subscription',
    '/billing/invoices',
    '/billing/payment-methods',
    '/contacts/{id}',
] as const;

export type ApiStatusPayload = {
    name: string;
    version: string;
    status: 'operational' | 'degraded' | 'maintenance';
    base_url: string;
    docs_url: string;
    openapi_url: string;
    live_endpoints: string[];
};

export function apiOriginFromRequest(request: Pick<Request, 'url'>): string {
    try {
        const origin = new URL(request.url).origin;
        if (!origin || origin === 'null') {
            return 'https://tevu.app';
        }
        return origin;
    } catch {
        return 'https://tevu.app';
    }
}

export function buildApiStatusPayload(request: Pick<Request, 'url'>): ApiStatusPayload {
    const origin = apiOriginFromRequest(request);
    const base = `${origin}/api/v1`;
    const live_endpoints = LIVE_API_SUFFIXES.map((suffix) => {
        if (!suffix) {
            return base;
        }
        return `${base}${suffix}`;
    });
    return {
        name: 'Tevu Public API',
        version: 'v1',
        status: 'operational',
        base_url: base,
        docs_url: `${origin}/docs`,
        openapi_url: `${base}/openapi.json`,
        live_endpoints,
    };
}