import { PUBLIC_API_BASE_URL } from '@/lib/api/v1/types';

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
        title: 'Tevu API',
        version: '1.0.0',
        description: 'Read and update your company loads and load documents. Authenticate with an API key from Settings.',
    },
    servers: [{ url: PUBLIC_API_BASE_URL }],
    security: [{ bearerAuth: [] }],
    tags: [
        { name: 'Loads', description: 'Freight loads for the company that owns the API key.' },
        { name: 'Documents', description: 'Rate confirmations, BOLs, and PODs attached to a load.' },
    ],
    components: {
        securitySchemes: {
            bearerAuth: {
                type: 'http',
                scheme: 'bearer',
                description: 'Send the API key as a bearer token: Authorization: Bearer tv_live_...',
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
                            code: { type: 'string' },
                            message: { type: 'string' },
                        },
                    },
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
        },
    },
    paths: {
        '/loads': {
            get: {
                tags: ['Loads'],
                operationId: 'listLoads',
                summary: 'List loads',
                description: 'List loads for the company that owns the API key. Requires loads:read.',
                parameters: [
                    { name: 'status', in: 'query', schema: { type: 'string' } },
                    { name: 'pickup_from', in: 'query', schema: { type: 'string', format: 'date' } },
                    { name: 'pickup_to', in: 'query', schema: { type: 'string', format: 'date' } },
                    { name: 'delivery_from', in: 'query', schema: { type: 'string', format: 'date' } },
                    { name: 'delivery_to', in: 'query', schema: { type: 'string', format: 'date' } },
                    { name: 'load_number', in: 'query', schema: { type: 'string' } },
                    { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
                    { name: 'per_page', in: 'query', schema: { type: 'integer', default: 25 } },
                ],
                responses: {
                    '200': { description: 'A page of loads.' },
                    '401': { description: 'Missing, invalid, revoked, or expired API key.', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
                    '403': { description: 'The key is missing loads:read, or API access is paused or not on the plan.' },
                    '429': { description: 'Per-key rate limit exceeded.' },
                    '503': { description: 'API traffic is paused.' },
                },
            },
            post: {
                tags: ['Loads'],
                operationId: 'createLoad',
                summary: 'Create a load',
                description: 'Create a load for the company that owns the API key. Requires loads:write.',
                requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/LoadWrite' } } } },
                responses: {
                    '201': { description: 'Load created.' },
                    '400': { description: 'The body did not match the schema.' },
                    '401': { description: 'Missing, invalid, revoked, or expired API key.' },
                    '403': { description: 'The key is missing loads:write.' },
                    '429': { description: 'Per-key rate limit exceeded.' },
                },
            },
        },
        '/loads/{id}': {
            get: {
                tags: ['Loads'],
                operationId: 'getLoad',
                summary: 'Get a load',
                description: 'Load details. A load owned by another company is not found. Requires loads:read.',
                parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
                responses: {
                    '200': { description: 'Load details.' },
                    '404': { description: 'No load with this id is available to the API key.' },
                },
            },
            patch: {
                tags: ['Loads'],
                operationId: 'updateLoad',
                summary: 'Update a load',
                description: 'Update status or other load fields. Requires loads:write.',
                parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
                requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/LoadWrite' } } } },
                responses: {
                    '200': { description: 'Updated load.' },
                    '404': { description: 'No load with this id is available to the API key.' },
                },
            },
        },
        '/loads/{id}/documents': {
            get: {
                tags: ['Documents'],
                operationId: 'listLoadDocuments',
                summary: 'List load documents',
                description: 'Documents on a load, each with a short-lived download URL. Requires documents:read.',
                parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
                responses: {
                    '200': { description: 'Documents and download links.' },
                    '404': { description: 'No load with this id is available to the API key.' },
                },
            },
            post: {
                tags: ['Documents'],
                operationId: 'createLoadDocument',
                summary: 'Upload a load document',
                description: 'Attach a document to a load. Send JSON or multipart form data. Requires documents:write.',
                parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: {
                                type: 'object',
                                required: ['file_name', 'mime_type', 'content_base64'],
                                properties: {
                                    file_name: { type: 'string' },
                                    mime_type: { type: 'string' },
                                    doc_type: { type: 'string', enum: ['rate_confirmation', 'bol', 'pod', 'other'] },
                                    content_base64: { type: 'string' },
                                },
                            },
                        },
                        'multipart/form-data': {
                            schema: {
                                type: 'object',
                                properties: {
                                    file: { type: 'string', format: 'binary' },
                                    doc_type: { type: 'string' },
                                },
                            },
                        },
                    },
                },
                responses: {
                    '201': { description: 'Document stored.' },
                    '404': { description: 'No load with this id is available to the API key.' },
                },
            },
        },
    },
} as const;
