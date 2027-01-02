export const API_SCOPES = [
    'loads:read',
    'loads:write',
    'documents:read',
    'documents:write',
    'costs:read',
    'costs:write',
    'settlements:read',
    'settlements:write',
    'equipment:read',
    'equipment:write',
    'ifta:read',
    'eld:write',
    'telematics:write',
    'freight_intel:read',
    'freight_intel:write',
    'integrations:read',
    'reports:read',
    'audit:read',
    'contacts:read',
    'contacts:write',
    'billing:read',
    'metrics:read',
] as const;

export type ApiScope = (typeof API_SCOPES)[number];

export const PLAN_TIERS = ['solo', 'fleet', 'enterprise'] as const;

export type PlanTier = (typeof PLAN_TIERS)[number];

export const LOAD_STATUSES = ['booked', 'picked_up', 'in_route', 'delivered', 'settled'] as const;

export type LoadStatus = (typeof LOAD_STATUSES)[number];

export const DOC_TYPES = ['rate_confirmation', 'bol', 'pod', 'other'] as const;

export type DocType = (typeof DOC_TYPES)[number];

export const PUBLIC_API_BASE_URL = 'https://tevu.app/api/v1';

export const RATE_LIMIT_WINDOW_MS = 60_000;

export type ApiKeyRecord = {
    id: string;
    tenantId: string;
    name: string;
    keyPrefix: string;
    keyHash: string;
    scopes: ApiScope[];
    expiresAt: string | null;
    rateLimitPerMinute: number;
    lastUsedAt: string | null;
    revokedAt: string | null;
    createdAt: string;
};

export type PlanSetting = {
    planTier: PlanTier;
    apiEnabled: boolean;
    rateLimitPerMinute: number | null;
    maxKeys: number | null;
};

export type LoadRecord = {
    id: string;
    tenantId: string;
    loadNumber: string | null;
    status: LoadStatus;
    originCity: string | null;
    originState: string | null;
    destinationCity: string | null;
    destinationState: string | null;
    pickupDate: string | null;
    deliveryDate: string | null;
    brokerOrAgent: string | null;
    loadedMiles: number | null;
    linehaulCents: number | null;
    fscCents: number | null;
    accessorialsCents: number | null;
    bcoSharePercent: number | null;
    bcoGrossCents: number | null;
    rpm: number | null;
    createdAt: string;
    updatedAt: string;
};

export type LoadWrite = {
    loadNumber?: string | null;
    status?: LoadStatus;
    originCity?: string | null;
    originState?: string | null;
    destinationCity?: string | null;
    destinationState?: string | null;
    pickupDate?: string | null;
    deliveryDate?: string | null;
    brokerOrAgent?: string | null;
    loadedMiles?: number | null;
    linehaulCents?: number | null;
    fscCents?: number | null;
    accessorialsCents?: number | null;
    bcoSharePercent?: number | null;
};

export type ListLoadsQuery = {
    status?: LoadStatus;
    pickupFrom?: string;
    pickupTo?: string;
    deliveryFrom?: string;
    deliveryTo?: string;
    loadNumber?: string;
    page: number;
    perPage: number;
};

export type DocumentRecord = {
    id: string;
    tenantId: string;
    loadId: string;
    docType: DocType;
    fileName: string;
    mimeType: string;
    fileSizeBytes: number;
    storagePath: string;
    createdAt: string;
};

export type UsageLog = {
    tenantId: string;
    apiKeyId: string;
    method: string;
    path: string;
    statusCode: number;
    createdAt: string;
};

export type RuntimePolicy = {
    trafficPaused: boolean;
    companyPaused: boolean;
    planEnabled: boolean;
    planRateLimitPerMinute: number | null;
    maxKeys: number | null;
    planTier: PlanTier;
};

export type CompanyRow = {
    id: string;
    name: string;
    planTier: PlanTier;
};
