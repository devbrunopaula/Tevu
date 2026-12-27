import { applyLoadPay, loadFromWrite, mergeLoad } from '@/lib/api/v1/loads';
import type { ControlStore, RateWindow } from '@/lib/api/v1/store';
import { COST_PROFILE_DEFAULTS } from '@/lib/cost-profile/defaults';
import type { CostProfileRecord } from '@/lib/cost-profile/types';
import type { FreightIntelLoad } from '@/lib/freight-intel/types';
import type { ProfitMapContact, ProfitMapLoad } from '@/lib/profit-map/types';
import type {
    ApiKeyRecord,
    CompanyRow,
    DocumentRecord,
    ListLoadsQuery,
    LoadRecord,
    LoadWrite,
    PlanSetting,
    PlanTier,
    RuntimePolicy,
    UsageLog,
} from '@/lib/api/v1/types';

const DEFAULT_PLANS: PlanSetting[] = [
    { planTier: 'solo', apiEnabled: false, rateLimitPerMinute: null, maxKeys: null },
    { planTier: 'fleet', apiEnabled: true, rateLimitPerMinute: 60, maxKeys: 3 },
    { planTier: 'enterprise', apiEnabled: true, rateLimitPerMinute: 300, maxKeys: null },
];

function matchesQuery(row: LoadRecord, query: ListLoadsQuery): boolean {
    if (query.status && row.status !== query.status) return false;
    if (query.loadNumber && row.loadNumber !== query.loadNumber) return false;
    if (query.pickupFrom && (!row.pickupDate || row.pickupDate < query.pickupFrom)) return false;
    if (query.pickupTo && (!row.pickupDate || row.pickupDate > query.pickupTo)) return false;
    if (query.deliveryFrom && (!row.deliveryDate || row.deliveryDate < query.deliveryFrom)) return false;
    if (query.deliveryTo && (!row.deliveryDate || row.deliveryDate > query.deliveryTo)) return false;
    return true;
}

export class MemoryApiStore implements ControlStore {
    keys: ApiKeyRecord[] = [];
    loads: LoadRecord[] = [];
    documents: DocumentRecord[] = [];
    logs: UsageLog[] = [];
    files = new Map<string, Uint8Array>();
    plans: PlanSetting[] = DEFAULT_PLANS.map((plan) => ({ ...plan }));
    companies: CompanyRow[] = [];
    pausedCompanies = new Set<string>();
    trafficPaused = false;
    profitMapLoads: ProfitMapLoad[] = [];
    freightIntelLoads: FreightIntelLoad[] = [];
    profitMapContacts: Array<ProfitMapContact & { tenantId: string }> = [];
    costProfiles = new Map<string, CostProfileRecord>();
    equipmentHints = new Map<string, string>();
    profileEquipment = new Map<string, string[]>();

    addCompany(id: string, name: string, planTier: PlanTier) {
        this.companies.push({ id, name, planTier });
    }

    async findKeyByHash(hash: string): Promise<ApiKeyRecord | null> {
        return this.keys.find((key) => key.keyHash === hash) ?? null;
    }

    async getRuntimePolicy(tenantId: string): Promise<RuntimePolicy | null> {
        const company = this.companies.find((row) => row.id === tenantId);
        if (!company) {
            return null;
        }
        const plan = this.plans.find((row) => row.planTier === company.planTier);
        return {
            trafficPaused: this.trafficPaused,
            companyPaused: this.pausedCompanies.has(tenantId),
            planEnabled: plan?.apiEnabled ?? false,
            planRateLimitPerMinute: plan?.rateLimitPerMinute ?? null,
            maxKeys: plan?.maxKeys ?? null,
            planTier: company.planTier,
        };
    }

    async rateWindow(apiKeyId: string, sinceIso: string): Promise<RateWindow> {
        const since = new Date(sinceIso).getTime();
        const recent = this.logs
            .filter((log) => log.apiKeyId === apiKeyId && log.statusCode !== 429 && new Date(log.createdAt).getTime() >= since)
            .sort((left, right) => left.createdAt.localeCompare(right.createdAt));
        return { count: recent.length, oldestAt: recent[0]?.createdAt ?? null };
    }

    async logUsage(entry: UsageLog): Promise<void> {
        this.logs.push(entry);
    }

    async touchKey(apiKeyId: string, atIso: string): Promise<void> {
        const key = this.keys.find((row) => row.id === apiKeyId);
        if (key) {
            key.lastUsedAt = atIso;
        }
    }

    async listLoads(tenantId: string, query: ListLoadsQuery): Promise<{ rows: LoadRecord[]; total: number }> {
        const matched = this.loads
            .filter((row) => row.tenantId === tenantId && matchesQuery(row, query))
            .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
        const start = (query.page - 1) * query.perPage;
        return { rows: matched.slice(start, start + query.perPage), total: matched.length };
    }

    async getLoad(tenantId: string, id: string): Promise<LoadRecord | null> {
        return this.loads.find((row) => row.id === id && row.tenantId === tenantId) ?? null;
    }

    async createLoad(tenantId: string, id: string, input: LoadWrite, now: Date): Promise<LoadRecord> {
        const record = applyLoadPay(loadFromWrite(tenantId, id, input, now));
        this.loads.push(record);
        return record;
    }

    async updateLoad(tenantId: string, id: string, input: LoadWrite, now: Date): Promise<LoadRecord | null> {
        const index = this.loads.findIndex((row) => row.id === id && row.tenantId === tenantId);
        if (index < 0) {
            return null;
        }
        const next = mergeLoad(this.loads[index], input, now);
        this.loads[index] = next;
        return next;
    }

    async listDocuments(tenantId: string, loadId: string): Promise<DocumentRecord[]> {
        return this.documents.filter((row) => row.tenantId === tenantId && row.loadId === loadId);
    }

    async createDocument(record: DocumentRecord, bytes: Uint8Array): Promise<DocumentRecord> {
        if (!record.storagePath.startsWith(`${record.tenantId}/`)) {
            throw new Error('Document storage must stay with the company that owns the load.');
        }
        this.documents.push(record);
        this.files.set(record.id, bytes);
        return record;
    }

    async signDocument(record: DocumentRecord, expiresAt: string): Promise<string> {
        return `https://tevu.app/api/v1/signed/${record.tenantId}/${record.id}?expires=${encodeURIComponent(expiresAt)}`;
    }

    async listFreightIntelLoads(tenantId: string): Promise<FreightIntelLoad[]> {
        const extras = this.freightIntelLoads.filter((row) => row.tenantId === tenantId);
        if (extras.length > 0) {
            return extras;
        }
        const profit = await this.listProfitMapLoads(tenantId);
        return profit.map((row) => ({
            id: row.id,
            tenantId: row.tenantId,
            status: row.status,
            originCity: row.originCity,
            originState: row.originState,
            destinationCity: row.destinationCity,
            destinationState: row.destinationState,
            pickupDate: row.pickupDate,
            deliveryDate: row.deliveryDate,
            loadedMiles: row.loadedMiles,
            deadheadMiles: null,
            linehaulCents: row.linehaulCents,
            fscCents: row.fscCents,
            accessorialsCents: row.accessorialsCents,
            bcoGrossCents: row.bcoGrossCents,
            rpm: row.rpm,
            equipmentType: row.equipmentType,
            brokerOrAgent: row.brokerOrAgent ?? null,
            agentCode: row.agentCode ?? null,
            driverName: null,
            createdAt: row.createdAt,
        }));
    }

    async listProfitMapLoads(tenantId: string): Promise<ProfitMapLoad[]> {
        const extras = this.profitMapLoads.filter((row) => row.tenantId === tenantId);
        if (extras.length > 0) {
            return extras;
        }
        return this.loads
            .filter((row) => row.tenantId === tenantId)
            .map((row) => ({
                id: row.id,
                tenantId: row.tenantId,
                status: row.status,
                originCity: row.originCity,
                originState: row.originState,
                destinationCity: row.destinationCity,
                destinationState: row.destinationState,
                pickupDate: row.pickupDate,
                deliveryDate: row.deliveryDate,
                loadedMiles: row.loadedMiles,
                linehaulCents: row.linehaulCents,
                fscCents: row.fscCents,
                accessorialsCents: row.accessorialsCents,
                bcoGrossCents: row.bcoGrossCents,
                rpm: row.rpm,
                equipmentType: null,
                createdAt: row.createdAt,
                loadNumber: row.loadNumber,
                brokerOrAgent: row.brokerOrAgent,
                agentCode: null,
            }));
    }

    async getProfitMapCostProfile(tenantId: string): Promise<{ profile: CostProfileRecord; saved: boolean }> {
        const saved = this.costProfiles.get(tenantId);
        return saved ? { profile: saved, saved: true } : { profile: { ...COST_PROFILE_DEFAULTS }, saved: false };
    }

    async getCompanyName(tenantId: string): Promise<string | null> {
        return this.companies.find((company) => company.id === tenantId)?.name ?? null;
    }

    async getProfitMapEquipmentHint(tenantId: string): Promise<string | null> {
        return this.equipmentHints.get(tenantId) ?? null;
    }

    async listProfitMapContacts(tenantId: string): Promise<ProfitMapContact[]> {
        return this.profitMapContacts
            .filter((contact) => contact.tenantId === tenantId)
            .map(({ tenantId: _tenantId, ...contact }) => contact);
    }

    async listProfitMapProfileEquipment(tenantId: string): Promise<string[]> {
        return this.profileEquipment.get(tenantId) ?? [];
    }

    async getCostProfile(tenantId: string): Promise<CostProfileRecord> {
        return this.costProfiles.get(tenantId) ?? { ...COST_PROFILE_DEFAULTS };
    }

    async saveCostProfile(tenantId: string, profile: CostProfileRecord): Promise<CostProfileRecord> {
        const saved = { ...profile, updatedAt: new Date().toISOString() };
        this.costProfiles.set(tenantId, saved);
        return saved;
    }

    async listKeys(tenantId: string): Promise<ApiKeyRecord[]> {
        return this.keys.filter((key) => key.tenantId === tenantId).sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    }

    async insertKey(record: ApiKeyRecord, _createdBy: string): Promise<void> {
        this.keys.push(record);
    }

    async revokeKey(tenantId: string, id: string, atIso: string): Promise<boolean> {
        const key = this.keys.find((row) => row.id === id && row.tenantId === tenantId);
        if (!key) {
            return false;
        }
        if (!key.revokedAt) {
            key.revokedAt = atIso;
        }
        return true;
    }

    async countActiveKeys(tenantId: string, nowIso: string): Promise<number> {
        const now = new Date(nowIso).getTime();
        return this.keys.filter((key) => key.tenantId === tenantId && !key.revokedAt && (!key.expiresAt || new Date(key.expiresAt).getTime() > now)).length;
    }

    async adminSnapshot(now: Date): Promise<import('@/lib/api/v1/store').AdminSnapshot> {
        const since = now.getTime() - 24 * 60 * 60 * 1000;
        const recent = this.logs.filter((log) => new Date(log.createdAt).getTime() >= since);
        const companies = this.companies.map((company) => ({
            id: company.id,
            name: company.name,
            planTier: company.planTier,
            activeKeys: this.keys.filter((key) => key.tenantId === company.id && !key.revokedAt && (!key.expiresAt || new Date(key.expiresAt).getTime() > now.getTime())).length,
            requests24h: recent.filter((log) => log.tenantId === company.id).length,
            paused: this.pausedCompanies.has(company.id),
        }));
        return {
            trafficPaused: this.trafficPaused,
            plans: this.plans.map((plan) => ({ ...plan })),
            activeKeys: this.keys.filter((key) => !key.revokedAt && (!key.expiresAt || new Date(key.expiresAt).getTime() > now.getTime())).length,
            requests24h: recent.length,
            errorCount24h: recent.filter((log) => log.statusCode >= 400).length,
            rateLimited24h: recent.filter((log) => log.statusCode === 429).length,
            companies,
        };
    }

    async setTrafficPaused(paused: boolean): Promise<void> {
        this.trafficPaused = paused;
    }

    async savePlans(plans: PlanSetting[]): Promise<void> {
        this.plans = plans.map((plan) => ({ ...plan }));
    }

    async setCompanyPaused(tenantId: string, paused: boolean, _atIso: string): Promise<boolean> {
        if (!this.companies.some((company) => company.id === tenantId)) {
            return false;
        }
        if (paused) {
            this.pausedCompanies.add(tenantId);
        } else {
            this.pausedCompanies.delete(tenantId);
        }
        return true;
    }

    async revokeCompanyKeys(tenantId: string, atIso: string): Promise<number> {
        if (!this.companies.some((company) => company.id === tenantId)) {
            return -1;
        }
        let count = 0;
        for (const key of this.keys) {
            if (key.tenantId === tenantId && !key.revokedAt) {
                key.revokedAt = atIso;
                count += 1;
            }
        }
        return count;
    }
}
