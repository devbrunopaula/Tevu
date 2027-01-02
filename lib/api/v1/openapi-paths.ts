const json = 'application/json';

export const openApiPaths = {
    '/': {
        get: {
            tags: ['System'],
            operationId: 'getApiStatus',
            summary: 'API status',
            description: 'Health and discovery payload for the Tevu Public API. No authentication required.',
            security: [],
            'x-status': 'live',
            responses: {
                '200': {
                    description: 'API is operational.',
                    content: { [json]: { schema: { $ref: '#/components/schemas/ApiStatus' } } },
                },
            },
        },
    },
    '/openapi.json': {
        get: {
            tags: ['System'],
            operationId: 'getOpenApiSpec',
            summary: 'OpenAPI document',
            description: 'Machine-readable OpenAPI 3.1 specification for this API.',
            security: [],
            'x-status': 'live',
            responses: {
                '200': {
                    description: 'OpenAPI 3.1 JSON document.',
                    content: { [json]: { schema: { type: 'object' } } },
                },
            },
        },
    },
    '/loads': {
        get: {
            tags: ['Loads'],
            operationId: 'listLoads',
            summary: 'List loads',
            description: 'List loads for the company that owns the API key. Requires `loads:read`.',
            'x-status': 'live',
            parameters: [
                { name: 'status', in: 'query', schema: { type: 'string', enum: ['booked', 'picked_up', 'in_route', 'delivered', 'settled'] } },
                { name: 'pickup_from', in: 'query', schema: { type: 'string', format: 'date' } },
                { name: 'pickup_to', in: 'query', schema: { type: 'string', format: 'date' } },
                { name: 'delivery_from', in: 'query', schema: { type: 'string', format: 'date' } },
                { name: 'delivery_to', in: 'query', schema: { type: 'string', format: 'date' } },
                { name: 'load_number', in: 'query', schema: { type: 'string' } },
                { name: 'page', in: 'query', schema: { type: 'integer', default: 1, minimum: 1 } },
                { name: 'per_page', in: 'query', schema: { type: 'integer', default: 25, minimum: 1, maximum: 100 } },
            ],
            responses: {
                '200': { description: 'A page of loads.', content: { [json]: { schema: { $ref: '#/components/schemas/LoadList' } } } },
                '401': { $ref: '#/components/responses/Unauthorized' },
                '403': { $ref: '#/components/responses/Forbidden' },
                '429': { $ref: '#/components/responses/RateLimited' },
                '503': { description: 'API traffic is paused globally.', content: { [json]: { schema: { $ref: '#/components/schemas/Error' } } } },
            },
        },
        post: {
            tags: ['Loads'],
            operationId: 'createLoad',
            summary: 'Create a load',
            description: 'Create a load for the company that owns the API key. Requires `loads:write`.',
            'x-status': 'live',
            requestBody: { required: true, content: { [json]: { schema: { $ref: '#/components/schemas/LoadWrite' } } } },
            responses: {
                '201': { description: 'Load created.', content: { [json]: { schema: { $ref: '#/components/schemas/LoadEnvelope' } } } },
                '400': { description: 'The body did not match the schema.', content: { [json]: { schema: { $ref: '#/components/schemas/Error' } } } },
                '401': { $ref: '#/components/responses/Unauthorized' },
                '403': { $ref: '#/components/responses/Forbidden' },
                '429': { $ref: '#/components/responses/RateLimited' },
            },
        },
    },
    '/loads/{id}': {
        get: {
            tags: ['Loads'],
            operationId: 'getLoad',
            summary: 'Get a load',
            description: 'Load details. A load owned by another company is not found. Requires `loads:read`.',
            'x-status': 'live',
            parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
            responses: {
                '200': { description: 'Load details.', content: { [json]: { schema: { $ref: '#/components/schemas/LoadEnvelope' } } } },
                '401': { $ref: '#/components/responses/Unauthorized' },
                '404': { $ref: '#/components/responses/NotFound' },
            },
        },
        patch: {
            tags: ['Loads'],
            operationId: 'updateLoad',
            summary: 'Update a load',
            description: 'Update status or other load fields. Requires `loads:write`.',
            'x-status': 'live',
            parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
            requestBody: { required: true, content: { [json]: { schema: { $ref: '#/components/schemas/LoadWrite' } } } },
            responses: {
                '200': { description: 'Updated load.', content: { [json]: { schema: { $ref: '#/components/schemas/LoadEnvelope' } } } },
                '400': { description: 'Invalid fields.', content: { [json]: { schema: { $ref: '#/components/schemas/Error' } } } },
                '401': { $ref: '#/components/responses/Unauthorized' },
                '403': { $ref: '#/components/responses/Forbidden' },
                '404': { $ref: '#/components/responses/NotFound' },
            },
        },
    },
    '/loads/{id}/documents': {
        get: {
            tags: ['Loads', 'Documents'],
            operationId: 'listLoadDocuments',
            summary: 'List load documents',
            description: 'Documents on a load, each with a short-lived download URL. Requires `documents:read`.',
            'x-status': 'live',
            parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
            responses: {
                '200': { description: 'Documents and download links.', content: { [json]: { schema: { $ref: '#/components/schemas/DocumentList' } } } },
                '401': { $ref: '#/components/responses/Unauthorized' },
                '404': { $ref: '#/components/responses/NotFound' },
            },
        },
        post: {
            tags: ['Loads', 'Documents'],
            operationId: 'createLoadDocument',
            summary: 'Upload a load document',
            description: 'Attach a document to a load. Send JSON or multipart form data. Requires `documents:write`.',
            'x-status': 'live',
            parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
            requestBody: {
                required: true,
                content: {
                    [json]: { schema: { $ref: '#/components/schemas/DocumentCreateJson' } },
                    'multipart/form-data': {
                        schema: {
                            type: 'object',
                            required: ['file'],
                            properties: {
                                file: { type: 'string', format: 'binary' },
                                doc_type: { type: 'string', enum: ['rate_confirmation', 'bol', 'pod', 'other'] },
                            },
                        },
                    },
                },
            },
            responses: {
                '201': { description: 'Document stored.', content: { [json]: { schema: { $ref: '#/components/schemas/DocumentEnvelope' } } } },
                '400': { description: 'Invalid file or fields.', content: { [json]: { schema: { $ref: '#/components/schemas/Error' } } } },
                '401': { $ref: '#/components/responses/Unauthorized' },
                '403': { $ref: '#/components/responses/Forbidden' },
                '404': { $ref: '#/components/responses/NotFound' },
            },
        },
    },
    '/profit-map': {
        get: {
            tags: ['Profit Map'],
            operationId: 'getProfitMap',
            summary: 'Get Profit Map',
            description:
                'State profitability, KPIs, lane or agent rankings, and a 6-month trend for the company that owns the API key. Requires `loads:read`. Tiers follow the saved cost profile when one exists. Pass view=agents to rank booking agents, and agent to scope the map to one agent.',
            'x-status': 'live',
            parameters: [
                { name: 'mode', in: 'query', schema: { type: 'string', enum: ['pickup', 'delivery'], default: 'pickup' } },
                { name: 'metric', in: 'query', schema: { type: 'string', enum: ['rpm', 'net_profit', 'load_count'], default: 'rpm' } },
                { name: 'equipment', in: 'query', schema: { type: 'string' }, description: 'Equipment type to include. Omit for all equipment.' },
                {
                    name: 'range',
                    in: 'query',
                    schema: { type: 'string', enum: ['6m', '3m', '12m', 'ytd', 'all'], default: '6m' },
                },
                { name: 'state', in: 'query', schema: { type: 'string', minLength: 2, maxLength: 2 }, description: 'Two-letter state code to inspect.' },
                { name: 'agent', in: 'query', schema: { type: 'string' }, description: 'Booking agent key from the company loads. Omit for all agents.' },
                { name: 'view', in: 'query', schema: { type: 'string', enum: ['loads', 'agents'], default: 'loads' }, description: 'loads keeps lane rankings. agents ranks booking agents and can scope the map to one agent.' },
            ],
            responses: {
                '200': { description: 'Profit Map snapshot.', content: { [json]: { schema: { $ref: '#/components/schemas/ProfitMapEnvelope' } } } },
                '400': { description: 'A query parameter did not match the schema.', content: { [json]: { schema: { $ref: '#/components/schemas/Error' } } } },
                '401': { $ref: '#/components/responses/Unauthorized' },
                '403': { $ref: '#/components/responses/Forbidden' },
                '429': { $ref: '#/components/responses/RateLimited' },
            },
        },
    },
    '/freight-intel/calculate': {
        post: {
            tags: ['Freight Intel'],
            operationId: 'calculateFreightIntel',
            summary: 'Calculate Load Calculator',
            description:
                'Scores a candidate load with the company Cost Per Mile profile. `pickup`, `dropoff`, and optional `deadhead_from` accept either `City, ST` or a 5-digit US ZIP code. Returns true RPM, cost split, net profit, destination exit risk, HOS trip duration at 650 miles per 11-hour shift, and a good / borderline / pass verdict. Requires `freight_intel:write`.',
            'x-status': 'live',
            requestBody: {
                required: true,
                content: {
                    [json]: {
                        schema: { $ref: '#/components/schemas/FreightIntelCalculateRequest' },
                        example: {
                            pickup: 'Pooler, GA',
                            dropoff: 'Topeka, KS',
                            offer: 2290,
                            loaded_miles: 1098,
                            deadhead_miles: 339,
                            trip_days: 3.5,
                        },
                    },
                },
            },
            responses: {
                '200': { description: 'Calculator verdict.', content: { [json]: { schema: { $ref: '#/components/schemas/FreightIntelCalculateEnvelope' } } } },
                '400': { description: 'The body did not match the schema.', content: { [json]: { schema: { $ref: '#/components/schemas/Error' } } } },
                '401': { $ref: '#/components/responses/Unauthorized' },
                '403': { $ref: '#/components/responses/Forbidden' },
                '429': { $ref: '#/components/responses/RateLimited' },
            },
        },
    },
    '/freight-intel/in-out': {
        get: {
            tags: ['Freight Intel'],
            operationId: 'getFreightIntelInOut',
            summary: 'Get In & Out States',
            description:
                'Per-state inbound RPM, outbound RPM, exit deadhead, and bail-out rate for the company that owns the API key. Empty miles after a drop are charged to the drop state, even when the next pickup is in a neighboring state. Requires `freight_intel:read`.',
            'x-status': 'live',
            parameters: [{ name: 'state', in: 'query', schema: { type: 'string', minLength: 2, maxLength: 2 }, description: 'Two-letter state code to inspect.' }],
            responses: {
                '200': { description: 'In & Out snapshot.', content: { [json]: { schema: { $ref: '#/components/schemas/FreightIntelInOutEnvelope' } } } },
                '400': { description: 'A query parameter did not match the schema.', content: { [json]: { schema: { $ref: '#/components/schemas/Error' } } } },
                '401': { $ref: '#/components/responses/Unauthorized' },
                '403': { $ref: '#/components/responses/Forbidden' },
                '429': { $ref: '#/components/responses/RateLimited' },
            },
        },
    },
    '/freight-intel/market': {
        get: {
            tags: ['Freight Intel'],
            operationId: 'getFreightIntelMarket',
            summary: 'Get Market Heat Map',
            description:
                'State market heat from the company lane history blended with public baselines. Filter with equipment and state. Requires `freight_intel:read`.',
            'x-status': 'live',
            parameters: [
                { name: 'equipment', in: 'query', schema: { type: 'string', enum: ['Dry Van', 'Reefer', 'Flatbed', 'Step Deck'] } },
                { name: 'state', in: 'query', schema: { type: 'string', minLength: 2, maxLength: 2 } },
            ],
            responses: {
                '200': { description: 'Market snapshot.', content: { [json]: { schema: { $ref: '#/components/schemas/FreightIntelMarketEnvelope' } } } },
                '401': { $ref: '#/components/responses/Unauthorized' },
                '403': { $ref: '#/components/responses/Forbidden' },
                '429': { $ref: '#/components/responses/RateLimited' },
            },
        },
    },
    '/cost-profile': {
        get: {
            tags: ['Cost Per Mile'],
            operationId: 'getCostProfile',
            summary: 'Get Cost Per Mile profile',
            description: 'Company Cost Per Mile inputs, break-even, target rate, and Profit Map tiers. Requires `costs:read`.',
            'x-status': 'live',
            responses: {
                '200': {
                    description: 'The company Cost Per Mile profile.',
                    content: { [json]: { schema: { type: 'object', properties: { data: { $ref: '#/components/schemas/CostProfile' } } } } },
                },
                '401': { $ref: '#/components/responses/Unauthorized' },
                '403': { $ref: '#/components/responses/Forbidden' },
                '429': { $ref: '#/components/responses/RateLimited' },
            },
        },
        patch: {
            tags: ['Cost Per Mile'],
            operationId: 'updateCostProfile',
            summary: 'Update Cost Per Mile profile',
            description: 'Save monthly miles, fuel lock state, itemized costs, and target margin. Requires `costs:write`.',
            'x-status': 'live',
            requestBody: { required: true, content: { [json]: { schema: { $ref: '#/components/schemas/CostProfileWrite' } } } },
            responses: {
                '200': {
                    description: 'Updated Cost Per Mile profile.',
                    content: { [json]: { schema: { type: 'object', properties: { data: { $ref: '#/components/schemas/CostProfile' } } } } },
                },
                '400': { description: 'The body did not match the schema.', content: { [json]: { schema: { $ref: '#/components/schemas/Error' } } } },
                '401': { $ref: '#/components/responses/Unauthorized' },
                '403': { $ref: '#/components/responses/Forbidden' },
                '429': { $ref: '#/components/responses/RateLimited' },
            },
        },
    },
    '/fuel/entries': {
        get: {
            tags: ['Fuel'],
            operationId: 'listFuelEntries',
            summary: 'List fuel entries',
            description: 'Fuel purchases for mileage and IFTA. Requires `fuel:read`.',
            'x-status': 'planned',
            parameters: [
                { name: 'from', in: 'query', schema: { type: 'string', format: 'date' } },
                { name: 'to', in: 'query', schema: { type: 'string', format: 'date' } },
                { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
            ],
            responses: {
                '200': {
                    description: 'Fuel entries.',
                    content: {
                        [json]: {
                            schema: {
                                type: 'object',
                                properties: {
                                    data: { type: 'array', items: { $ref: '#/components/schemas/FuelEntry' } },
                                },
                            },
                        },
                    },
                },
                '401': { $ref: '#/components/responses/Unauthorized' },
            },
        },
        post: {
            tags: ['Fuel'],
            operationId: 'createFuelEntry',
            summary: 'Create a fuel entry',
            description: 'Record a fuel purchase. Requires `fuel:write`.',
            'x-status': 'planned',
            requestBody: { required: true, content: { [json]: { schema: { $ref: '#/components/schemas/FuelEntryWrite' } } } },
            responses: {
                '201': {
                    description: 'Entry created.',
                    content: { [json]: { schema: { type: 'object', properties: { data: { $ref: '#/components/schemas/FuelEntry' } } } } },
                },
            },
        },
    },
    '/fuel/receipts/scan': {
        post: {
            tags: ['Fuel'],
            operationId: 'scanFuelReceipt',
            summary: 'Scan a fuel receipt',
            description: 'Upload a receipt image or PDF for OCR extraction. Requires `fuel:write`.',
            'x-status': 'planned',
            requestBody: {
                required: true,
                content: {
                    'multipart/form-data': {
                        schema: {
                            type: 'object',
                            required: ['file'],
                            properties: { file: { type: 'string', format: 'binary' } },
                        },
                    },
                },
            },
            responses: {
                '202': {
                    description: 'Scan accepted.',
                    content: { [json]: { schema: { type: 'object', properties: { data: { $ref: '#/components/schemas/FuelReceiptScan' } } } } },
                },
                '422': { $ref: '#/components/responses/Unprocessable' },
            },
        },
    },
    '/fuel/mileage-summary': {
        get: {
            tags: ['Fuel'],
            operationId: 'getFuelMileageSummary',
            summary: 'Fuel and mileage summary',
            description: 'Aggregated MPG and gallons by state for a date range. Requires `fuel:read`.',
            'x-status': 'planned',
            parameters: [
                { name: 'from', in: 'query', required: true, schema: { type: 'string', format: 'date' } },
                { name: 'to', in: 'query', required: true, schema: { type: 'string', format: 'date' } },
            ],
            responses: {
                '200': {
                    description: 'Summary statistics.',
                    content: { [json]: { schema: { type: 'object', properties: { data: { $ref: '#/components/schemas/FuelMileageSummary' } } } } },
                },
            },
        },
    },
    '/eld/imports/csv': {
        post: {
            tags: ['ELD Ingestion'],
            operationId: 'importEldCsv',
            summary: 'Import FMCSA ELD CSV',
            description:
                'Import a universal FMCSA 49 CFR 395 CSV export from any certified ELD. Requires `eld:write`.',
            'x-status': 'planned',
            requestBody: {
                required: true,
                content: {
                    'multipart/form-data': {
                        schema: {
                            type: 'object',
                            required: ['file'],
                            properties: { file: { type: 'string', format: 'binary' } },
                        },
                    },
                },
            },
            responses: {
                '202': {
                    description: 'Import queued.',
                    content: { [json]: { schema: { type: 'object', properties: { data: { $ref: '#/components/schemas/EldImport' } } } } },
                },
                '422': { $ref: '#/components/responses/Unprocessable' },
            },
        },
    },
    '/eld/imports/pdf': {
        post: {
            tags: ['ELD Ingestion'],
            operationId: 'importEldPdf',
            summary: 'Import ELD log PDF',
            description: 'Import an 8–14 day ELD log PDF for mileage reconciliation. Requires `eld:write`.',
            'x-status': 'planned',
            requestBody: {
                required: true,
                content: {
                    'multipart/form-data': {
                        schema: {
                            type: 'object',
                            required: ['file'],
                            properties: { file: { type: 'string', format: 'binary' } },
                        },
                    },
                },
            },
            responses: {
                '202': {
                    description: 'Import queued.',
                    content: { [json]: { schema: { type: 'object', properties: { data: { $ref: '#/components/schemas/EldImport' } } } } },
                },
                '422': { $ref: '#/components/responses/Unprocessable' },
            },
        },
    },
    '/eld/imports': {
        get: {
            tags: ['ELD Ingestion'],
            operationId: 'listEldImports',
            summary: 'List ELD imports',
            description: 'Recent CSV and PDF import jobs. Requires `eld:write`.',
            'x-status': 'planned',
            responses: {
                '200': {
                    description: 'Import jobs.',
                    content: {
                        [json]: {
                            schema: {
                                type: 'object',
                                properties: { data: { type: 'array', items: { $ref: '#/components/schemas/EldImport' } } },
                            },
                        },
                    },
                },
            },
        },
    },
    '/eld/state-mileage': {
        get: {
            tags: ['ELD Ingestion'],
            operationId: 'getEldStateMileage',
            summary: 'State mileage from ELD',
            description: 'State-by-state miles for a quarter derived from imported logs. Requires `eld:write`.',
            'x-status': 'planned',
            parameters: [{ name: 'quarter', in: 'query', required: true, schema: { type: 'string', pattern: '^\\d{4}-Q[1-4]$' } }],
            responses: {
                '200': {
                    description: 'Mileage by state.',
                    content: { [json]: { schema: { type: 'object', properties: { data: { $ref: '#/components/schemas/EldStateMileage' } } } } },
                },
            },
        },
    },
    '/ifta/smart-optimize': {
        post: {
            tags: ['IFTA'],
            operationId: 'smartOptimizeIftaRoute',
            summary: 'Smart IFTA fuel optimizer',
            description: 'State mileage, net-of-tax diesel prices, and a reserve-aware fuel plan. Requires `ifta:read`.',
            'x-status': 'live',
            requestBody: {
                required: true,
                content: {
                    [json]: {
                        schema: { $ref: '#/components/schemas/SmartIftaOptimizeRequest' },
                        example: {
                            origin: 'Dallas, TX',
                            destination: 'Atlanta, GA',
                            mpg: 6.5,
                            tank_capacity_gal: 200,
                            current_fuel_gal: 80,
                            reserve_percent: 15,
                            sample: true,
                        },
                    },
                },
            },
            responses: {
                '200': {
                    description: 'Optimized fuel plan.',
                    content: { [json]: { schema: { type: 'object', properties: { data: { $ref: '#/components/schemas/SmartIftaOptimizeResult' } } } } },
                },
            },
        },
    },
    '/telematics/gps': {
        post: {
            tags: ['Telematics'],
            operationId: 'ingestGpsBreadcrumb',
            summary: 'Ingest GPS breadcrumb',
            description: 'Store a GPS point from Teltonika/Traccar, Geotab, Samsara, or Motive and roll recent points into state miles. Requires `telematics:write`.',
            'x-status': 'live',
            requestBody: {
                required: true,
                content: {
                    [json]: {
                        schema: { $ref: '#/components/schemas/GpsBreadcrumbWrite' },
                        example: {
                            vehicle_id: '101',
                            lat: 32.7767,
                            lng: -96.797,
                            timestamp: '2026-12-20T15:04:00.000Z',
                            speed_mph: 62,
                            heading: 88,
                            odometer: 120512,
                            ignition: true,
                            source: 'motive',
                        },
                    },
                },
            },
            responses: {
                '201': {
                    description: 'Breadcrumb stored.',
                    content: { [json]: { schema: { type: 'object', properties: { data: { $ref: '#/components/schemas/GpsBreadcrumb' } } } } },
                },
            },
        },
    },
    '/ifta/reports': {
        get: {
            tags: ['IFTA'],
            operationId: 'listIftaReports',
            summary: 'List IFTA reports',
            description: 'Quarterly IFTA report summaries from synced trips and fuel. Requires `ifta:read` and own-authority operating mode.',
            'x-status': 'live',
            responses: {
                '200': {
                    description: 'Reports.',
                    content: {
                        [json]: {
                            schema: {
                                type: 'object',
                                properties: { data: { type: 'array', items: { $ref: '#/components/schemas/IftaReport' } } },
                            },
                        },
                    },
                },
            },
        },
    },
    '/ifta/reports/{quarter}': {
        get: {
            tags: ['IFTA'],
            operationId: 'getIftaReport',
            summary: 'Get IFTA report',
            description: 'Detailed quarterly IFTA report with state miles, truck miles, and fuel by state. Requires `ifta:read` and own-authority operating mode.',
            'x-status': 'live',
            parameters: [{ name: 'quarter', in: 'path', required: true, schema: { type: 'string', pattern: '^\\d{4}-Q[1-4]$' } }],
            responses: {
                '200': {
                    description: 'Report detail.',
                    content: { [json]: { schema: { type: 'object', properties: { data: { $ref: '#/components/schemas/IftaReport' } } } } },
                },
            },
        },
    },
    '/fuel/purchases': {
        get: {
            tags: ['IFTA'],
            operationId: 'listFuelPurchases',
            summary: 'List fuel purchases',
            description: 'Fuel log rows with gallons, price, state, location, and odometer. Requires `ifta:read` and own-authority operating mode.',
            'x-status': 'live',
            responses: { '200': { description: 'Fuel purchases.' } },
        },
    },
    '/ifta/tax-rates': {
        get: {
            tags: ['IFTA'],
            operationId: 'listIftaTaxRates',
            summary: 'IFTA tax rates',
            description: 'Published tax rates by state and quarter. Requires `ifta:read`.',
            'x-status': 'planned',
            parameters: [{ name: 'quarter', in: 'query', schema: { type: 'string', pattern: '^\\d{4}-Q[1-4]$' } }],
            responses: {
                '200': {
                    description: 'Tax rates.',
                    content: {
                        [json]: {
                            schema: {
                                type: 'object',
                                properties: { data: { type: 'array', items: { $ref: '#/components/schemas/IftaTaxRate' } } },
                            },
                        },
                    },
                },
            },
        },
    },
    '/ifta/filings/{quarter}/export': {
        post: {
            tags: ['IFTA'],
            operationId: 'exportIftaFiling',
            summary: 'Export IFTA filing package',
            description: 'Generate a filing export for the given quarter. Requires `ifta:read`.',
            'x-status': 'planned',
            parameters: [{ name: 'quarter', in: 'path', required: true, schema: { type: 'string', pattern: '^\\d{4}-Q[1-4]$' } }],
            responses: {
                '200': {
                    description: 'Signed download URL for the export.',
                    content: {
                        [json]: {
                            schema: {
                                type: 'object',
                                properties: {
                                    data: {
                                        type: 'object',
                                        properties: {
                                            download_url: { type: 'string', format: 'uri' },
                                            expires_at: { type: 'string', format: 'date-time' },
                                        },
                                    },
                                },
                            },
                        },
                    },
                },
            },
        },
    },
    '/settlements': {
        get: {
            tags: ['Settlements'],
            operationId: 'listSettlements',
            summary: 'List settlements',
            description: 'Driver settlement statements for the company that owns the API key. Requires `settlements:read`.',
            'x-status': 'live',
            responses: {
                '200': {
                    description: 'Settlements.',
                    content: {
                        [json]: {
                            schema: {
                                type: 'object',
                                properties: { data: { type: 'array', items: { $ref: '#/components/schemas/Settlement' } } },
                            },
                        },
                    },
                },
                '401': { $ref: '#/components/responses/Unauthorized' },
                '403': { $ref: '#/components/responses/Forbidden' },
            },
        },
        post: {
            tags: ['Settlements'],
            operationId: 'createSettlement',
            summary: 'Create settlement',
            description: 'Create a draft settlement statement. Requires `settlements:write`. Emits `settlement.created`.',
            'x-status': 'live',
            requestBody: { required: true, content: { [json]: { schema: { $ref: '#/components/schemas/SettlementWrite' } } } },
            responses: {
                '201': {
                    description: 'Settlement created.',
                    content: { [json]: { schema: { type: 'object', properties: { data: { $ref: '#/components/schemas/Settlement' } } } } },
                },
                '400': { description: 'The body did not match the schema.', content: { [json]: { schema: { $ref: '#/components/schemas/Error' } } } },
                '401': { $ref: '#/components/responses/Unauthorized' },
                '403': { $ref: '#/components/responses/Forbidden' },
            },
        },
    },
    '/settlements/pay-plans': {
        get: {
            tags: ['Settlements'],
            operationId: 'listPayPlans',
            summary: 'List pay plans',
            description: 'Pay plan templates. Requires `settlements:read`.',
            'x-status': 'live',
            responses: {
                '200': {
                    description: 'Pay plans.',
                    content: {
                        [json]: {
                            schema: {
                                type: 'object',
                                properties: { data: { type: 'array', items: { $ref: '#/components/schemas/PayPlan' } } },
                            },
                        },
                    },
                },
            },
        },
        post: {
            tags: ['Settlements'],
            operationId: 'createPayPlan',
            summary: 'Create pay plan',
            description: 'Create a pay plan template. Requires `settlements:write`.',
            'x-status': 'live',
            requestBody: { required: true, content: { [json]: { schema: { $ref: '#/components/schemas/PayPlanWrite' } } } },
            responses: {
                '201': { description: 'Pay plan created.', content: { [json]: { schema: { type: 'object', properties: { data: { $ref: '#/components/schemas/PayPlan' } } } } } },
            },
        },
    },
    '/settlements/deductions': {
        get: {
            tags: ['Settlements'],
            operationId: 'listSettlementDeductions',
            summary: 'List settlement deductions',
            description: 'Recurring and one-off deduction templates. Requires `settlements:read`.',
            'x-status': 'live',
            responses: {
                '200': {
                    description: 'Deductions.',
                    content: {
                        [json]: {
                            schema: {
                                type: 'object',
                                properties: { data: { type: 'array', items: { $ref: '#/components/schemas/SettlementDeduction' } } },
                            },
                        },
                    },
                },
            },
        },
        post: {
            tags: ['Settlements'],
            operationId: 'createSettlementDeduction',
            summary: 'Create settlement deduction',
            description: 'Create a deduction or escrow rule. Requires `settlements:write`.',
            'x-status': 'live',
            requestBody: { required: true, content: { [json]: { schema: { $ref: '#/components/schemas/SettlementDeductionWrite' } } } },
            responses: {
                '201': {
                    description: 'Deduction created.',
                    content: { [json]: { schema: { type: 'object', properties: { data: { $ref: '#/components/schemas/SettlementDeduction' } } } } },
                },
            },
        },
    },
    '/settlements/{id}': {
        get: {
            tags: ['Settlements'],
            operationId: 'getSettlement',
            summary: 'Get settlement',
            description: 'Settlement detail including line items. A statement owned by another company is not found. Requires `settlements:read`.',
            'x-status': 'live',
            parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
            responses: {
                '200': {
                    description: 'Settlement.',
                    content: { [json]: { schema: { type: 'object', properties: { data: { $ref: '#/components/schemas/Settlement' } } } } },
                },
                '404': { $ref: '#/components/responses/NotFound' },
            },
        },
        patch: {
            tags: ['Settlements'],
            operationId: 'patchSettlement',
            summary: 'Update settlement',
            description: 'Update line items or move status to approved or paid. Requires `settlements:write`. Approval emits `settlement.approved`; marking paid emits `settlement.paid`.',
            'x-status': 'live',
            parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
            requestBody: { required: true, content: { [json]: { schema: { $ref: '#/components/schemas/SettlementPatch' } } } },
            responses: {
                '200': {
                    description: 'Updated settlement.',
                    content: { [json]: { schema: { type: 'object', properties: { data: { $ref: '#/components/schemas/Settlement' } } } } },
                },
                '404': { $ref: '#/components/responses/NotFound' },
                '409': { description: 'The status change is not allowed.', content: { [json]: { schema: { $ref: '#/components/schemas/Error' } } } },
            },
        },
    },
    '/settlements/{id}/pdf': {
        get: {
            tags: ['Settlements'],
            operationId: 'getSettlementPdf',
            summary: 'Download settlement PDF',
            description:
                'Generates a US Letter settlement statement PDF for the statement. Browser sessions and API keys are supported; office roles (`tenant_owner`, `dispatcher`) may download tenant statements, while drivers may only download their own. Requires `settlements:read` for API key access.',
            'x-status': 'live',
            parameters: [
                { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
                {
                    name: 'inline',
                    in: 'query',
                    required: false,
                    schema: { type: 'string', enum: ['1'] },
                    description: 'When `1`, returns `Content-Disposition: inline` for preview instead of attachment download.',
                },
            ],
            responses: {
                '200': {
                    description: 'Settlement statement PDF.',
                    content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } },
                    headers: {
                        'Content-Disposition': {
                            schema: { type: 'string' },
                            description: 'attachment or inline filename for the PDF.',
                        },
                        'Cache-Control': {
                            schema: { type: 'string' },
                            description: 'Always `private, no-store`.',
                        },
                    },
                },
                '401': { $ref: '#/components/responses/Unauthorized' },
                '403': { $ref: '#/components/responses/Forbidden' },
                '404': { $ref: '#/components/responses/NotFound' },
            },
        },
    },
    '/webhooks': {
        get: {
            tags: ['Webhooks'],
            operationId: 'listWebhooks',
            summary: 'List webhooks',
            description: 'Configured outbound webhook endpoints. Requires `webhooks:manage`.',
            'x-status': 'planned',
            responses: {
                '200': {
                    description: 'Webhooks.',
                    content: {
                        [json]: {
                            schema: {
                                type: 'object',
                                properties: { data: { type: 'array', items: { $ref: '#/components/schemas/Webhook' } } },
                            },
                        },
                    },
                },
            },
        },
        post: {
            tags: ['Webhooks'],
            operationId: 'createWebhook',
            summary: 'Create webhook',
            description: 'Subscribe to Tevu events at your HTTPS URL. Requires `webhooks:manage`.',
            'x-status': 'planned',
            requestBody: { required: true, content: { [json]: { schema: { $ref: '#/components/schemas/WebhookCreate' } } } },
            responses: {
                '201': {
                    description: 'Webhook created; signing secret shown once.',
                    content: {
                        [json]: {
                            schema: {
                                type: 'object',
                                properties: {
                                    data: { $ref: '#/components/schemas/Webhook' },
                                    secret: { type: 'string' },
                                },
                            },
                        },
                    },
                },
            },
        },
    },
    '/equipment': {
        get: {
            tags: ['Equipment'],
            operationId: 'listEquipment',
            summary: 'List equipment',
            description: 'Tractors and trailers for the company that owns the API key. Browser sessions are also supported. Requires `equipment:read`.',
            'x-status': 'live',
            responses: {
                '200': { description: 'Equipment units.', content: { [json]: { schema: { type: 'object', properties: { data: { type: 'array', items: { $ref: '#/components/schemas/EquipmentUnit' } } } } } } },
                '401': { $ref: '#/components/responses/Unauthorized' },
                '403': { $ref: '#/components/responses/Forbidden' },
            },
        },
        post: {
            tags: ['Equipment'],
            operationId: 'createEquipment',
            summary: 'Create unit',
            description: 'Add a tractor or trailer. Requires `equipment:write`.',
            'x-status': 'live',
            requestBody: { required: true, content: { [json]: { schema: { $ref: '#/components/schemas/EquipmentUnitWrite' } } } },
            responses: {
                '201': { description: 'Unit created.', content: { [json]: { schema: { type: 'object', properties: { data: { $ref: '#/components/schemas/EquipmentUnit' } } } } } },
                '400': { description: 'The body did not match the schema.', content: { [json]: { schema: { $ref: '#/components/schemas/Error' } } } },
                '401': { $ref: '#/components/responses/Unauthorized' },
                '403': { $ref: '#/components/responses/Forbidden' },
            },
        },
    },
    '/equipment/{id}': {
        get: {
            tags: ['Equipment'],
            operationId: 'getEquipment',
            summary: 'Get unit',
            description: 'One unit. A unit owned by another company is not found. Requires `equipment:read`.',
            'x-status': 'live',
            parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
            responses: {
                '200': { description: 'Unit.', content: { [json]: { schema: { type: 'object', properties: { data: { $ref: '#/components/schemas/EquipmentUnit' } } } } } },
                '404': { $ref: '#/components/responses/NotFound' },
            },
        },
        patch: {
            tags: ['Equipment'],
            operationId: 'updateEquipment',
            summary: 'Update unit',
            description: 'Update identity, odometer, or status. Requires `equipment:write`.',
            'x-status': 'live',
            parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
            requestBody: { required: true, content: { [json]: { schema: { $ref: '#/components/schemas/EquipmentUnitWrite' } } } },
            responses: {
                '200': { description: 'Unit updated.', content: { [json]: { schema: { type: 'object', properties: { data: { $ref: '#/components/schemas/EquipmentUnit' } } } } } },
                '404': { $ref: '#/components/responses/NotFound' },
            },
        },
        delete: {
            tags: ['Equipment'],
            operationId: 'deleteEquipment',
            summary: 'Delete unit',
            description: 'Delete a unit. Requires `equipment:write`.',
            'x-status': 'live',
            parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
            responses: {
                '200': { description: 'Unit deleted.' },
                '404': { $ref: '#/components/responses/NotFound' },
            },
        },
    },
    '/equipment/maintenance': {
        get: {
            tags: ['Equipment'],
            operationId: 'listEquipmentMaintenance',
            summary: 'List maintenance logs',
            description: 'Repair and service records. Requires `equipment:read`.',
            'x-status': 'live',
            responses: {
                '200': { description: 'Maintenance logs.', content: { [json]: { schema: { type: 'object', properties: { data: { type: 'array', items: { $ref: '#/components/schemas/EquipmentMaintenance' } } } } } } },
            },
        },
        post: {
            tags: ['Equipment'],
            operationId: 'createEquipmentMaintenance',
            summary: 'Log repair',
            description: 'Create a maintenance record. Requires `equipment:write`. Emits `equipment.repair_logged`.',
            'x-status': 'live',
            requestBody: { required: true, content: { [json]: { schema: { $ref: '#/components/schemas/EquipmentMaintenanceWrite' } } } },
            responses: {
                '201': { description: 'Repair logged.', content: { [json]: { schema: { type: 'object', properties: { data: { $ref: '#/components/schemas/EquipmentMaintenance' } } } } } },
            },
        },
    },
    '/equipment/maintenance/{id}/invoice': {
        get: {
            tags: ['Equipment'],
            operationId: 'getEquipmentInvoice',
            summary: 'Download invoice',
            description: 'Short-lived signed URL for a tenant-scoped invoice. Requires `equipment:read`.',
            'x-status': 'live',
            parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
            responses: {
                '200': { description: 'Signed invoice URL.' },
                '404': { $ref: '#/components/responses/NotFound' },
            },
        },
        post: {
            tags: ['Equipment'],
            operationId: 'uploadEquipmentInvoice',
            summary: 'Upload invoice',
            description: 'Store a PDF, JPG, or PNG invoice in private tenant-scoped storage. Send JSON with base64 content or multipart form data. Requires `equipment:write`.',
            'x-status': 'live',
            parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
            requestBody: {
                required: true,
                content: {
                    [json]: {
                        schema: {
                            type: 'object',
                            required: ['file_name', 'content_base64'],
                            properties: {
                                file_name: { type: 'string' },
                                mime_type: { type: 'string', enum: ['application/pdf', 'image/jpeg', 'image/png'] },
                                content_base64: { type: 'string' },
                            },
                        },
                    },
                    'multipart/form-data': {
                        schema: {
                            type: 'object',
                            required: ['file'],
                            properties: { file: { type: 'string', format: 'binary' } },
                        },
                    },
                },
            },
            responses: {
                '200': { description: 'Invoice stored.', content: { [json]: { schema: { type: 'object', properties: { data: { $ref: '#/components/schemas/EquipmentMaintenance' } } } } } },
                '404': { $ref: '#/components/responses/NotFound' },
            },
        },
    },
    '/equipment/pm-schedules': {
        get: {
            tags: ['Equipment'],
            operationId: 'listEquipmentPmSchedules',
            summary: 'List PM schedules',
            description: 'Preventive maintenance intervals. Requires `equipment:read`.',
            'x-status': 'live',
            responses: {
                '200': { description: 'PM schedules.', content: { [json]: { schema: { type: 'object', properties: { data: { type: 'array', items: { $ref: '#/components/schemas/EquipmentPmSchedule' } } } } } } },
            },
        },
        post: {
            tags: ['Equipment'],
            operationId: 'createEquipmentPmSchedule',
            summary: 'Create PM schedule',
            description: 'Add a PM interval. Requires `equipment:write`.',
            'x-status': 'live',
            requestBody: { required: true, content: { [json]: { schema: { $ref: '#/components/schemas/EquipmentPmScheduleWrite' } } } },
            responses: {
                '201': { description: 'PM schedule created.' },
            },
        },
    },
    '/equipment/pm-schedules/{id}': {
        patch: {
            tags: ['Equipment'],
            operationId: 'completeEquipmentPmSchedule',
            summary: 'Mark PM completed',
            description: 'Recalculate next due odometer and date. Requires `equipment:write`.',
            'x-status': 'live',
            parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
            responses: {
                '200': { description: 'PM schedule updated.' },
            },
        },
    },
    '/equipment/dvirs': {
        get: {
            tags: ['Equipment'],
            operationId: 'listEquipmentDvirs',
            summary: 'List DVIR inspections',
            description: 'Pre-trip and post-trip reports. Requires `equipment:read`.',
            'x-status': 'live',
            responses: {
                '200': { description: 'DVIR inspections.', content: { [json]: { schema: { type: 'object', properties: { data: { type: 'array', items: { $ref: '#/components/schemas/EquipmentDvir' } } } } } } },
            },
        },
        post: {
            tags: ['Equipment'],
            operationId: 'createEquipmentDvir',
            summary: 'Submit DVIR',
            description: 'Submit a cab inspection. Requires `equipment:write`. Defects emit `equipment.dvir_defect_reported`.',
            'x-status': 'live',
            requestBody: { required: true, content: { [json]: { schema: { $ref: '#/components/schemas/EquipmentDvirWrite' } } } },
            responses: {
                '201': { description: 'DVIR submitted.' },
            },
        },
    },
    '/equipment/dvirs/{id}': {
        patch: {
            tags: ['Equipment'],
            operationId: 'resolveEquipmentDvir',
            summary: 'Resolve DVIR defects',
            description: 'Mark open defects resolved. Requires `equipment:write`.',
            'x-status': 'live',
            parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
            responses: {
                '200': { description: 'DVIR resolved.' },
            },
        },
    },
    '/integrations': {
        get: {
            tags: ['Integrations'],
            operationId: 'listIntegrations',
            summary: 'List integrations',
            description:
                'Marketplace apps and connection status for the company that owns the API key. OAuth tokens are never returned. ELD apps are omitted unless the company operating mode is own authority. Requires `integrations:read`.',
            'x-status': 'live',
            responses: {
                '200': {
                    description: 'Integrations for this company.',
                    content: { [json]: { schema: { $ref: '#/components/schemas/IntegrationList' } } },
                },
            },
        },
    },
    '/integrations/motive/locations': {
        get: {
            tags: ['Integrations'],
            operationId: 'listMotiveLocations',
            summary: 'List Motive truck positions',
            description: 'Latest GPS, speed, heading, and current driver. Requires `integrations:read` and own-authority operating mode.',
            'x-status': 'live',
            responses: { '200': { description: 'Truck positions.' } },
        },
    },
    '/integrations/motive/hos': {
        get: {
            tags: ['Integrations'],
            operationId: 'listMotiveHos',
            summary: 'List Motive HOS clocks',
            description: 'Remaining drive, shift, and cycle hours. Requires `integrations:read` and own-authority operating mode.',
            'x-status': 'live',
            responses: { '200': { description: 'Driver HOS clocks.' } },
        },
    },
    '/integrations/motive/drivers': {
        get: {
            tags: ['Integrations'],
            operationId: 'listMotiveDrivers',
            summary: 'List Motive driver links',
            description: 'Motive drivers matched by email, then username or phone. Requires `integrations:read` and own-authority operating mode.',
            'x-status': 'live',
            responses: { '200': { description: 'Driver links.' } },
        },
    },
    '/integrations/{slug}': {
        get: {
            tags: ['Integrations'],
            operationId: 'getIntegration',
            summary: 'Get integration',
            description:
                'One marketplace app and its connection status. For QuickBooks, also returns feed_status, account mappings, webhook_url, and quickbooks_data_feeds. Requires `integrations:read`.',
            'x-status': 'live',
            parameters: [{ name: 'slug', in: 'path', required: true, schema: { type: 'string' } }],
            responses: {
                '200': { description: 'Integration status.', content: { [json]: { schema: { type: 'object', properties: { data: { $ref: '#/components/schemas/Integration' } } } } } },
                '404': { $ref: '#/components/responses/NotFound' },
            },
        },
    },
    '/dashboard/summary': {
        get: {
            tags: ['Dashboard'],
            operationId: 'getDashboardSummary',
            summary: 'Dashboard summary',
            description:
                'Fleet Overview KPI totals for the caller company using tenant timezone boundaries. Fuel cost sums diesel and DEF `fuel_purchases.total_cents` (not gross minus BCO net). Requires `loads:read`.',
            'x-status': 'live',
            parameters: [
                {
                    name: 'period',
                    in: 'query',
                    schema: { type: 'string', enum: ['month', 'ytd', 'last_year', 'last_12_months'], default: 'ytd' },
                    description: 'Dashboard period (defaults to year to date).',
                },
            ],
            responses: { '200': { description: 'Dashboard summary.' }, '403': { $ref: '#/components/responses/Forbidden' } },
        },
    },
    '/reports/summary': {
        get: {
            tags: ['Reports'],
            operationId: 'getReportsSummary',
            summary: 'Report summary',
            description: 'KPI totals, period-over-period deltas, and the settlement equation for the caller company. Requires `reports:read`.',
            'x-status': 'live',
            parameters: [
                { name: 'period', in: 'query', schema: { type: 'string', enum: ['week', 'month', 'quarter', 'year', 'custom'] } },
                { name: 'year', in: 'query', schema: { type: 'integer' } },
                { name: 'truck', in: 'query', schema: { type: 'string' } },
                { name: 'driver', in: 'query', schema: { type: 'string' } },
            ],
            responses: { '200': { description: 'Report summary.' }, '403': { $ref: '#/components/responses/Forbidden' } },
        },
    },
    '/reports/sheets': {
        get: {
            tags: ['Reports'],
            operationId: 'getReportsSheet',
            summary: 'Report sheet rows',
            description: 'Rows for the active sheet (`weekly`, `annual`, `loads`, or `expenses`). Requires `reports:read`.',
            'x-status': 'live',
            parameters: [{ name: 'sheet', in: 'query', schema: { type: 'string', enum: ['weekly', 'annual', 'loads', 'expenses'] } }],
            responses: { '200': { description: 'Sheet rows.' }, '403': { $ref: '#/components/responses/Forbidden' } },
        },
    },
    '/reports/export': {
        get: {
            tags: ['Reports'],
            operationId: 'exportReports',
            summary: 'Export a report',
            description: 'CSV of the active sheet, an XLSX workbook, or a PDF report. Requires `reports:read`.',
            'x-status': 'live',
            parameters: [
                { name: 'format', in: 'query', schema: { type: 'string', enum: ['csv', 'xlsx', 'pdf'] } },
                { name: 'paper', in: 'query', schema: { type: 'string', enum: ['letter', 'a4'] } },
            ],
            responses: { '200': { description: 'Exported file.' }, '403': { $ref: '#/components/responses/Forbidden' } },
        },
    },
    '/billing/subscription': {
        get: {
            tags: ['Billing'],
            operationId: 'getBillingSubscription',
            summary: 'Get subscription',
            description: 'Current plan and subscription status for the company that owns the API key. Requires `billing:read`.',
            'x-status': 'live',
            responses: { '200': { description: 'Subscription snapshot.' }, '403': { $ref: '#/components/responses/Forbidden' } },
        },
    },
    '/billing/invoices': {
        get: {
            tags: ['Billing'],
            operationId: 'listBillingInvoices',
            summary: 'List invoices',
            description: 'Recent invoices for the company. Requires `billing:read`.',
            'x-status': 'live',
            responses: { '200': { description: 'Invoice list.' }, '403': { $ref: '#/components/responses/Forbidden' } },
        },
    },
    '/billing/payment-methods': {
        get: {
            tags: ['Billing'],
            operationId: 'listBillingPaymentMethods',
            summary: 'List payment methods',
            description: 'Saved cards and bank accounts for the company. Requires `billing:read`.',
            'x-status': 'live',
            responses: { '200': { description: 'Payment method list.' }, '403': { $ref: '#/components/responses/Forbidden' } },
        },
    },
    '/contacts/{id}': {
        delete: {
            tags: ['Contacts'],
            operationId: 'deleteContact',
            summary: 'Delete contact',
            description: 'Permanently delete a contact for your company. Requires `contacts:write`. Emits `contact.deleted`. Linked loads keep saved name and address snapshots.',
            'x-status': 'live',
            parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
            responses: {
                '200': {
                    description: 'Contact deleted.',
                    content: {
                        [json]: {
                            schema: {
                                type: 'object',
                                properties: {
                                    data: {
                                        type: 'object',
                                        properties: {
                                            id: { type: 'string', format: 'uuid' },
                                            deleted: { type: 'boolean', const: true },
                                            full_name: { type: 'string' },
                                        },
                                    },
                                },
                            },
                        },
                    },
                },
                '404': { $ref: '#/components/responses/NotFound' },
            },
        },
    },
    '/activity': {
        get: {
            tags: ['Audit Log'],
            operationId: 'listActivity',
            summary: 'List audit log activity',
            description: 'Tenant-visible activity for the company that owns the API key. Staff actions appear as Tevu Support. Requires `audit:read`.',
            'x-status': 'live',
            parameters: [
                { name: 'area', in: 'query', schema: { type: 'string' } },
                { name: 'action', in: 'query', schema: { type: 'string' } },
                { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100 } },
                { name: 'offset', in: 'query', schema: { type: 'integer', minimum: 0 } },
            ],
            responses: {
                '200': { description: 'Activity rows for this company.' },
                '403': { $ref: '#/components/responses/Forbidden' },
            },
        },
    },
    '/admin/metrics': {
        get: {
            tags: ['Admin Console'],
            operationId: 'getAdminMetrics',
            summary: 'Read Admin Dashboard metrics',
            description: 'Platform staff session required. Returns live MRR, signup, status, conversion, churn, and plan-mix series. The trial-to-paid funnel is Signed up, Started trial, Finished setup, then Paid; each stage is a subset of the previous stage. Tenant API keys receive 403. Documented scope `metrics:read`.',
            'x-status': 'live',
            security: [],
            responses: {
                '200': { description: 'Admin Dashboard metrics payload.' },
                '403': { $ref: '#/components/responses/Forbidden' },
            },
        },
    },
    '/admin/{resource}': {
        get: {
            tags: ['Admin Console'],
            operationId: 'getAdminResource',
            summary: 'Read an admin console resource',
            description: 'Platform staff session required. `resource` is `plans`, `billing`, `health`, `settings`, or `notifications`. Tenant API keys receive 403.',
            'x-status': 'live',
            security: [],
            parameters: [{ name: 'resource', in: 'path', required: true, schema: { type: 'string', enum: ['plans', 'billing', 'health', 'settings', 'notifications'] } }],
            responses: {
                '200': { description: 'Admin resource payload.' },
                '403': { $ref: '#/components/responses/Forbidden' },
            },
        },
    },
    '/webhooks/{id}': {
        delete: {
            tags: ['Webhooks'],
            operationId: 'deleteWebhook',
            summary: 'Delete webhook',
            description: 'Remove a webhook subscription. Requires `webhooks:manage`.',
            'x-status': 'planned',
            parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
            responses: {
                '204': { description: 'Webhook deleted.' },
                '404': { $ref: '#/components/responses/NotFound' },
            },
        },
    },
} as const;