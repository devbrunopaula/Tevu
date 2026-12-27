import { companyInitials, COMPANY_LOGO_BUCKET, isOwnCompanyLogoPath } from '@/lib/account/company-settings';
import { mapTruckSetupRow } from '@/lib/onboarding/truck-share';
import { formatPayPlanRate } from '@/lib/settlements/pdf-plan';
import type { SettlementPdfDriver, SettlementPdfInput, SettlementPdfLineMeta } from '@/lib/settlements/pdf-types';
import { buildSettlementPdfBytes } from '@/lib/settlements/pdf';
import type { PayPlanRecord, SettlementRecord } from '@/lib/settlements/types';
import { itemYtdAmounts, itemYtdKey, settlementsInDriverYtd, totalsFromSettlements } from '@/lib/settlements/ytd';
import type { SupabaseClient } from '@supabase/supabase-js';
import sharp from 'sharp';

function cityStateZip(city: string | null, state: string | null, zip: string | null): string | null {
    const parts = [city?.trim(), state?.trim()].filter(Boolean);
    const base = parts.join(', ');
    const postal = zip?.trim();
    if (base && postal) {
        return `${base} ${postal}`;
    }
    return base || postal || null;
}

async function loadCompanyLogo(
    supabase: SupabaseClient,
    tenantId: string,
    logoPath: string | null,
    companyName: string,
): Promise<SettlementPdfInput['company']['logo']> {
    if (!isOwnCompanyLogoPath(tenantId, logoPath)) {
        return { kind: 'monogram', initials: companyInitials(companyName) };
    }
    const { data, error } = await supabase.storage.from(COMPANY_LOGO_BUCKET).download(logoPath!);
    if (error || !data) {
        return { kind: 'monogram', initials: companyInitials(companyName) };
    }
    const buffer = Buffer.from(await data.arrayBuffer());
    const lower = logoPath!.toLowerCase();
    if (lower.endsWith('.png')) {
        return { kind: 'image', bytes: new Uint8Array(buffer), mime: 'image/png' };
    }
    if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) {
        return { kind: 'image', bytes: new Uint8Array(buffer), mime: 'image/jpeg' };
    }
    if (lower.endsWith('.webp')) {
        try {
            const png = await sharp(buffer).png().toBuffer();
            return { kind: 'image', bytes: new Uint8Array(png), mime: 'image/png' };
        } catch {
            return { kind: 'monogram', initials: companyInitials(companyName) };
        }
    }
    return { kind: 'monogram', initials: companyInitials(companyName) };
}

async function loadDriverProfile(supabase: SupabaseClient, userId: string | null): Promise<SettlementPdfDriver> {
    if (!userId) {
        return { name: '', addressLine: null, cityStateZip: null, phone: null, email: null };
    }
    const { data } = await supabase.from('user_profiles').select('full_name, display_name, email, phone').eq('id', userId).maybeSingle();
    const row = data as { full_name?: string | null; display_name?: string | null; email?: string | null; phone?: string | null } | null;
    const name = row?.display_name?.trim() || row?.full_name?.trim() || '';
    return {
        name,
        addressLine: null,
        cityStateZip: null,
        phone: row?.phone?.trim() || null,
        email: row?.email?.trim() || null,
    };
}

function mapPlan(row: Record<string, unknown>): PayPlanRecord {
    return {
        id: String(row.id),
        tenantId: String(row.tenant_id),
        name: String(row.name ?? ''),
        planType: row.plan_type as PayPlanRecord['planType'],
        driverType: row.driver_type as PayPlanRecord['driverType'],
        percentOfGross: row.percent_of_gross == null ? null : Number(row.percent_of_gross),
        percentOfFsc: row.percent_of_fsc == null ? null : Number(row.percent_of_fsc),
        percentOfAccessorials: row.percent_of_accessorials == null ? null : Number(row.percent_of_accessorials),
        loadedCentsPerMile: row.loaded_cents_per_mile == null ? null : Number(row.loaded_cents_per_mile),
        emptyCentsPerMile: row.empty_cents_per_mile == null ? null : Number(row.empty_cents_per_mile),
        flatCentsPerLoad: row.flat_cents_per_load == null ? null : Number(row.flat_cents_per_load),
        isDefault: row.is_default === true,
        isActive: row.is_active !== false,
        assignedDriverUserIds: Array.isArray(row.assigned_driver_user_ids)
            ? row.assigned_driver_user_ids.filter((value): value is string => typeof value === 'string')
            : [],
        createdAt: String(row.created_at ?? ''),
        updatedAt: String(row.updated_at ?? ''),
    };
}

async function loadLineMeta(
    supabase: SupabaseClient,
    tenantId: string,
    settlement: SettlementRecord,
    payPlan: PayPlanRecord | null,
): Promise<Map<string, SettlementPdfLineMeta>> {
    const map = new Map<string, SettlementPdfLineMeta>();
    const loadIds = settlement.items.map((item) => item.loadId).filter((id): id is string => Boolean(id));
    const fuelIds = settlement.items.map((item) => item.fuelPurchaseId).filter((id): id is string => Boolean(id));
    const loadMiles = new Map<string, number>();
    const fuelGallons = new Map<string, number>();

    if (loadIds.length > 0) {
        const { data } = await supabase
            .from('loads')
            .select('id, loaded_miles, deadhead_miles')
            .eq('tenant_id', tenantId)
            .in('id', loadIds);
        for (const row of (data as Array<{ id: string; loaded_miles: number | null; deadhead_miles: number | null }> | null) ?? []) {
            const loaded = Number(row.loaded_miles ?? 0);
            const empty = Number(row.deadhead_miles ?? 0);
            loadMiles.set(row.id, loaded + empty);
        }
    }

    if (fuelIds.length > 0) {
        const { data } = await supabase.from('fuel_purchases').select('id, gallons').eq('tenant_id', tenantId).in('id', fuelIds);
        for (const row of (data as Array<{ id: string; gallons: number | null }> | null) ?? []) {
            fuelGallons.set(row.id, Number(row.gallons ?? 0));
        }
    }

    const rate = formatPayPlanRate(payPlan);
    for (const item of settlement.items) {
        const key = itemYtdKey(item);
        let qtyMiles = '—';
        if (item.loadId && loadMiles.has(item.loadId)) {
            qtyMiles = `${loadMiles.get(item.loadId)} mi`;
        } else if (item.fuelPurchaseId && fuelGallons.has(item.fuelPurchaseId)) {
            qtyMiles = `${fuelGallons.get(item.fuelPurchaseId)!.toFixed(2)} gal`;
        } else if (item.kind === 'addition' || item.kind === 'one_time_deduction') {
            qtyMiles = '1';
        }
        map.set(key, { ratePlan: item.kind === 'load' ? rate : item.kind === 'addition' ? 'Addition' : rate, qtyMiles });
    }
    return map;
}

async function listSettlementsForYtd(supabase: SupabaseClient, tenantId: string): Promise<SettlementRecord[]> {
    const { data, error } = await supabase.from('driver_settlements').select('*').eq('tenant_id', tenantId);
    if (error || !data) {
        return [];
    }
    const settlementIds = data.map((row) => String((row as { id: string }).id));
    const itemsBySettlement = new Map<string, SettlementRecord['items']>();
    if (settlementIds.length > 0) {
        const { data: itemRows } = await supabase
            .from('driver_settlement_items')
            .select('*')
            .eq('tenant_id', tenantId)
            .in('settlement_id', settlementIds);
        for (const row of (itemRows as Record<string, unknown>[] | null) ?? []) {
            const settlementId = String(row.settlement_id);
            const list = itemsBySettlement.get(settlementId) ?? [];
            list.push({
                id: String(row.id),
                tenantId,
                settlementId,
                kind: row.kind as SettlementRecord['items'][number]['kind'],
                loadId: typeof row.load_id === 'string' ? row.load_id : null,
                fuelPurchaseId: typeof row.fuel_purchase_id === 'string' ? row.fuel_purchase_id : null,
                deductionRuleId: typeof row.deduction_rule_id === 'string' ? row.deduction_rule_id : null,
                description: String(row.description ?? ''),
                amountCents: Number(row.amount_cents ?? 0),
                included: row.included !== false,
                sortOrder: Number(row.sort_order ?? 0),
            });
            itemsBySettlement.set(settlementId, list);
        }
    }

    return data.map((row) => {
        const record = row as Record<string, unknown>;
        const id = String(record.id);
        return {
            id,
            tenantId,
            statementNumber: String(record.statement_number ?? ''),
            driverUserId: typeof record.driver_user_id === 'string' ? record.driver_user_id : null,
            driverName: String(record.driver_name ?? ''),
            truckLabel: typeof record.truck_label === 'string' ? record.truck_label : null,
            driverType: record.driver_type as SettlementRecord['driverType'],
            payPlanId: typeof record.pay_plan_id === 'string' ? record.pay_plan_id : null,
            periodStart: String(record.period_start ?? ''),
            periodEnd: String(record.period_end ?? ''),
            status: record.status as SettlementRecord['status'],
            loadsCount: Number(record.loads_count ?? 0),
            grossPayCents: Number(record.gross_pay_cents ?? 0),
            additionsCents: Number(record.additions_cents ?? 0),
            fuelDeductionsCents: Number(record.fuel_deductions_cents ?? 0),
            recurringEscrowCents: Number(record.recurring_escrow_cents ?? 0),
            deductionsCents: Number(record.deductions_cents ?? 0),
            netPayCents: Number(record.net_pay_cents ?? 0),
            paymentMethod: typeof record.payment_method === 'string' ? record.payment_method : null,
            paymentReference: typeof record.payment_reference === 'string' ? record.payment_reference : null,
            approvedAt: typeof record.approved_at === 'string' ? record.approved_at : null,
            paidAt: typeof record.paid_at === 'string' ? record.paid_at : null,
            createdAt: String(record.created_at ?? ''),
            updatedAt: String(record.updated_at ?? ''),
            items: itemsBySettlement.get(id) ?? [],
        };
    });
}

export async function assembleSettlementPdfInput(
    supabase: SupabaseClient,
    settlement: SettlementRecord,
): Promise<SettlementPdfInput> {
    const tenantId = settlement.tenantId;
    const [{ data: tenantRow }, { data: setupRow }, profile, ytdRows] = await Promise.all([
        supabase.from('tenants').select('name').eq('id', tenantId).maybeSingle(),
        supabase.from('tenant_truck_setup').select('*').eq('tenant_id', tenantId).maybeSingle(),
        loadDriverProfile(supabase, settlement.driverUserId),
        listSettlementsForYtd(supabase, tenantId),
    ]);

    const setup = mapTruckSetupRow((setupRow as Record<string, unknown> | null) ?? null);
    const companyName = String((tenantRow as { name?: string } | null)?.name ?? 'Company');
    const logo = await loadCompanyLogo(supabase, tenantId, setup.logoPath, companyName);

    let payPlan: PayPlanRecord | null = null;
    if (settlement.payPlanId) {
        const { data: planRow } = await supabase.from('driver_pay_plans').select('*').eq('tenant_id', tenantId).eq('id', settlement.payPlanId).maybeSingle();
        if (planRow) {
            payPlan = mapPlan(planRow as Record<string, unknown>);
        }
    }

    const driver: SettlementPdfDriver = {
        name: settlement.driverName || profile.name,
        addressLine: null,
        cityStateZip: null,
        phone: profile.phone,
        email: profile.email,
    };

    const ytdScope = settlementsInDriverYtd(ytdRows, settlement);
    const ytd = totalsFromSettlements(ytdScope);
    const itemYtdCents = itemYtdAmounts(ytdRows, settlement);
    const lineMeta = await loadLineMeta(supabase, tenantId, settlement, payPlan);

    return {
        company: {
            name: companyName,
            logo,
            addressLine: setup.companyAddress,
            cityStateZip: cityStateZip(setup.city, setup.baseState, setup.zipCode),
            phone: setup.companyPhone,
            email: setup.companyEmail,
            dotNumber: setup.usdotNumber,
            mcNumber: setup.mcNumber,
        },
        settlement,
        payPlan,
        driver,
        ytd,
        itemYtdCents,
        lineMeta,
    };
}

export async function buildSettlementPdfForRecord(supabase: SupabaseClient, settlement: SettlementRecord): Promise<Uint8Array> {
    const input = await assembleSettlementPdfInput(supabase, settlement);
    return buildSettlementPdfBytes(input);
}