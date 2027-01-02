import type { SupabaseClient } from '@supabase/supabase-js';
import { LOAD_DOCUMENTS_BUCKET, SIGNED_URL_TTL_SECONDS } from '@/lib/loads/files';
import { applyLoadPay } from '@/lib/api/v1/loads';
import { COST_PROFILE_DEFAULTS } from '@/lib/cost-profile/defaults';
import { COST_PROFILE_SELECT_COLUMNS, costProfileToRow, mapCostProfileRow } from '@/lib/cost-profile/schema';
import type { CostProfileRecord } from '@/lib/cost-profile/types';
import { equipmentFromProfiles, normalizeEquipmentLabel } from '@/lib/profit-map/agents';
import { asNumber as asProfitNumber, asString as asProfitString, equipmentTypeFromPayload } from '@/lib/profit-map/payload';
import { mapFreightIntelLoad } from '@/lib/freight-intel/map-load';
import type { FreightIntelLoad } from '@/lib/freight-intel/types';
import type { ProfitMapContact, ProfitMapLoad } from '@/lib/profit-map/types';
import type { AdminSnapshot, ControlStore, RateWindow } from '@/lib/api/v1/store';
import type {
    ApiKeyRecord,
    ApiScope,
    DocumentRecord,
    ListLoadsQuery,
    LoadRecord,
    LoadStatus,
    LoadWrite,
    PlanSetting,
    PlanTier,
    RuntimePolicy,
    UsageLog,
} from '@/lib/api/v1/types';

const LOAD_COLUMNS =
    'id, tenant_id, load_number, status, origin_city, origin_state, destination_city, destination_state, pickup_date, delivery_date, broker_or_agent, loaded_miles, linehaul_cents, fsc_cents, accessorials_cents, bco_share_percent, bco_gross_cents, rpm, created_at, updated_at';

function asNumber(value: unknown): number | null {
    if (value == null || value === '') return null;
    const number = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(number) ? number : null;
}

function asString(value: unknown): string | null {
    return typeof value === 'string' && value.length > 0 ? value : null;
}

function mapLoad(row: Record<string, unknown>): LoadRecord {
    return applyLoadPay({
        id: String(row.id),
        tenantId: String(row.tenant_id),
        loadNumber: asString(row.load_number),
        status: (asString(row.status) ?? 'booked') as LoadStatus,
        originCity: asString(row.origin_city),
        originState: asString(row.origin_state),
        destinationCity: asString(row.destination_city),
        destinationState: asString(row.destination_state),
        pickupDate: asString(row.pickup_date),
        deliveryDate: asString(row.delivery_date),
        brokerOrAgent: asString(row.broker_or_agent),
        loadedMiles: asNumber(row.loaded_miles),
        linehaulCents: asNumber(row.linehaul_cents),
        fscCents: asNumber(row.fsc_cents),
        accessorialsCents: asNumber(row.accessorials_cents),
        bcoSharePercent: asNumber(row.bco_share_percent),
        bcoGrossCents: asNumber(row.bco_gross_cents),
        rpm: asNumber(row.rpm),
        createdAt: String(row.created_at),
        updatedAt: String(row.updated_at),
    });
}

function mapKey(row: Record<string, unknown>): ApiKeyRecord {
    const scopes = Array.isArray(row.scopes) ? row.scopes.filter((scope): scope is ApiScope => typeof scope === 'string') : [];
    return {
        id: String(row.id),
        tenantId: String(row.tenant_id),
        name: String(row.name),
        keyPrefix: String(row.key_prefix),
        keyHash: typeof row.key_hash === 'string' ? row.key_hash : '',
        scopes,
        expiresAt: asString(row.expires_at),
        rateLimitPerMinute: asNumber(row.rate_limit_per_minute) ?? 60,
        lastUsedAt: asString(row.last_used_at),
        revokedAt: asString(row.revoked_at),
        createdAt: String(row.created_at),
    };
}

function loadInsert(tenantId: string, input: LoadWrite) {
    return {
        tenant_id: tenantId,
        load_number: input.loadNumber ?? null,
        status: input.status ?? 'booked',
        origin_city: input.originCity ?? null,
        origin_state: input.originState ?? null,
        destination_city: input.destinationCity ?? null,
        destination_state: input.destinationState ?? null,
        pickup_date: input.pickupDate ?? null,
        delivery_date: input.deliveryDate ?? null,
        broker_or_agent: input.brokerOrAgent ?? null,
        loaded_miles: input.loadedMiles ?? null,
        linehaul_cents: input.linehaulCents ?? null,
        fsc_cents: input.fscCents ?? null,
        accessorials_cents: input.accessorialsCents ?? null,
        bco_share_percent: input.bcoSharePercent ?? null,
    };
}

function assertOk(error: { message: string } | null, action: string) {
    if (error) {
        throw new Error(`API store could not ${action}.`);
    }
}

export class SupabaseApiStore implements ControlStore {
    constructor(private readonly client: SupabaseClient) {}

    async findKeyByHash(hash: string): Promise<ApiKeyRecord | null> {
        const { data, error } = await this.client.from('api_keys').select('*').eq('key_hash', hash).maybeSingle();
        assertOk(error, 'look up an API key');
        return data ? mapKey(data as Record<string, unknown>) : null;
    }

    async getRuntimePolicy(tenantId: string): Promise<RuntimePolicy | null> {
        const { data: company, error: companyError } = await this.client.from('tenants').select('id, plan_tier, status').eq('id', tenantId).maybeSingle();
        assertOk(companyError, 'read company');
        if (!company) return null;
        const companyStatus = String((company as { status?: string }).status ?? 'active');
        if (companyStatus === 'deactivated' || companyStatus === 'suspended' || companyStatus === 'canceled') {
            return null;
        }
        const planTier = String((company as { plan_tier: string }).plan_tier) as PlanTier;
        const [{ data: plan, error: planError }, { data: globalRow, error: globalError }, { data: control, error: controlError }] = await Promise.all([
            this.client.from('api_plan_settings').select('api_enabled, rate_limit_per_minute, max_keys').eq('plan_tier', planTier).maybeSingle(),
            this.client.from('api_global_settings').select('traffic_paused').eq('id', true).maybeSingle(),
            this.client.from('api_company_controls').select('paused').eq('tenant_id', tenantId).maybeSingle(),
        ]);
        assertOk(planError, 'read plan access');
        assertOk(globalError, 'read API status');
        assertOk(controlError, 'read company API status');
        const planRow = (plan ?? null) as { api_enabled?: boolean; rate_limit_per_minute?: number | null; max_keys?: number | null } | null;
        return {
            trafficPaused: Boolean((globalRow as { traffic_paused?: boolean } | null)?.traffic_paused),
            companyPaused: Boolean((control as { paused?: boolean } | null)?.paused),
            planEnabled: Boolean(planRow?.api_enabled),
            planRateLimitPerMinute: planRow?.rate_limit_per_minute ?? null,
            maxKeys: planRow?.max_keys ?? null,
            planTier,
        };
    }

    async rateWindow(apiKeyId: string, sinceIso: string): Promise<RateWindow> {
        const { data, error } = await this.client
            .from('api_key_usage_logs')
            .select('created_at, status_code')
            .eq('api_key_id', apiKeyId)
            .gte('created_at', sinceIso)
            .neq('status_code', 429)
            .order('created_at', { ascending: true })
            .limit(10000);
        assertOk(error, 'read recent API usage');
        const rows = (data ?? []) as Array<{ created_at: string }>;
        return { count: rows.length, oldestAt: rows[0]?.created_at ?? null };
    }

    async logUsage(entry: UsageLog): Promise<void> {
        const { error } = await this.client.from('api_key_usage_logs').insert({
            tenant_id: entry.tenantId,
            api_key_id: entry.apiKeyId,
            method: entry.method,
            path: entry.path.slice(0, 240),
            status_code: entry.statusCode,
            created_at: entry.createdAt,
        });
        assertOk(error, 'record API usage');
    }

    async touchKey(apiKeyId: string, atIso: string): Promise<void> {
        const { error } = await this.client.from('api_keys').update({ last_used_at: atIso }).eq('id', apiKeyId);
        assertOk(error, 'update last used');
    }

    async listLoads(tenantId: string, query: ListLoadsQuery): Promise<{ rows: LoadRecord[]; total: number }> {
        let request = this.client.from('loads').select(LOAD_COLUMNS, { count: 'exact' }).eq('tenant_id', tenantId);
        if (query.status) request = request.eq('status', query.status);
        else request = request.neq('status', 'draft');
        if (query.loadNumber) request = request.eq('load_number', query.loadNumber);
        if (query.pickupFrom) request = request.gte('pickup_date', query.pickupFrom);
        if (query.pickupTo) request = request.lte('pickup_date', query.pickupTo);
        if (query.deliveryFrom) request = request.gte('delivery_date', query.deliveryFrom);
        if (query.deliveryTo) request = request.lte('delivery_date', query.deliveryTo);
        const start = (query.page - 1) * query.perPage;
        const { data, error, count } = await request.order('created_at', { ascending: false }).range(start, start + query.perPage - 1);
        assertOk(error, 'list loads');
        return { rows: ((data ?? []) as Record<string, unknown>[]).map(mapLoad), total: count ?? 0 };
    }

    async listFreightIntelLoads(tenantId: string): Promise<FreightIntelLoad[]> {
        const { data, error } = await this.client
            .from('loads')
            .select(
                'id, tenant_id, load_number, status, origin_city, origin_state, destination_city, destination_state, pickup_date, delivery_date, loaded_miles, deadhead_miles, linehaul_cents, fsc_cents, accessorials_cents, bco_gross_cents, rpm, parsed_payload, created_at, broker_or_agent, agent_code, driver_name',
            )
            .eq('tenant_id', tenantId)
            .neq('status', 'draft')
            .limit(2000);
        assertOk(error, 'list freight intel loads');
        return ((data ?? []) as Record<string, unknown>[]).map((row) => mapFreightIntelLoad(row));
    }

    async listProfitMapLoads(tenantId: string): Promise<ProfitMapLoad[]> {
        const { data, error } = await this.client
            .from('loads')
            .select(
                'id, tenant_id, load_number, status, origin_city, origin_state, destination_city, destination_state, pickup_date, delivery_date, loaded_miles, linehaul_cents, fsc_cents, accessorials_cents, bco_gross_cents, rpm, parsed_payload, created_at, broker_or_agent, agent_code',
            )
            .eq('tenant_id', tenantId)
            .neq('status', 'draft')
            .limit(2000);
        assertOk(error, 'list profit map loads');
        return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
            id: String(row.id),
            tenantId: String(row.tenant_id),
            status: asProfitString(row.status) ?? 'booked',
            originCity: asProfitString(row.origin_city),
            originState: asProfitString(row.origin_state),
            destinationCity: asProfitString(row.destination_city),
            destinationState: asProfitString(row.destination_state),
            pickupDate: asProfitString(row.pickup_date),
            deliveryDate: asProfitString(row.delivery_date),
            loadedMiles: asProfitNumber(row.loaded_miles),
            linehaulCents: asProfitNumber(row.linehaul_cents),
            fscCents: asProfitNumber(row.fsc_cents),
            accessorialsCents: asProfitNumber(row.accessorials_cents),
            bcoGrossCents: asProfitNumber(row.bco_gross_cents),
            rpm: asProfitNumber(row.rpm),
            equipmentType: normalizeEquipmentLabel(equipmentTypeFromPayload(row.parsed_payload)),
            createdAt: asProfitString(row.created_at),
            loadNumber: asProfitString(row.load_number),
            brokerOrAgent: asProfitString(row.broker_or_agent),
            agentCode: asProfitString(row.agent_code),
        }));
    }

    async listProfitMapContacts(tenantId: string): Promise<ProfitMapContact[]> {
        const { data, error } = await this.client.from('contacts').select('id, full_name, company, contact_type').eq('tenant_id', tenantId).limit(500);
        assertOk(error, 'list profit map contacts');
        return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
            id: String(row.id),
            fullName: asProfitString(row.full_name) ?? 'Contact',
            company: asProfitString(row.company),
            contactType: asProfitString(row.contact_type),
        }));
    }

    async getProfitMapCostProfile(tenantId: string): Promise<{ profile: CostProfileRecord; saved: boolean }> {
        const { data, error } = await this.client.from('cost_profiles').select(COST_PROFILE_SELECT_COLUMNS).eq('tenant_id', tenantId).maybeSingle();
        assertOk(error, 'read cost profile');
        if (!data) {
            return { profile: { ...COST_PROFILE_DEFAULTS }, saved: false };
        }
        return { profile: mapCostProfileRow(data as Record<string, unknown>), saved: true };
    }

    async getCompanyName(tenantId: string): Promise<string | null> {
        const { data, error } = await this.client.from('tenants').select('name').eq('id', tenantId).maybeSingle();
        assertOk(error, 'read company');
        return asString((data as { name?: string } | null)?.name);
    }

    async getProfitMapEquipmentHint(tenantId: string): Promise<string | null> {
        const { data, error } = await this.client.from('tenant_truck_setup').select('equipment_type').eq('tenant_id', tenantId).maybeSingle();
        assertOk(error, 'read equipment');
        return asString((data as { equipment_type?: string | null } | null)?.equipment_type);
    }

    async listProfitMapProfileEquipment(tenantId: string): Promise<string[]> {
        const [truckResult, unitsResult] = await Promise.all([
            this.client.from('tenant_truck_setup').select('equipment_type').eq('tenant_id', tenantId).maybeSingle(),
            this.client.from('equipment_units').select('unit_type').eq('tenant_id', tenantId).limit(500),
        ]);
        assertOk(truckResult.error, 'read truck equipment');
        assertOk(unitsResult.error, 'list equipment units');
        const truckType = asString((truckResult.data as { equipment_type?: string | null } | null)?.equipment_type);
        const unitTypes = ((unitsResult.data as Array<{ unit_type?: string | null }> | null) ?? []).map((row) => row.unit_type ?? '');
        return equipmentFromProfiles(truckType, unitTypes);
    }

    async getLoad(tenantId: string, id: string): Promise<LoadRecord | null> {
        const { data, error } = await this.client.from('loads').select(LOAD_COLUMNS).eq('tenant_id', tenantId).eq('id', id).neq('status', 'draft').maybeSingle();
        assertOk(error, 'read a load');
        return data ? mapLoad(data as Record<string, unknown>) : null;
    }

    async createLoad(_tenantId: string, id: string, input: LoadWrite, _now: Date): Promise<LoadRecord> {
        const tenantId = _tenantId;
        const { data, error } = await this.client.from('loads').insert({ id, ...loadInsert(tenantId, input) }).select(LOAD_COLUMNS).single();
        assertOk(error, 'create a load');
        return mapLoad(data as Record<string, unknown>);
    }

    async updateLoad(tenantId: string, id: string, input: LoadWrite, _now: Date): Promise<LoadRecord | null> {
        const patch: Record<string, unknown> = {};
        if (input.loadNumber !== undefined) patch.load_number = input.loadNumber;
        if (input.status !== undefined) patch.status = input.status;
        if (input.originCity !== undefined) patch.origin_city = input.originCity;
        if (input.originState !== undefined) patch.origin_state = input.originState;
        if (input.destinationCity !== undefined) patch.destination_city = input.destinationCity;
        if (input.destinationState !== undefined) patch.destination_state = input.destinationState;
        if (input.pickupDate !== undefined) patch.pickup_date = input.pickupDate;
        if (input.deliveryDate !== undefined) patch.delivery_date = input.deliveryDate;
        if (input.brokerOrAgent !== undefined) patch.broker_or_agent = input.brokerOrAgent;
        if (input.loadedMiles !== undefined) patch.loaded_miles = input.loadedMiles;
        if (input.linehaulCents !== undefined) patch.linehaul_cents = input.linehaulCents;
        if (input.fscCents !== undefined) patch.fsc_cents = input.fscCents;
        if (input.accessorialsCents !== undefined) patch.accessorials_cents = input.accessorialsCents;
        if (input.bcoSharePercent !== undefined) patch.bco_share_percent = input.bcoSharePercent;
        const { data, error } = await this.client.from('loads').update(patch).eq('tenant_id', tenantId).eq('id', id).select(LOAD_COLUMNS).maybeSingle();
        assertOk(error, 'update a load');
        return data ? mapLoad(data as Record<string, unknown>) : null;
    }

    async listDocuments(tenantId: string, loadId: string): Promise<DocumentRecord[]> {
        const { data, error } = await this.client
            .from('load_documents')
            .select('id, tenant_id, load_id, doc_type, file_name, mime_type, file_size_bytes, storage_path, created_at')
            .eq('tenant_id', tenantId)
            .eq('load_id', loadId);
        assertOk(error, 'list documents');
        return ((data ?? []) as Record<string, unknown>[]).map(mapDocument);
    }

    async createDocument(record: DocumentRecord, bytes: Uint8Array): Promise<DocumentRecord> {
        if (!record.storagePath.startsWith(`${record.tenantId}/`)) {
            throw new Error('API store could not store a document.');
        }
        const upload = await this.client.storage.from(LOAD_DOCUMENTS_BUCKET).upload(record.storagePath, bytes, {
            contentType: record.mimeType,
            upsert: false,
        });
        assertOk(upload.error, 'store a document');
        const { error } = await this.client.from('load_documents').insert({
            id: record.id,
            tenant_id: record.tenantId,
            load_id: record.loadId,
            doc_type: record.docType,
            storage_path: record.storagePath,
            file_name: record.fileName,
            mime_type: record.mimeType,
            file_size_bytes: record.fileSizeBytes,
        });
        if (error) {
            await this.client.storage.from(LOAD_DOCUMENTS_BUCKET).remove([record.storagePath]);
            assertOk(error, 'save a document');
        }
        return record;
    }

    async signDocument(record: DocumentRecord, _expiresAt: string): Promise<string> {
        const signed = await this.client.storage.from(LOAD_DOCUMENTS_BUCKET).createSignedUrl(record.storagePath, SIGNED_URL_TTL_SECONDS);
        assertOk(signed.error, 'sign a document');
        return signed.data?.signedUrl ?? '';
    }

    async getCostProfile(tenantId: string): Promise<CostProfileRecord> {
        const { data, error } = await this.client.from('cost_profiles').select(COST_PROFILE_SELECT_COLUMNS).eq('tenant_id', tenantId).maybeSingle();
        assertOk(error, 'read the cost profile');
        return data ? mapCostProfileRow(data as Record<string, unknown>) : { ...COST_PROFILE_DEFAULTS };
    }

    async saveCostProfile(tenantId: string, profile: CostProfileRecord): Promise<CostProfileRecord> {
        const row = { tenant_id: tenantId, ...costProfileToRow(profile) };
        const { data, error } = await this.client.from('cost_profiles').upsert(row, { onConflict: 'tenant_id' }).select(COST_PROFILE_SELECT_COLUMNS).single();
        assertOk(error, 'save the cost profile');
        return mapCostProfileRow((data as Record<string, unknown>) ?? null);
    }

    async listKeys(tenantId: string): Promise<ApiKeyRecord[]> {
        const { data, error } = await this.client
            .from('api_keys')
            .select('id, tenant_id, name, key_prefix, scopes, expires_at, rate_limit_per_minute, last_used_at, revoked_at, created_at')
            .eq('tenant_id', tenantId)
            .order('created_at', { ascending: false });
        assertOk(error, 'list API keys');
        return ((data ?? []) as Record<string, unknown>[]).map(mapKey);
    }

    async insertKey(record: ApiKeyRecord, createdBy: string): Promise<void> {
        const { error } = await this.client.from('api_keys').insert({
            id: record.id,
            tenant_id: record.tenantId,
            name: record.name,
            key_prefix: record.keyPrefix,
            key_hash: record.keyHash,
            scopes: record.scopes,
            expires_at: record.expiresAt,
            rate_limit_per_minute: record.rateLimitPerMinute,
            created_by: createdBy,
        });
        assertOk(error, 'create an API key');
    }

    async revokeKey(tenantId: string, id: string, atIso: string): Promise<boolean> {
        const { data, error } = await this.client.from('api_keys').update({ revoked_at: atIso }).eq('tenant_id', tenantId).eq('id', id).select('id');
        assertOk(error, 'revoke an API key');
        return ((data ?? []) as unknown[]).length > 0;
    }

    async countActiveKeys(tenantId: string, nowIso: string): Promise<number> {
        const { data, error } = await this.client.from('api_keys').select('id, revoked_at, expires_at').eq('tenant_id', tenantId);
        assertOk(error, 'count API keys');
        const now = new Date(nowIso).getTime();
        return ((data ?? []) as Array<{ revoked_at: string | null; expires_at: string | null }>).filter(
            (row) => !row.revoked_at && (!row.expires_at || new Date(row.expires_at).getTime() > now),
        ).length;
    }

    async adminSnapshot(now: Date): Promise<AdminSnapshot> {
        const since = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
        const [plans, companies, keys, logs, globalRow] = await Promise.all([
            this.client.from('api_plan_settings').select('plan_tier, api_enabled, rate_limit_per_minute, max_keys'),
            this.client.from('tenants').select('id, name, plan_tier').order('name', { ascending: true }).limit(200),
            this.client.from('api_keys').select('tenant_id, revoked_at, expires_at'),
            this.client.from('api_key_usage_logs').select('tenant_id, status_code, created_at').gte('created_at', since).limit(20000),
            this.client.from('api_global_settings').select('traffic_paused').eq('id', true).maybeSingle(),
        ]);
        assertOk(plans.error, 'read plan access');
        assertOk(companies.error, 'read companies');
        assertOk(keys.error, 'read API keys');
        assertOk(logs.error, 'read API usage');
        assertOk(globalRow.error, 'read API status');
        const keyRows = (keys.data ?? []) as Array<{ tenant_id: string; revoked_at: string | null; expires_at: string | null }>;
        const logRows = (logs.data ?? []) as Array<{ tenant_id: string; status_code: number }>;
        const controls = await this.client.from('api_company_controls').select('tenant_id, paused');
        assertOk(controls.error, 'read company API status');
        const paused = new Set(((controls.data ?? []) as Array<{ tenant_id: string; paused: boolean }>).filter((row) => row.paused).map((row) => row.tenant_id));
        const active = (row: { revoked_at: string | null; expires_at: string | null }) => !row.revoked_at && (!row.expires_at || new Date(row.expires_at).getTime() > now.getTime());
        return {
            trafficPaused: Boolean((globalRow.data as { traffic_paused?: boolean } | null)?.traffic_paused),
            plans: ((plans.data ?? []) as Array<Record<string, unknown>>).map((row) => ({
                planTier: String(row.plan_tier) as PlanTier,
                apiEnabled: Boolean(row.api_enabled),
                rateLimitPerMinute: asNumber(row.rate_limit_per_minute),
                maxKeys: asNumber(row.max_keys),
            })),
            activeKeys: keyRows.filter(active).length,
            requests24h: logRows.length,
            errorCount24h: logRows.filter((row) => row.status_code >= 400).length,
            rateLimited24h: logRows.filter((row) => row.status_code === 429).length,
            companies: ((companies.data ?? []) as Array<{ id: string; name: string; plan_tier: PlanTier }>).map((company) => ({
                id: company.id,
                name: company.name,
                planTier: company.plan_tier,
                activeKeys: keyRows.filter((row) => row.tenant_id === company.id && active(row)).length,
                requests24h: logRows.filter((row) => row.tenant_id === company.id).length,
                paused: paused.has(company.id),
            })),
        };
    }

    async setTrafficPaused(paused: boolean): Promise<void> {
        const { error } = await this.client.from('api_global_settings').update({ traffic_paused: paused }).eq('id', true);
        assertOk(error, 'update API status');
    }

    async savePlans(plans: PlanSetting[]): Promise<void> {
        for (const plan of plans) {
            const { error } = await this.client
                .from('api_plan_settings')
                .update({
                    api_enabled: plan.apiEnabled,
                    rate_limit_per_minute: plan.rateLimitPerMinute,
                    max_keys: plan.maxKeys,
                })
                .eq('plan_tier', plan.planTier);
            assertOk(error, 'save plan access');
        }
    }

    async setCompanyPaused(tenantId: string, paused: boolean, atIso: string): Promise<boolean> {
        const { data: company, error: companyError } = await this.client.from('tenants').select('id').eq('id', tenantId).maybeSingle();
        assertOk(companyError, 'read company');
        if (!company) return false;
        const { error } = await this.client.from('api_company_controls').upsert({
            tenant_id: tenantId,
            paused,
            paused_at: paused ? atIso : null,
        });
        assertOk(error, 'update company API access');
        return true;
    }

    async revokeCompanyKeys(tenantId: string, atIso: string): Promise<number> {
        const { data: company, error: companyError } = await this.client.from('tenants').select('id').eq('id', tenantId).maybeSingle();
        assertOk(companyError, 'read company');
        if (!company) return -1;
        const { data, error } = await this.client.from('api_keys').update({ revoked_at: atIso }).eq('tenant_id', tenantId).is('revoked_at', null).select('id');
        assertOk(error, 'revoke company API keys');
        return ((data ?? []) as unknown[]).length;
    }
}

function mapDocument(row: Record<string, unknown>): DocumentRecord {
    return {
        id: String(row.id),
        tenantId: String(row.tenant_id),
        loadId: String(row.load_id),
        docType: String(row.doc_type) as DocumentRecord['docType'],
        fileName: String(row.file_name),
        mimeType: String(row.mime_type),
        fileSizeBytes: asNumber(row.file_size_bytes) ?? 0,
        storagePath: String(row.storage_path),
        createdAt: String(row.created_at),
    };
}
