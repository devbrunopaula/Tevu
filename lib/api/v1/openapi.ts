import { PUBLIC_API_BASE_URL } from '@/lib/api/v1/types';
import { openApiComponents } from '@/lib/api/v1/openapi-components';
import { openApiPaths } from '@/lib/api/v1/openapi-paths';

/** Spec server URL follows the caller so docs on each host test that host. */
export function openApiServerUrl(request: Pick<Request, 'url'>): string {
    try {
        const origin = new URL(request.url).origin;
        if (!origin || origin === 'null') {
            return PUBLIC_API_BASE_URL;
        }
        return `${origin}/api/v1`;
    } catch {
        return PUBLIC_API_BASE_URL;
    }
}

export const openApiDocument = {
    openapi: '3.1.0',
    info: {
        title: 'Tevu Public API',
        version: '1.0.0',
        description:
            'Tevu Inc. REST API for loads, Profit Map, Freight Intel, Cost Per Mile, fuel, ELD ingestion, IFTA, settlements, equipment and maintenance, the company audit log, and webhooks. Operations marked **Live** are available today; **Planned** operations are documented for roadmap visibility. Admin Console read endpoints under /admin require a signed-in platform staff session. Tenant API keys cannot call them.',
        contact: {
            name: 'Tevu Inc.',
            url: 'https://tevu.app',
            email: 'api@tevu.app',
        },
        license: {
            name: 'Proprietary',
            url: 'https://tevu.app/terms',
        },
    },
    servers: [{ url: PUBLIC_API_BASE_URL, description: 'Production' }],
    security: [{ bearerAuth: [] }],
    tags: [
        { name: 'System', description: 'Discovery and specification. **Live**', 'x-status': 'live' },
        { name: 'Loads', description: 'Freight loads for your company. **Live**', 'x-status': 'live' },
        { name: 'Profit Map', description: 'State and lane profitability for your company. **Live**', 'x-status': 'live' },
        { name: 'Freight Intel', description: 'Load Calculator, in-and-out state scores, and market heat. **Live**', 'x-status': 'live' },
        { name: 'Documents', description: 'Rate confirmations, BOLs, and PODs on loads. **Live**', 'x-status': 'live' },
        { name: 'Cost Per Mile', description: 'Company Cost Per Mile profile used by Profit Map. **Live**', 'x-status': 'live' },
        { name: 'Fuel', description: 'Fuel entries, receipt OCR, and MPG summaries. **Planned**', 'x-status': 'planned' },
        { name: 'ELD Ingestion', description: 'FMCSA CSV and ELD PDF imports. **Planned**', 'x-status': 'planned' },
        { name: 'IFTA', description: 'Smart fuel optimization, quarterly reports, and filings. Smart optimize is **Live**.', 'x-status': 'live' },
        { name: 'Telematics', description: 'GPS breadcrumbs from hardware trackers. **Live**', 'x-status': 'live' },
        { name: 'Settlements', description: 'Driver settlements, pay plans, and deductions. **Live**', 'x-status': 'live' },
        { name: 'Equipment', description: 'Trucks, trailers, maintenance logs, PM schedules, and DVIR inspections. **Live**', 'x-status': 'live' },
        { name: 'Integrations', description: 'Marketplace connection status for the company. Tokens are never returned. **Live**', 'x-status': 'live' },
        { name: 'Reports', description: 'Company performance reports, sheet rows, and exports. **Live**', 'x-status': 'live' },
        { name: 'Billing', description: 'Company subscription, invoices, and payment methods. **Live**', 'x-status': 'live' },
        { name: 'Audit Log', description: 'Company activity visible to the account. **Live**', 'x-status': 'live' },
        { name: 'Admin Console', description: 'Platform staff reads. Requires a staff session, not a tenant API key. **Live**', 'x-status': 'live' },
        { name: 'Contacts', description: 'Company contact directory. **Live**', 'x-status': 'live' },
        { name: 'Webhooks', description: 'Signed outbound event delivery. **Planned**', 'x-status': 'planned' },
    ],
    components: openApiComponents,
    paths: openApiPaths,
} as const;