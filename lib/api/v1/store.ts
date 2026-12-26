import type { DocumentRecord, ListLoadsQuery, LoadRecord, LoadWrite, UsageLog } from '@/lib/api/v1/types';
import type { ApiKeyRecord, PlanSetting, RuntimePolicy } from '@/lib/api/v1/types';
import type { CostProfileRecord } from '@/lib/cost-profile/types';
import type { FreightIntelLoad } from '@/lib/freight-intel/types';
import type { ProfitMapContact, ProfitMapLoad } from '@/lib/profit-map/types';

export type RateWindow = {
    count: number;
    oldestAt: string | null;
};

export type ApiV1Store = {
    findKeyByHash(hash: string): Promise<ApiKeyRecord | null>;
    getRuntimePolicy(tenantId: string): Promise<RuntimePolicy | null>;
    rateWindow(apiKeyId: string, sinceIso: string): Promise<RateWindow>;
    logUsage(entry: UsageLog): Promise<void>;
    touchKey(apiKeyId: string, atIso: string): Promise<void>;
    listLoads(tenantId: string, query: ListLoadsQuery): Promise<{ rows: LoadRecord[]; total: number }>;
    getLoad(tenantId: string, id: string): Promise<LoadRecord | null>;
    createLoad(tenantId: string, id: string, input: LoadWrite, now: Date): Promise<LoadRecord>;
    updateLoad(tenantId: string, id: string, input: LoadWrite, now: Date): Promise<LoadRecord | null>;
    listDocuments(tenantId: string, loadId: string): Promise<DocumentRecord[]>;
    createDocument(record: DocumentRecord, bytes: Uint8Array): Promise<DocumentRecord>;
    signDocument(record: DocumentRecord, expiresAt: string): Promise<string>;
    listProfitMapLoads(tenantId: string): Promise<ProfitMapLoad[]>;
    listFreightIntelLoads(tenantId: string): Promise<FreightIntelLoad[]>;
    listProfitMapContacts(tenantId: string): Promise<ProfitMapContact[]>;
    getProfitMapCostProfile(tenantId: string): Promise<{ profile: CostProfileRecord; saved: boolean }>;
    getCompanyName(tenantId: string): Promise<string | null>;
    getProfitMapEquipmentHint(tenantId: string): Promise<string | null>;
    listProfitMapProfileEquipment(tenantId: string): Promise<string[]>;
    getCostProfile(tenantId: string): Promise<CostProfileRecord>;
    saveCostProfile(tenantId: string, profile: CostProfileRecord): Promise<CostProfileRecord>;
};

export type CompanyUsage = {
    id: string;
    name: string;
    planTier: RuntimePolicy['planTier'];
    activeKeys: number;
    requests24h: number;
    paused: boolean;
};

export type AdminSnapshot = {
    trafficPaused: boolean;
    plans: PlanSetting[];
    activeKeys: number;
    requests24h: number;
    errorCount24h: number;
    rateLimited24h: number;
    companies: CompanyUsage[];
};

export type ControlStore = ApiV1Store & {
    listKeys(tenantId: string): Promise<ApiKeyRecord[]>;
    insertKey(record: ApiKeyRecord, createdBy: string): Promise<void>;
    revokeKey(tenantId: string, id: string, atIso: string): Promise<boolean>;
    countActiveKeys(tenantId: string, nowIso: string): Promise<number>;
    adminSnapshot(now: Date): Promise<AdminSnapshot>;
    setTrafficPaused(paused: boolean): Promise<void>;
    savePlans(plans: PlanSetting[]): Promise<void>;
    setCompanyPaused(tenantId: string, paused: boolean, atIso: string): Promise<boolean>;
    revokeCompanyKeys(tenantId: string, atIso: string): Promise<number>;
};
