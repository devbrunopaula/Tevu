export const openApiComponents = {
    securitySchemes: {
        bearerAuth: {
            type: 'http' as const,
            scheme: 'bearer',
            description:
                'API key from Tevu Settings → API. Send `Authorization: Bearer tv_live_...`. All keys use the `tv_live_` prefix; test-mode keys are not available yet.',
        },
        oauth2: {
            type: 'oauth2' as const,
            description: 'Partner OAuth 2.0 for integrations (planned).',
            flows: {
                authorizationCode: {
                    authorizationUrl: 'https://tevu.app/oauth/authorize',
                    tokenUrl: 'https://tevu.app/oauth/token',
                    refreshUrl: 'https://tevu.app/oauth/token',
                    scopes: {
                        'loads:read': 'Read loads',
                        'loads:write': 'Create and update loads',
                        'fuel:read': 'Read fuel entries and summaries',
                        'fuel:write': 'Create fuel entries and scan receipts',
                        'eld:write': 'Import ELD logs',
                        'ifta:read': 'Read IFTA reports and tax rates',
                        'settlements:read': 'Read settlements',
                        'settlements:approve': 'Approve settlements',
                        'webhooks:manage': 'Create and delete webhooks',
                    },
                },
                clientCredentials: {
                    tokenUrl: 'https://tevu.app/oauth/token',
                    scopes: {
                        'loads:read': 'Read loads',
                        'loads:write': 'Create and update loads',
                        'fuel:read': 'Read fuel entries',
                        'fuel:write': 'Write fuel entries',
                        'eld:write': 'Import ELD logs',
                        'ifta:read': 'Read IFTA reports',
                        'settlements:read': 'Read settlements',
                        'settlements:approve': 'Approve settlements',
                        'webhooks:manage': 'Manage webhooks',
                    },
                },
            },
        },
    },
    schemas: {
        Error: {
            type: 'object',
            required: ['error'],
            properties: {
                error: {
                    type: 'object',
                    required: ['code', 'message'],
                    properties: {
                        code: { type: 'string', examples: ['unauthorized', 'rate_limited', 'not_found'] },
                        message: { type: 'string' },
                        details: {
                            type: 'array',
                            items: {
                                type: 'object',
                                properties: {
                                    path: { type: 'string' },
                                    message: { type: 'string' },
                                },
                            },
                        },
                    },
                },
            },
        },
        ApiStatus: {
            type: 'object',
            required: ['name', 'version', 'status', 'base_url', 'docs_url', 'openapi_url', 'live_endpoints'],
            properties: {
                name: { type: 'string', const: 'Tevu Public API' },
                version: { type: 'string', const: 'v1' },
                status: { type: 'string', enum: ['operational', 'degraded', 'maintenance'] },
                base_url: { type: 'string', format: 'uri' },
                docs_url: { type: 'string', format: 'uri' },
                openapi_url: { type: 'string', format: 'uri' },
                live_endpoints: { type: 'array', items: { type: 'string', format: 'uri' } },
            },
        },
        Load: {
            type: 'object',
            properties: {
                id: { type: 'string', format: 'uuid' },
                load_number: { type: ['string', 'null'] },
                status: { type: 'string', enum: ['booked', 'picked_up', 'in_route', 'delivered', 'settled'] },
                origin_city: { type: ['string', 'null'] },
                origin_state: { type: ['string', 'null'] },
                destination_city: { type: ['string', 'null'] },
                destination_state: { type: ['string', 'null'] },
                pickup_date: { type: ['string', 'null'], format: 'date' },
                delivery_date: { type: ['string', 'null'], format: 'date' },
                broker_or_agent: { type: ['string', 'null'] },
                loaded_miles: { type: ['number', 'null'] },
                linehaul_cents: { type: ['integer', 'null'] },
                fsc_cents: { type: ['integer', 'null'] },
                accessorials_cents: { type: ['integer', 'null'] },
                bco_share_percent: { type: ['number', 'null'] },
                bco_gross_cents: { type: ['integer', 'null'] },
                rpm: { type: ['number', 'null'] },
                created_at: { type: 'string', format: 'date-time' },
                updated_at: { type: 'string', format: 'date-time' },
            },
        },
        LoadWrite: {
            type: 'object',
            additionalProperties: false,
            properties: {
                load_number: { type: ['string', 'null'] },
                status: { type: 'string', enum: ['booked', 'picked_up', 'in_route', 'delivered', 'settled'] },
                origin_city: { type: ['string', 'null'] },
                origin_state: { type: ['string', 'null'] },
                destination_city: { type: ['string', 'null'] },
                destination_state: { type: ['string', 'null'] },
                pickup_date: { type: ['string', 'null'] },
                delivery_date: { type: ['string', 'null'] },
                broker_or_agent: { type: ['string', 'null'] },
                loaded_miles: { type: ['number', 'null'] },
                linehaul_cents: { type: ['integer', 'null'] },
                fsc_cents: { type: ['integer', 'null'] },
                accessorials_cents: { type: ['integer', 'null'] },
                bco_share_percent: { type: ['number', 'null'] },
            },
        },
        LoadList: {
            type: 'object',
            required: ['data', 'page', 'per_page', 'total'],
            properties: {
                data: { type: 'array', items: { $ref: '#/components/schemas/Load' } },
                page: { type: 'integer', minimum: 1 },
                per_page: { type: 'integer', minimum: 1, maximum: 100 },
                total: { type: 'integer', minimum: 0 },
            },
        },
        ProfitMapEnvelope: {
            type: 'object',
            required: ['data'],
            properties: {
                data: { $ref: '#/components/schemas/ProfitMap' },
            },
        },
        ProfitMap: {
            type: 'object',
            properties: {
                companyName: { type: 'string', example: 'North Freight' },
                query: {
                    type: 'object',
                    properties: {
                        mode: { type: 'string', enum: ['pickup', 'delivery'] },
                        metric: { type: 'string', enum: ['rpm', 'net_profit', 'load_count'] },
                        equipment: { type: 'string', nullable: true },
                        range: { type: 'string', enum: ['6m', '3m', '12m', 'ytd', 'all'] },
                        state: { type: 'string', nullable: true, example: 'FL' },
                    },
                },
                rangeLabel: { type: 'string', example: 'Last 6 Months' },
                rangeCaption: { type: 'string', example: 'Last 6 Months (Jul–Dec 2026)' },
                equipmentTypes: { type: 'array', items: { type: 'string' }, example: ['Dry Van', 'Reefer'] },
                tiers: {
                    type: 'object',
                    properties: {
                        strongMinPerMile: { type: 'number', example: 3.25 },
                        averageMinPerMile: { type: 'number', example: 2.5 },
                        breakEvenPerMile: { type: 'number', example: 2.5 },
                        source: { type: 'string', enum: ['cost_profile', 'defaults'] },
                    },
                },
                kpis: { type: 'object' },
                states: { type: 'array', items: { type: 'object' } },
                inspector: { type: 'object', nullable: true },
                selectedState: { type: 'string', nullable: true, example: 'FL' },
            },
        },
        LoadEnvelope: {
            type: 'object',
            required: ['data'],
            properties: {
                data: { $ref: '#/components/schemas/Load' },
            },
        },
        Document: {
            type: 'object',
            properties: {
                id: { type: 'string', format: 'uuid' },
                doc_type: { type: 'string', enum: ['rate_confirmation', 'bol', 'pod', 'other'] },
                file_name: { type: 'string' },
                mime_type: { type: 'string' },
                file_size_bytes: { type: 'integer' },
                download_url: { type: 'string', format: 'uri' },
                download_url_expires_at: { type: 'string', format: 'date-time' },
            },
        },
        DocumentList: {
            type: 'object',
            required: ['data'],
            properties: {
                data: { type: 'array', items: { $ref: '#/components/schemas/Document' } },
            },
        },
        DocumentEnvelope: {
            type: 'object',
            required: ['data'],
            properties: {
                data: { $ref: '#/components/schemas/Document' },
            },
        },
        DocumentCreateJson: {
            type: 'object',
            required: ['file_name', 'mime_type', 'content_base64'],
            properties: {
                file_name: { type: 'string' },
                mime_type: { type: 'string' },
                doc_type: { type: 'string', enum: ['rate_confirmation', 'bol', 'pod', 'other'], default: 'other' },
                content_base64: { type: 'string', contentEncoding: 'base64' },
            },
        },
        FuelEntry: {
            type: 'object',
            properties: {
                id: { type: 'string', format: 'uuid' },
                purchased_at: { type: 'string', format: 'date-time' },
                gallons: { type: 'number' },
                total_cents: { type: 'integer' },
                state: { type: 'string', minLength: 2, maxLength: 2 },
                odometer_miles: { type: ['integer', 'null'] },
                merchant_name: { type: ['string', 'null'] },
            },
        },
        FuelEntryWrite: {
            type: 'object',
            required: ['purchased_at', 'gallons', 'total_cents', 'state'],
            properties: {
                purchased_at: { type: 'string', format: 'date-time' },
                gallons: { type: 'number', exclusiveMinimum: 0 },
                total_cents: { type: 'integer', minimum: 0 },
                state: { type: 'string', minLength: 2, maxLength: 2 },
                odometer_miles: { type: ['integer', 'null'] },
                merchant_name: { type: ['string', 'null'] },
            },
        },
        FuelReceiptScan: {
            type: 'object',
            properties: {
                id: { type: 'string', format: 'uuid' },
                status: { type: 'string', enum: ['processing', 'completed', 'failed'] },
                extracted: { $ref: '#/components/schemas/FuelEntryWrite' },
            },
        },
        FuelMileageSummary: {
            type: 'object',
            properties: {
                from: { type: 'string', format: 'date' },
                to: { type: 'string', format: 'date' },
                total_gallons: { type: 'number' },
                total_miles: { type: 'number' },
                mpg: { type: 'number' },
                by_state: {
                    type: 'array',
                    items: {
                        type: 'object',
                        properties: {
                            state: { type: 'string' },
                            gallons: { type: 'number' },
                            miles: { type: 'number' },
                        },
                    },
                },
            },
        },
        EldImport: {
            type: 'object',
            properties: {
                id: { type: 'string', format: 'uuid' },
                source: { type: 'string', enum: ['csv', 'pdf'] },
                status: { type: 'string', enum: ['queued', 'processing', 'completed', 'failed'] },
                rows_imported: { type: ['integer', 'null'] },
                created_at: { type: 'string', format: 'date-time' },
            },
        },
        EldStateMileage: {
            type: 'object',
            properties: {
                quarter: { type: 'string', pattern: '^\\d{4}-Q[1-4]$' },
                states: {
                    type: 'array',
                    items: {
                        type: 'object',
                        properties: {
                            state: { type: 'string' },
                            miles: { type: 'number' },
                        },
                    },
                },
            },
        },
        IftaReport: {
            type: 'object',
            properties: {
                quarter: { type: 'string', pattern: '^\\d{4}-Q[1-4]$' },
                status: { type: 'string', enum: ['draft', 'ready', 'filed'] },
                total_miles: { type: 'number' },
                total_gallons: { type: 'number' },
            },
        },
        IftaTaxRate: {
            type: 'object',
            properties: {
                quarter: { type: 'string' },
                state: { type: 'string' },
                rate_cents_per_gallon: { type: 'number' },
            },
        },
        Settlement: {
            type: 'object',
            properties: {
                id: { type: 'string', format: 'uuid' },
                period_start: { type: 'string', format: 'date' },
                period_end: { type: 'string', format: 'date' },
                status: { type: 'string', enum: ['draft', 'pending_approval', 'approved', 'paid'] },
                net_cents: { type: 'integer' },
            },
        },
        SettlementDeduction: {
            type: 'object',
            properties: {
                id: { type: 'string', format: 'uuid' },
                label: { type: 'string' },
                amount_cents: { type: 'integer' },
            },
        },
        Webhook: {
            type: 'object',
            properties: {
                id: { type: 'string', format: 'uuid' },
                url: { type: 'string', format: 'uri' },
                events: { type: 'array', items: { type: 'string' } },
                secret_preview: { type: 'string' },
                created_at: { type: 'string', format: 'date-time' },
            },
        },
        WebhookCreate: {
            type: 'object',
            required: ['url', 'events'],
            properties: {
                url: { type: 'string', format: 'uri' },
                events: {
                    type: 'array',
                    minItems: 1,
                    items: {
                        type: 'string',
                        enum: [
                            'load.created',
                            'load.status_changed',
                            'fuel.entry_created',
                            'eld.import_completed',
                            'ifta.report_ready',
                            'settlement.approved',
                        ],
                    },
                },
            },
        },
    },
    responses: {
        Unauthorized: {
            description: 'Missing, invalid, revoked, or expired API key.',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
        },
        Forbidden: {
            description: 'The key lacks the required scope, or API access is paused or not on the plan.',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
        },
        RateLimited: {
            description: 'Per-key rate limit exceeded.',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
        },
        NotFound: {
            description: 'The resource is not available to the API key.',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
        },
        Unprocessable: {
            description: 'Planned file or log parsing endpoints: the upload could not be interpreted.',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
        },
    },
} as const;