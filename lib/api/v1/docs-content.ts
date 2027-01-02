export type EndpointStatus = 'live' | 'planned';

export type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';

export type DocsExample = {
    curl: string;
    javascript: string;
};

export type DocsEndpoint = {
    id: string;
    method: HttpMethod;
    path: string;
    title: string;
    description: string;
    status: EndpointStatus;
    scope?: string;
    requestSchema?: string;
    responseSchema?: string;
    examples: DocsExample;
};

export type DocsResourceGroup = {
    id: string;
    title: string;
    status: EndpointStatus;
    description: string;
    endpoints: DocsEndpoint[];
};

export const API_SCOPES_DOCS = [
    { id: 'loads:read', label: 'Loads: read' },
    { id: 'loads:write', label: 'Loads: write' },
    { id: 'costs:read', label: 'Cost Per Mile: read' },
    { id: 'costs:write', label: 'Cost Per Mile: write' },
    { id: 'fuel:read', label: 'Fuel: read' },
    { id: 'fuel:write', label: 'Fuel: write' },
    { id: 'eld:write', label: 'ELD: write imports' },
    { id: 'ifta:read', label: 'IFTA: read reports' },
    { id: 'telematics:write', label: 'Telematics: write GPS' },
    { id: 'settlements:read', label: 'Settlements: read' },
    { id: 'settlements:write', label: 'Settlements: write' },
    { id: 'equipment:read', label: 'Equipment: read' },
    { id: 'equipment:write', label: 'Equipment: write' },
    { id: 'freight_intel:read', label: 'Freight Intel: read' },
    { id: 'freight_intel:write', label: 'Freight Intel: write' },
    { id: 'integrations:read', label: 'Integrations: read' },
    { id: 'reports:read', label: 'Reports: read' },
    { id: 'billing:read', label: 'Billing: read' },
    { id: 'audit:read', label: 'Audit Log: read' },
    { id: 'metrics:read', label: 'Admin metrics: read' },
    { id: 'contacts:read', label: 'Contacts: read' },
    { id: 'contacts:write', label: 'Contacts: write' },
    { id: 'webhooks:manage', label: 'Webhooks: manage' },
] as const;

export const PLAN_LIMITS = [
    { plan: 'Solo', api: 'Disabled', rate: '—', keys: '—' },
    { plan: 'Fleet', api: 'Enabled', rate: '60 req / min', keys: 'Up to 3 keys' },
    { plan: 'Enterprise', api: 'Enabled', rate: '300 req / min', keys: 'Unlimited keys' },
] as const;

export const ERROR_CODES = [
    { status: 400, code: 'invalid_request', meaning: 'Malformed JSON or request validation failed (all live endpoints).' },
    { status: 401, code: 'unauthorized', meaning: 'Missing or invalid API key.' },
    { status: 401, code: 'revoked', meaning: 'The API key was revoked.' },
    { status: 401, code: 'expired', meaning: 'The API key expired.' },
    { status: 403, code: 'forbidden', meaning: 'Missing scope for this operation.' },
    { status: 403, code: 'company_paused', meaning: 'API access paused for your company.' },
    { status: 403, code: 'plan_required', meaning: 'Your plan does not include API access.' },
    { status: 404, code: 'not_found', meaning: 'Resource not found or not visible to your key.' },
    { status: 409, code: 'conflict', meaning: 'State conflict (duplicate or illegal transition).' },
    { status: 422, code: 'unprocessable', meaning: 'Planned: file/ELD/receipt parsing could not interpret the upload (not used on live load endpoints).' },
    { status: 429, code: 'rate_limited', meaning: 'Per-key rate limit exceeded; retry after Retry-After.' },
    { status: 500, code: 'internal_error', meaning: 'Unexpected server error.' },
    { status: 503, code: 'api_paused', meaning: 'Global API maintenance pause.' },
] as const;

export const WEBHOOK_EVENTS = [
    'load.created',
    'load.status_changed',
    'cost_profile.updated',
    'fuel.entry_created',
    'eld.import_completed',
    'ifta.report_ready',
    'settlement.created',
    'settlement.approved',
    'settlement.paid',
    'equipment.pm_due',
    'equipment.dvir_defect_reported',
    'equipment.repair_logged',
    'billing.subscription.updated',
    'billing.payment_failed',
    'contact.deleted',
] as const;

const loadExample = `{
  "load_number": "TVU-1042",
  "status": "booked",
  "origin_city": "Dallas",
  "origin_state": "TX",
  "destination_city": "Atlanta",
  "destination_state": "GA",
  "pickup_date": "2026-01-15",
  "linehaul_cents": 285000
}`;

const baseProd = 'https://tevu.app/api/v1';
const baseDev = 'https://dev.tevu.app/api/v1';

function ex(method: HttpMethod, path: string, body?: string, auth = true): DocsExample {
    const url = `${baseProd}${path}`;
    const headers = auth ? `-H "Authorization: Bearer tv_live_YOUR_KEY" \\\n  ` : '';
    const data = body ? `-d '${body.replace(/\n/g, '')}' \\\n  ` : '';
    const curl = `curl -s -X ${method} "${url}" \\\n  ${headers}-H "Content-Type: application/json"${body ? ` \\\n  ${data}` : ''}`;
    const init: string[] = [`method: '${method}'`];
    if (body) {
        init.push(`body: JSON.stringify(${body})`);
    }
    if (auth) {
        init.push(`headers: { Authorization: 'Bearer tv_live_YOUR_KEY', 'Content-Type': 'application/json' }`);
    }
    const javascript = `const response = await fetch('${url}', {\n  ${init.join(',\n  ')},\n});\nconst json = await response.json();\nconsole.log(json);`;
    return { curl: curl.trim(), javascript };
}

export const RESOURCE_GROUPS: DocsResourceGroup[] = [
    {
        id: 'system',
        title: 'System',
        status: 'live',
        description: 'Discovery endpoints. No API key required.',
        endpoints: [
            {
                id: 'get-status',
                method: 'GET',
                path: '/',
                title: 'API status',
                description: 'Returns service name, version, operational status, and links to docs and live routes.',
                status: 'live',
                responseSchema: `{
  "name": "Tevu Public API",
  "version": "v1",
  "status": "operational",
  "base_url": "${baseProd}",
  "docs_url": "https://tevu.app/docs",
  "openapi_url": "${baseProd}/openapi.json",
  "live_endpoints": ["..."]
}`,
                examples: ex('GET', '', undefined, false),
            },
            {
                id: 'get-openapi',
                method: 'GET',
                path: '/openapi.json',
                title: 'OpenAPI specification',
                description: 'OpenAPI 3.1 JSON document for code generation and tooling.',
                status: 'live',
                examples: ex('GET', '/openapi.json', undefined, false),
            },
        ],
    },
    {
        id: 'loads',
        title: 'Loads',
        status: 'live',
        description: 'Create, list, and update freight loads for your company.',
        endpoints: [
            {
                id: 'list-loads',
                method: 'GET',
                path: '/loads',
                title: 'List loads',
                description: 'Paginated list with optional filters on status and pickup/delivery dates.',
                status: 'live',
                scope: 'loads:read',
                responseSchema: `{ "data": [Load], "page": 1, "per_page": 25, "total": 42 }`,
                examples: ex('GET', '/loads?page=1&per_page=25'),
            },
            {
                id: 'create-load',
                method: 'POST',
                path: '/loads',
                title: 'Create load',
                description: 'Create a new load. Unknown fields are rejected.',
                status: 'live',
                scope: 'loads:write',
                requestSchema: loadExample,
                responseSchema: `{ "data": Load }`,
                examples: ex('POST', '/loads', loadExample),
            },
            {
                id: 'get-load',
                method: 'GET',
                path: '/loads/{id}',
                title: 'Get load',
                description: 'Fetch a single load by UUID.',
                status: 'live',
                scope: 'loads:read',
                examples: ex('GET', '/loads/550e8400-e29b-41d4-a716-446655440000'),
            },
            {
                id: 'patch-load',
                method: 'PATCH',
                path: '/loads/{id}',
                title: 'Update load',
                description: 'Partial update of load fields or status.',
                status: 'live',
                scope: 'loads:write',
                requestSchema: `{ "status": "picked_up" }`,
                examples: ex('PATCH', '/loads/550e8400-e29b-41d4-a716-446655440000', `{ "status": "picked_up" }`),
            },
            {
                id: 'list-documents',
                method: 'GET',
                path: '/loads/{id}/documents',
                title: 'List documents',
                description: 'Documents with short-lived signed download URLs.',
                status: 'live',
                scope: 'documents:read (today) / loads scope roadmap',
                examples: ex('GET', '/loads/550e8400-e29b-41d4-a716-446655440000/documents'),
            },
            {
                id: 'upload-document',
                method: 'POST',
                path: '/loads/{id}/documents',
                title: 'Upload document',
                description: 'JSON body with base64 file or multipart form upload.',
                status: 'live',
                scope: 'documents:write',
                requestSchema: `{
  "file_name": "ratecon.pdf",
  "mime_type": "application/pdf",
  "doc_type": "rate_confirmation",
  "content_base64": "..."
}`,
                examples: ex(
                    'POST',
                    '/loads/550e8400-e29b-41d4-a716-446655440000/documents',
                    `{"file_name":"ratecon.pdf","mime_type":"application/pdf","doc_type":"rate_confirmation","content_base64":"JVBERi0..."}`,
                ),
            },
        ],
    },
    {
        id: 'profit-map',
        title: 'Profit Map',
        status: 'live',
        description: 'State, lane, and booking-agent profitability for your company, using the same filters as the Profit Map screen.',
        endpoints: [
            {
                id: 'get-profit-map',
                method: 'GET',
                path: '/profit-map',
                title: 'Get Profit Map',
                description: 'Returns KPIs, state rows, cost-profile tiers, and an optional state inspector. Filter with mode, metric, equipment, range, state, agent, and view. view=agents ranks booking agents from the company loads and matching contacts.',
                status: 'live',
                scope: 'loads:read',
                responseSchema: `{
  "data": {
    "companyName": "North Freight",
    "query": { "mode": "pickup", "metric": "rpm", "equipment": null, "range": "6m", "state": "FL", "agent": null, "view": "loads" },
    "rangeLabel": "Last 6 Months",
    "equipmentTypes": ["Dry Van", "Reefer"],
    "kpis": { "statesRun": 18, "loadsTotal": 42, "fleetAvgRpm": 3.24 },
    "states": [{ "code": "FL", "avgRpm": 3.82, "loadCount": 9, "tone": "strong" }],
    "selectedState": "FL"
  }
}`,
                examples: ex('GET', '/profit-map?mode=pickup&metric=rpm&range=6m&state=FL'),
            },
        ],
    },
    {
        id: 'freight-intel',
        title: 'Freight Intel',
        status: 'live',
        description: 'Load Calculator, in-and-out state scores, and market heat for the company that owns the API key.',
        endpoints: [
            {
                id: 'calculate-freight-intel',
                method: 'POST',
                path: '/freight-intel/calculate',
                title: 'Calculate Load Calculator',
                description: 'Returns true RPM, cost split, net profit, destination exit risk, HOS shifts at 650 miles per 11-hour drive, and a good, borderline, or pass verdict. Uses the company Cost Per Mile profile.',
                status: 'live',
                scope: 'freight_intel:write',
                requestSchema: `{
  "pickup": "Pooler, GA",
  "dropoff": "Topeka, KS",
  "offer": 2290,
  "loaded_miles": 1098,
  "deadhead_miles": 339,
  "trip_days": 3.5
}`,
                responseSchema: `{
  "data": {
    "verdict": "pass",
    "netProfit": -368,
    "trueRpm": 1.59,
    "boardRpm": 2.09,
    "totalCost": 2658,
    "hos": { "milesPerShift": 650, "shifts": 2.2, "driveHours": 24.3, "resets10h": 2, "minDaysSolo": 2, "feasibleSolo": true }
  }
}`,
                examples: ex(
                    'POST',
                    '/freight-intel/calculate',
                    '{"pickup":"Pooler, GA","dropoff":"Topeka, KS","offer":2290,"loaded_miles":1098,"deadhead_miles":339,"trip_days":3.5}',
                ),
            },
            {
                id: 'get-freight-intel-in-out',
                method: 'GET',
                path: '/freight-intel/in-out',
                title: 'Get In & Out States',
                description: 'Per-state inbound RPM, outbound RPM, exit deadhead, and bail-out rate. Empty miles after a drop stay charged to the drop state.',
                status: 'live',
                scope: 'freight_intel:read',
                responseSchema: `{
  "data": {
    "states": [{ "code": "FL", "trueInboundRpm": 2.59, "bailOutRate": 72, "avgExitDeadhead": 285 }]
  }
}`,
                examples: ex('GET', '/freight-intel/in-out?state=FL'),
            },
            {
                id: 'get-freight-intel-market',
                method: 'GET',
                path: '/freight-intel/market',
                title: 'Get Market Heat Map',
                description: 'State market heat from company lane history blended with public baselines. Filter with equipment and state.',
                status: 'live',
                scope: 'freight_intel:read',
                examples: ex('GET', '/freight-intel/market?equipment=Dry%20Van&state=GA'),
            },
        ],
    },
    {
        id: 'cost-profile',
        title: 'Cost Per Mile',
        status: 'live',
        description: 'Read and update the company Cost Per Mile profile that Profit Map uses for Strong, Average, and Weak tiers.',
        endpoints: [
            {
                id: 'get-cost-profile',
                method: 'GET',
                path: '/cost-profile',
                title: 'Get Cost Per Mile profile',
                description: 'Returns monthly miles, fuel lock state, itemized costs, break-even, target rate, and Profit Map tiers.',
                status: 'live',
                scope: 'costs:read',
                responseSchema: `{ "data": CostProfile }`,
                examples: ex('GET', '/cost-profile'),
            },
            {
                id: 'patch-cost-profile',
                method: 'PATCH',
                path: '/cost-profile',
                title: 'Update Cost Per Mile profile',
                description: 'Save the live calculator inputs. Break-even uses $1.22 / (1 - 0.25) = $1.63 at a 25% target margin.',
                status: 'live',
                scope: 'costs:write',
                requestSchema: `{
  "monthlyMiles": 10000,
  "targetMarginPercent": 25,
  "fuelPricePerGallon": 3.65,
  "fuelMpg": 6.5,
  "monthlyGallons": 1538,
  "fuelPriceLocked": true,
  "fuelMpgLocked": true,
  "monthlyGallonsLocked": true,
  "truckTrailerPaymentMonthly": 2400,
  "insuranceMonthly": 1150,
  "licensePlatesMonthly": 200,
  "permitsPrepassMonthly": 25,
  "subscriptionsMonthly": 150,
  "parkingStorageMonthly": 200,
  "accountingOfficeMonthly": 150,
  "miscellaneousFixedMonthly": 100,
  "maintenanceRepairsMonthly": 700,
  "tiresMonthly": 300,
  "defOilMonthly": 150,
  "tollsScalesMonthly": 250,
  "foodLodgingMonthly": 400,
  "truckWashSuppliesMonthly": 100,
  "freightRelatedMonthly": 150,
  "miscellaneousVariableMonthly": 150
}`,
                examples: ex(
                    'PATCH',
                    '/cost-profile',
                    `{"monthlyMiles":10000,"targetMarginPercent":25,"fuelPricePerGallon":3.65,"fuelMpg":6.5,"monthlyGallons":1538,"fuelPriceLocked":true,"fuelMpgLocked":true,"monthlyGallonsLocked":true,"truckTrailerPaymentMonthly":2400,"insuranceMonthly":1150,"licensePlatesMonthly":200,"permitsPrepassMonthly":25,"subscriptionsMonthly":150,"parkingStorageMonthly":200,"accountingOfficeMonthly":150,"miscellaneousFixedMonthly":100,"maintenanceRepairsMonthly":700,"tiresMonthly":300,"defOilMonthly":150,"tollsScalesMonthly":250,"foodLodgingMonthly":400,"truckWashSuppliesMonthly":100,"freightRelatedMonthly":150,"miscellaneousVariableMonthly":150}`,
                ),
            },
        ],
    },
    {
        id: 'fuel',
        title: 'Fuel',
        status: 'planned',
        description: 'Fuel entries, receipt scanning, and MPG summaries for IFTA.',
        endpoints: [
            {
                id: 'fuel-list',
                method: 'GET',
                path: '/fuel/entries',
                title: 'List fuel entries',
                description: 'Filter by date range.',
                status: 'planned',
                scope: 'fuel:read',
                examples: ex('GET', '/fuel/entries?from=2026-01-01&to=2026-01-31'),
            },
            {
                id: 'fuel-create',
                method: 'POST',
                path: '/fuel/entries',
                title: 'Create fuel entry',
                description: 'Record gallons, price, and purchase state.',
                status: 'planned',
                scope: 'fuel:write',
                requestSchema: `{
  "purchased_at": "2026-01-10T14:22:00Z",
  "gallons": 142.5,
  "total_cents": 51240,
  "state": "TX",
  "odometer_miles": 128400
}`,
                examples: ex(
                    'POST',
                    '/fuel/entries',
                    `{"purchased_at":"2026-01-10T14:22:00Z","gallons":142.5,"total_cents":51240,"state":"TX"}`,
                ),
            },
            {
                id: 'fuel-scan',
                method: 'POST',
                path: '/fuel/receipts/scan',
                title: 'Scan fuel receipt',
                description: 'Multipart receipt upload for OCR.',
                status: 'planned',
                scope: 'fuel:write',
                examples: {
                    curl: `curl -s -X POST "${baseProd}/fuel/receipts/scan" \\\n  -H "Authorization: Bearer tv_live_YOUR_KEY" \\\n  -F "file=@receipt.jpg"`,
                    javascript: `const form = new FormData();\nform.append('file', fileInput.files[0]);\nconst response = await fetch('${baseProd}/fuel/receipts/scan', {\n  method: 'POST',\n  headers: { Authorization: 'Bearer tv_live_YOUR_KEY' },\n  body: form,\n});`,
                },
            },
            {
                id: 'fuel-summary',
                method: 'GET',
                path: '/fuel/mileage-summary',
                title: 'Mileage summary',
                description: 'MPG and gallons by state for a range.',
                status: 'planned',
                scope: 'fuel:read',
                examples: ex('GET', '/fuel/mileage-summary?from=2026-01-01&to=2026-03-31'),
            },
        ],
    },
    {
        id: 'eld',
        title: 'ELD ingestion',
        status: 'planned',
        description: 'Import FMCSA 49 CFR 395 CSV exports and 8–14 day ELD log PDFs.',
        endpoints: [
            {
                id: 'eld-csv',
                method: 'POST',
                path: '/eld/imports/csv',
                title: 'Import ELD CSV',
                description: 'Universal FMCSA CSV from any certified ELD.',
                status: 'planned',
                scope: 'eld:write',
                examples: {
                    curl: `curl -s -X POST "${baseProd}/eld/imports/csv" \\\n  -H "Authorization: Bearer tv_live_YOUR_KEY" \\\n  -F "file=@eld-export.csv"`,
                    javascript: `const form = new FormData();\nform.append('file', csvFile);\nawait fetch('${baseProd}/eld/imports/csv', { method: 'POST', headers: { Authorization: 'Bearer tv_live_YOUR_KEY' }, body: form });`,
                },
            },
            {
                id: 'eld-pdf',
                method: 'POST',
                path: '/eld/imports/pdf',
                title: 'Import ELD PDF',
                description: '8–14 day driver log PDF.',
                status: 'planned',
                scope: 'eld:write',
                examples: {
                    curl: `curl -s -X POST "${baseProd}/eld/imports/pdf" \\\n  -H "Authorization: Bearer tv_live_YOUR_KEY" \\\n  -F "file=@driver-log.pdf"`,
                    javascript: `const form = new FormData();\nform.append('file', pdfFile);\nawait fetch('${baseProd}/eld/imports/pdf', { method: 'POST', headers: { Authorization: 'Bearer tv_live_YOUR_KEY' }, body: form });`,
                },
            },
            {
                id: 'eld-list',
                method: 'GET',
                path: '/eld/imports',
                title: 'List imports',
                description: 'Recent import job status.',
                status: 'planned',
                scope: 'eld:write',
                examples: ex('GET', '/eld/imports'),
            },
            {
                id: 'eld-mileage',
                method: 'GET',
                path: '/eld/state-mileage',
                title: 'State mileage',
                description: 'Miles by state for a quarter.',
                status: 'planned',
                scope: 'eld:write',
                examples: ex('GET', '/eld/state-mileage?quarter=2026-Q1'),
            },
        ],
    },
    {
        id: 'ifta',
        title: 'IFTA',
        status: 'live',
        description: 'Smart fuel optimization and quarterly IFTA reports from synced Motive trips and fuel are live. Tax-rate lists and filing exports remain planned.',
        endpoints: [
            {
                id: 'ifta-smart-optimize',
                method: 'POST',
                path: '/ifta/smart-optimize',
                title: 'Smart optimize',
                description: 'State mileage, net-of-tax prices, and a reserve-aware fuel plan.',
                status: 'live',
                scope: 'ifta:read',
                requestSchema: 'SmartIftaOptimizeRequest',
                responseSchema: 'SmartIftaOptimizeResult',
                examples: ex('POST', '/ifta/smart-optimize', '{"origin":"Dallas, TX","destination":"Atlanta, GA","mpg":6.5,"tank_capacity_gal":200,"current_fuel_gal":80,"reserve_percent":15,"sample":true}'),
            },
            {
                id: 'ifta-list',
                method: 'GET',
                path: '/ifta/reports',
                title: 'List reports',
                description: 'Quarterly IFTA report summaries for your company.',
                status: 'live',
                scope: 'ifta:read',
                examples: ex('GET', '/ifta/reports'),
            },
            {
                id: 'ifta-get',
                method: 'GET',
                path: '/ifta/reports/{quarter}',
                title: 'Get report',
                description: 'Detailed mileage and fuel tax data for one quarter.',
                status: 'live',
                scope: 'ifta:read',
                examples: ex('GET', '/ifta/reports/2026-Q1'),
            },
            {
                id: 'fuel-purchases',
                method: 'GET',
                path: '/fuel/purchases',
                title: 'List fuel purchases',
                description: 'Fuel log rows, including Motive-synced gallons, price, state, location, and odometer.',
                status: 'live',
                scope: 'ifta:read',
                examples: ex('GET', '/fuel/purchases'),
            },
            {
                id: 'ifta-rates',
                method: 'GET',
                path: '/ifta/tax-rates',
                title: 'Tax rates',
                description: 'Published IFTA tax rates by state and quarter.',
                status: 'planned',
                scope: 'ifta:read',
                examples: ex('GET', '/ifta/tax-rates?quarter=2026-Q1'),
            },
            {
                id: 'ifta-export',
                method: 'POST',
                path: '/ifta/filings/{quarter}/export',
                title: 'Export filing',
                description: 'Generate a filing package with a signed download URL.',
                status: 'planned',
                scope: 'ifta:read',
                examples: ex('POST', '/ifta/filings/2026-Q1/export', '{}'),
            },
        ],
    },
    {
        id: 'telematics',
        title: 'Telematics',
        status: 'live',
        description: 'GPS breadcrumbs from hardware trackers.',
        endpoints: [
            {
                id: 'telematics-gps',
                method: 'POST',
                path: '/telematics/gps',
                title: 'Ingest GPS breadcrumb',
                description: 'Store a vehicle GPS point and return rolled-up state miles.',
                status: 'live',
                scope: 'telematics:write',
                requestSchema: 'GpsBreadcrumbWrite',
                responseSchema: 'GpsBreadcrumb',
                examples: ex('POST', '/telematics/gps', '{"vehicle_id":"101","lat":32.7767,"lng":-96.797,"timestamp":"2026-12-20T15:04:00.000Z","speed_mph":62,"source":"motive"}'),
            },
        ],
    },
    {
        id: 'reports',
        title: 'Reports',
        status: 'live',
        description: 'Company performance reports. Summary KPIs, sheet rows, and CSV, Excel, or PDF exports. Requires `reports:read`.',
        endpoints: [
            {
                id: 'dashboard-summary',
                method: 'GET',
                path: '/dashboard/summary',
                title: 'Dashboard summary',
                description:
                    'Fleet Overview KPIs for a period (`month`, `ytd`, `last_year`, `last_12_months`). Fuel cost uses diesel and DEF purchase totals in the company timezone.',
                status: 'live',
                scope: 'loads:read',
                examples: ex('GET', '/dashboard/summary?period=ytd'),
            },
            {
                id: 'reports-summary',
                method: 'GET',
                path: '/reports/summary',
                title: 'Report summary',
                description: 'KPI totals and the settlement equation for the selected period.',
                status: 'live',
                scope: 'reports:read',
                examples: ex('GET', '/reports/summary?period=year&year=2026'),
            },
            {
                id: 'reports-sheets',
                method: 'GET',
                path: '/reports/sheets',
                title: 'Report sheet rows',
                description: 'Rows for weekly, annual, loads, or expenses.',
                status: 'live',
                scope: 'reports:read',
                examples: ex('GET', '/reports/sheets?sheet=loads'),
            },
            {
                id: 'reports-export',
                method: 'GET',
                path: '/reports/export',
                title: 'Export a report',
                description: 'CSV, Excel, or PDF for the current filters.',
                status: 'live',
                scope: 'reports:read',
                examples: ex('GET', '/reports/export?format=csv'),
            },
        ],
    },
    {
        id: 'billing',
        title: 'Billing',
        status: 'live',
        description: 'Company subscription, invoices, and payment methods. Requires `billing:read`. Plan changes stay in Settings.',
        endpoints: [
            {
                id: 'billing-subscription',
                method: 'GET',
                path: '/billing/subscription',
                title: 'Get subscription',
                description: 'Current plan, status, trial end, and renewal date.',
                status: 'live',
                scope: 'billing:read',
                examples: ex('GET', '/billing/subscription'),
            },
            {
                id: 'billing-invoices',
                method: 'GET',
                path: '/billing/invoices',
                title: 'List invoices',
                description: 'Recent invoices for the company.',
                status: 'live',
                scope: 'billing:read',
                examples: ex('GET', '/billing/invoices'),
            },
            {
                id: 'billing-payment-methods',
                method: 'GET',
                path: '/billing/payment-methods',
                title: 'List payment methods',
                description: 'Saved cards and bank accounts. Full card numbers are never returned.',
                status: 'live',
                scope: 'billing:read',
                examples: ex('GET', '/billing/payment-methods'),
            },
        ],
    },
    {
        id: 'audit',
        title: 'Audit Log',
        status: 'live',
        description: 'Company activity that the account can see. Staff actions are labeled Tevu Support. Requires `audit:read`.',
        endpoints: [
            {
                id: 'activity-list',
                method: 'GET',
                path: '/activity',
                title: 'List activity',
                description: 'Tenant-visible audit log rows for the company that owns the API key.',
                status: 'live',
                scope: 'audit:read',
                examples: ex('GET', '/activity?area=loads&limit=50'),
            },
        ],
    },
    {
        id: 'admin',
        title: 'Admin Console',
        status: 'live',
        description: 'Platform staff reads. These endpoints require a signed-in platform staff session. Tenant API keys receive 403.',
        endpoints: [
            {
                id: 'admin-resource',
                method: 'GET',
                path: '/admin/{resource}',
                title: 'Read an admin resource',
                description: 'resource is plans, billing, health, settings, or notifications.',
                status: 'live',
                examples: ex('GET', '/admin/plans', undefined, false),
            },
            {
                id: 'admin-metrics',
                method: 'GET',
                path: '/admin/metrics',
                title: 'Read Admin Dashboard metrics',
                description: 'Platform staff session required. Returns MRR, signups, status, conversion, churn, and plan mix from live platform tables. The conversion funnel is Signed up, Started trial, Finished setup, then Paid, and each stage is a subset of the previous stage. Tenant API keys receive 403.',
                status: 'live',
                scope: 'metrics:read',
                examples: ex('GET', '/admin/metrics', undefined, false),
            },
        ],
    },
    {
        id: 'integrations',
        title: 'Integrations',
        status: 'live',
        description: 'Marketplace connection status for the company. OAuth tokens are never returned.',
        endpoints: [
            {
                id: 'integrations-list',
                method: 'GET',
                path: '/integrations',
                title: 'List integrations',
                description: 'Catalog and connection status. ELD apps appear only for own-authority companies.',
                status: 'live',
                scope: 'integrations:read',
                responseSchema: 'IntegrationList',
                examples: ex('GET', '/integrations'),
            },
            {
                id: 'integrations-get',
                method: 'GET',
                path: '/integrations/{slug}',
                title: 'Get integration',
                description:
                    'One marketplace app and its connection status. For Motive, also returns feed_status and motive_data_feeds. For QuickBooks, also returns feed_status, mappings, webhook_url, and quickbooks_data_feeds.',
                status: 'live',
                scope: 'integrations:read',
                responseSchema: 'Integration',
                examples: ex('GET', '/integrations/quickbooks'),
            },
            {
                id: 'integrations-quickbooks',
                method: 'GET',
                path: '/integrations/quickbooks',
                title: 'Get QuickBooks integration',
                description:
                    'QuickBooks connection status, feed_status, account mappings, and webhook_url. Intuit posts Invoice and Payment changes to /api/integrations/quickbooks/webhook. When a verifier token is set, Tevu checks the intuit-signature HMAC-SHA256 header. Requires `integrations:read`.',
                status: 'live',
                scope: 'integrations:read',
                responseSchema: 'Integration',
                examples: ex('GET', '/integrations/quickbooks'),
            },
            {
                id: 'integrations-motive-locations',
                method: 'GET',
                path: '/integrations/motive/locations',
                title: 'List Motive truck positions',
                description: 'Latest GPS, speed, heading, and current driver for each Motive vehicle. Own-authority companies only.',
                status: 'live',
                scope: 'integrations:read',
                responseSchema: 'MotiveLocationList',
                examples: ex('GET', '/integrations/motive/locations'),
            },
            {
                id: 'integrations-motive-hos',
                method: 'GET',
                path: '/integrations/motive/hos',
                title: 'List Motive HOS clocks',
                description: 'Remaining drive, shift, and cycle hours. Own-authority companies only.',
                status: 'live',
                scope: 'integrations:read',
                responseSchema: 'MotiveHosList',
                examples: ex('GET', '/integrations/motive/hos'),
            },
            {
                id: 'integrations-motive-drivers',
                method: 'GET',
                path: '/integrations/motive/drivers',
                title: 'List Motive driver links',
                description: 'Motive drivers matched to Tevu people. Sync never creates a login.',
                status: 'live',
                scope: 'integrations:read',
                responseSchema: 'MotiveDriverList',
                examples: ex('GET', '/integrations/motive/drivers'),
            },
        ],
    },
    {
        id: 'settlements',
        title: 'Settlements',
        status: 'live',
        description: 'Driver settlement statements, pay plans, and deductions. Webhook events: settlement.created, settlement.approved, settlement.paid.',
        endpoints: [
            {
                id: 'settle-list',
                method: 'GET',
                path: '/settlements',
                title: 'List settlements',
                description: 'Settlement periods and payout status.',
                status: 'live',
                scope: 'settlements:read',
                examples: ex('GET', '/settlements'),
            },
            {
                id: 'settle-create',
                method: 'POST',
                path: '/settlements',
                title: 'Create settlement',
                description: 'Create a draft statement. Emits settlement.created.',
                status: 'live',
                scope: 'settlements:write',
                examples: ex('POST', '/settlements', '{"driver_name":"Ada Driver","driver_type":"owner_operator","period_start":"2026-12-15","period_end":"2026-12-21"}'),
            },
            {
                id: 'settle-get',
                method: 'GET',
                path: '/settlements/{id}',
                title: 'Get settlement',
                description: 'Line items and totals for one settlement.',
                status: 'live',
                scope: 'settlements:read',
                examples: ex('GET', '/settlements/550e8400-e29b-41d4-a716-446655440099'),
            },
            {
                id: 'settle-pdf',
                method: 'GET',
                path: '/settlements/{id}/pdf',
                title: 'Download settlement PDF',
                description: 'US Letter settlement statement PDF. Append ?inline=1 for inline preview. Browser sessions and API keys are supported.',
                status: 'live',
                scope: 'settlements:read',
                examples: ex('GET', '/settlements/550e8400-e29b-41d4-a716-446655440099/pdf'),
            },
            {
                id: 'settle-patch',
                method: 'PATCH',
                path: '/settlements/{id}',
                title: 'Update settlement',
                description: 'Approve a draft or mark an approved statement paid. Emits settlement.approved or settlement.paid.',
                status: 'live',
                scope: 'settlements:write',
                examples: ex('PATCH', '/settlements/550e8400-e29b-41d4-a716-446655440099', '{"status":"approved"}'),
            },
            {
                id: 'settle-pay-plans',
                method: 'GET',
                path: '/settlements/pay-plans',
                title: 'List pay plans',
                description: 'Pay plan templates for percent of gross, per mile, or flat rate.',
                status: 'live',
                scope: 'settlements:read',
                examples: ex('GET', '/settlements/pay-plans'),
            },
            {
                id: 'settle-pay-plans-create',
                method: 'POST',
                path: '/settlements/pay-plans',
                title: 'Create pay plan',
                description: 'Create a pay plan template.',
                status: 'live',
                scope: 'settlements:write',
                examples: ex('POST', '/settlements/pay-plans', '{"name":"Owner Operator 80","plan_type":"percent_of_gross","driver_type":"owner_operator","percent_of_gross":80}'),
            },
            {
                id: 'settle-deductions',
                method: 'GET',
                path: '/settlements/deductions',
                title: 'List deductions',
                description: 'Recurring and one-off deduction templates.',
                status: 'live',
                scope: 'settlements:read',
                examples: ex('GET', '/settlements/deductions'),
            },
            {
                id: 'settle-deductions-create',
                method: 'POST',
                path: '/settlements/deductions',
                title: 'Create deduction',
                description: 'Create a recurring deduction or escrow rule.',
                status: 'live',
                scope: 'settlements:write',
                examples: ex('POST', '/settlements/deductions', '{"name":"Insurance","category":"insurance","frequency":"weekly","amount_cents":15000}'),
            },
        ],
    },
    {
        id: 'contacts',
        title: 'Contacts',
        status: 'live',
        description: 'Company contact directory. Office roles manage contacts in the app. API keys use contacts:write to delete permanently. Webhook event: contact.deleted.',
        endpoints: [
            {
                id: 'contacts-delete',
                method: 'DELETE',
                path: '/contacts/{id}',
                title: 'Delete contact',
                description: 'Hard-delete a contact for your company. Linked loads keep name and address snapshots. Emits contact.deleted.',
                status: 'live',
                scope: 'contacts:write',
                examples: ex('DELETE', '/contacts/550e8400-e29b-41d4-a716-4466554400aa'),
            },
        ],
    },
    {
        id: 'equipment',
        title: 'Equipment & Maintenance',
        status: 'live',
        description:
            'Fleet units, repair logs, PM schedules, and DVIR inspections. Browser sessions and API keys are supported. Webhook events: equipment.pm_due, equipment.dvir_defect_reported, equipment.repair_logged.',
        endpoints: [
            {
                id: 'eq-list',
                method: 'GET',
                path: '/equipment',
                title: 'List equipment',
                description: 'Tractors and trailers for the company.',
                status: 'live',
                scope: 'equipment:read',
                examples: ex('GET', '/equipment'),
            },
            {
                id: 'eq-create',
                method: 'POST',
                path: '/equipment',
                title: 'Create unit',
                description: 'Add a tractor or trailer. Emits no webhook until a repair or DVIR is logged.',
                status: 'live',
                scope: 'equipment:write',
                examples: ex('POST', '/equipment', '{"unit_number":"101","unit_type":"tractor","make":"Freightliner","model":"Cascadia","model_year":2022}'),
            },
            {
                id: 'eq-get',
                method: 'GET',
                path: '/equipment/{id}',
                title: 'Get unit',
                description: 'One unit owned by the company. A unit from another company is not found.',
                status: 'live',
                scope: 'equipment:read',
                examples: ex('GET', '/equipment/550e8400-e29b-41d4-a716-446655440101'),
            },
            {
                id: 'eq-patch',
                method: 'PATCH',
                path: '/equipment/{id}',
                title: 'Update unit',
                description: 'Update odometer, status, or identity fields.',
                status: 'live',
                scope: 'equipment:write',
                examples: ex('PATCH', '/equipment/550e8400-e29b-41d4-a716-446655440101', '{"current_odometer":412880,"status":"active"}'),
            },
            {
                id: 'eq-delete',
                method: 'DELETE',
                path: '/equipment/{id}',
                title: 'Delete unit',
                description: 'Remove a unit and its child maintenance records.',
                status: 'live',
                scope: 'equipment:write',
                examples: ex('DELETE', '/equipment/550e8400-e29b-41d4-a716-446655440101'),
            },
            {
                id: 'eq-maint-list',
                method: 'GET',
                path: '/equipment/maintenance',
                title: 'List maintenance logs',
                description: 'Repair and service records. Invoice files are not returned as public URLs.',
                status: 'live',
                scope: 'equipment:read',
                examples: ex('GET', '/equipment/maintenance'),
            },
            {
                id: 'eq-maint-create',
                method: 'POST',
                path: '/equipment/maintenance',
                title: 'Log repair',
                description: 'Create a maintenance record. Emits equipment.repair_logged.',
                status: 'live',
                scope: 'equipment:write',
                examples: ex('POST', '/equipment/maintenance', '{"unit_id":"550e8400-e29b-41d4-a716-446655440101","category":"repair","title":"Steer axle brake job","cost_cents":186000,"status":"in_shop"}'),
            },
            {
                id: 'eq-invoice',
                method: 'GET',
                path: '/equipment/maintenance/{id}/invoice',
                title: 'Download invoice',
                description: 'Short-lived signed URL for a tenant-scoped invoice PDF or image.',
                status: 'live',
                scope: 'equipment:read',
                examples: ex('GET', '/equipment/maintenance/550e8400-e29b-41d4-a716-446655440201/invoice'),
            },
            {
                id: 'eq-invoice-upload',
                method: 'POST',
                path: '/equipment/maintenance/{id}/invoice',
                title: 'Upload invoice',
                description: 'JSON body with base64 file or multipart form upload. Files stay in private tenant-scoped storage.',
                status: 'live',
                scope: 'equipment:write',
                examples: ex('POST', '/equipment/maintenance/550e8400-e29b-41d4-a716-446655440201/invoice', '{"file_name":"brake-job.pdf","mime_type":"application/pdf","content_base64":"JVBERi0xLjQK"}'),
            },
            {
                id: 'eq-pm-list',
                method: 'GET',
                path: '/equipment/pm-schedules',
                title: 'List PM schedules',
                description: 'Preventive maintenance intervals and next due dates.',
                status: 'live',
                scope: 'equipment:read',
                examples: ex('GET', '/equipment/pm-schedules'),
            },
            {
                id: 'eq-pm-create',
                method: 'POST',
                path: '/equipment/pm-schedules',
                title: 'Create PM schedule',
                description: 'Add a miles and/or days interval. Due-soon windows default to 2,500 miles and 30 days.',
                status: 'live',
                scope: 'equipment:write',
                examples: ex('POST', '/equipment/pm-schedules', '{"unit_id":"550e8400-e29b-41d4-a716-446655440101","service_name":"PM-A Oil & Filters","interval_miles":25000}'),
            },
            {
                id: 'eq-pm-complete',
                method: 'PATCH',
                path: '/equipment/pm-schedules/{id}',
                title: 'Mark PM completed',
                description: 'Recalculate next due odometer and date. Optionally log a maintenance entry. Emits equipment.pm_due when a unit later enters the due-soon window.',
                status: 'live',
                scope: 'equipment:write',
                examples: ex('PATCH', '/equipment/pm-schedules/550e8400-e29b-41d4-a716-446655440301', '{"completed":true,"log_maintenance":true}'),
            },
            {
                id: 'eq-dvir-list',
                method: 'GET',
                path: '/equipment/dvirs',
                title: 'List DVIR inspections',
                description: 'Pre-trip and post-trip inspection reports.',
                status: 'live',
                scope: 'equipment:read',
                examples: ex('GET', '/equipment/dvirs'),
            },
            {
                id: 'eq-dvir-create',
                method: 'POST',
                path: '/equipment/dvirs',
                title: 'Submit DVIR',
                description: 'Submit a cab inspection. Defects emit equipment.dvir_defect_reported.',
                status: 'live',
                scope: 'equipment:write',
                examples: ex('POST', '/equipment/dvirs', '{"unit_id":"550e8400-e29b-41d4-a716-446655440101","inspection_type":"pre_trip","odometer":412880}'),
            },
            {
                id: 'eq-dvir-resolve',
                method: 'PATCH',
                path: '/equipment/dvirs/{id}',
                title: 'Resolve DVIR defects',
                description: 'Mark open defects resolved.',
                status: 'live',
                scope: 'equipment:write',
                examples: ex('PATCH', '/equipment/dvirs/550e8400-e29b-41d4-a716-446655440501', '{}'),
            },
        ],
    },
    {
        id: 'webhooks',
        title: 'Webhooks',
        status: 'planned',
        description: 'Subscribe to HTTPS callbacks for Tevu events.',
        endpoints: [
            {
                id: 'wh-list',
                method: 'GET',
                path: '/webhooks',
                title: 'List webhooks',
                description: 'Configured HTTPS endpoints and subscribed events.',
                status: 'planned',
                scope: 'webhooks:manage',
                examples: ex('GET', '/webhooks'),
            },
            {
                id: 'wh-create',
                method: 'POST',
                path: '/webhooks',
                title: 'Create webhook',
                description: 'Register a URL; the signing secret is returned once.',
                status: 'planned',
                scope: 'webhooks:manage',
                requestSchema: `{
  "url": "https://partner.example.com/tevu/events",
  "events": ["load.created", "load.status_changed"]
}`,
                examples: ex('POST', '/webhooks', `{"url":"https://partner.example.com/tevu/events","events":["load.created"]}`),
            },
            {
                id: 'wh-delete',
                method: 'DELETE',
                path: '/webhooks/{id}',
                title: 'Delete webhook',
                description: 'Remove a subscription permanently.',
                status: 'planned',
                scope: 'webhooks:manage',
                examples: ex('DELETE', '/webhooks/550e8400-e29b-41d4-a716-4466554400aa', undefined),
            },
        ],
    },
];

export const WEBHOOK_VERIFY_SNIPPET = `import crypto from 'node:crypto';

export function verifyTevuSignature(payload: string, signatureHeader: string | null, secret: string) {
  if (!signatureHeader?.startsWith('sha256=')) {
    return false;
  }
  const expected = crypto.createHmac('sha256', secret).update(payload, 'utf8').digest('hex');
  const received = signatureHeader.slice('sha256='.length);
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(received));
}

// Tevu sends:
// X-Tevu-Signature: sha256=<hex>
// X-Tevu-Event: load.status_changed
// X-Tevu-Delivery-Id: <uuid>`;

export const OAUTH_SNIPPET = `// Authorization code (partner apps with a user sign-in)
// GET https://tevu.app/oauth/authorize?client_id=...&redirect_uri=...&response_type=code&scope=loads:read

// Exchange code for tokens
const tokenResponse = await fetch('https://tevu.app/oauth/token', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    grant_type: 'authorization_code',
    code: authorizationCode,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: redirectUri,
  }),
});

// Client credentials (machine-to-machine)
const m2m = await fetch('https://tevu.app/oauth/token', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    grant_type: 'client_credentials',
    client_id: clientId,
    client_secret: clientSecret,
    scope: 'loads:read loads:write',
  }),
});`;

export const DEV_BASE = baseDev;
export const PROD_BASE = baseProd;