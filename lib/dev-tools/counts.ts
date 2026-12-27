import {
    isDemoContactRow,
    isDemoDocumentFileName,
    isDemoFuelReceipt,
    isDemoLoadNumber,
    isDemoTaggedText,
    isDemoTruckUnitNumber,
} from '@/lib/dev-tools/tagging';
import type { SupabaseClient } from '@supabase/supabase-js';

export type DemoDataCounts = {
    loads: number;
    fuelPurchases: number;
    contacts: number;
    contactNotes: number;
    contactConversations: number;
    loadDocuments: number;
    operatorCertifications: number;
    truckSetupTagged: number;
    equipmentUnits: number;
    equipmentLogs: number;
    equipmentPmSchedules: number;
    equipmentDvirs: number;
};

const EMPTY_COUNTS: DemoDataCounts = {
    loads: 0,
    fuelPurchases: 0,
    contacts: 0,
    contactNotes: 0,
    contactConversations: 0,
    loadDocuments: 0,
    operatorCertifications: 0,
    truckSetupTagged: 0,
    equipmentUnits: 0,
    equipmentLogs: 0,
    equipmentPmSchedules: 0,
    equipmentDvirs: 0,
};

function countRows<T>(rows: T[] | null | undefined): number {
    return rows?.length ?? 0;
}

async function tenantMemberUserIds(supabase: SupabaseClient, tenantId: string): Promise<string[]> {
    const { data, error } = await supabase.rpc('list_tenant_members', { p_tenant_id: tenantId });
    if (error || !data) {
        return [];
    }
    return ((data as { user_id?: string }[]) ?? []).map((row) => row.user_id).filter((id): id is string => Boolean(id));
}

async function tenantOperatorIds(supabase: SupabaseClient, tenantId: string): Promise<string[]> {
    const userIds = await tenantMemberUserIds(supabase, tenantId);
    if (userIds.length === 0) {
        return [];
    }
    const { data, error } = await supabase.from('operators').select('id, user_id').in('user_id', userIds);
    if (error || !data) {
        return [];
    }
    return (data as { id: string }[]).map((row) => row.id);
}

export async function countDemoDataForTenant(supabase: SupabaseClient, tenantId: string): Promise<DemoDataCounts> {
    const [loadsResult, fuelResult, contactsResult, truckResult, operatorIds, equipmentUnitsResult, equipmentLogsResult, equipmentPmResult, equipmentDvirResult] = await Promise.all([
        supabase.from('loads').select('id, load_number').eq('tenant_id', tenantId),
        supabase.from('fuel_purchases').select('id, receipt_number, vendor').eq('tenant_id', tenantId),
        supabase.from('contacts').select('id, full_name, company').eq('tenant_id', tenantId),
        supabase.from('tenant_truck_setup').select('truck_unit_number').eq('tenant_id', tenantId).maybeSingle(),
        tenantOperatorIds(supabase, tenantId),
        supabase.from('equipment_units').select('id').eq('tenant_id', tenantId).eq('is_demo', true),
        supabase.from('equipment_maintenance_logs').select('id').eq('tenant_id', tenantId).eq('is_demo', true),
        supabase.from('equipment_pm_schedules').select('id').eq('tenant_id', tenantId).eq('is_demo', true),
        supabase.from('equipment_dvirs').select('id').eq('tenant_id', tenantId).eq('is_demo', true),
    ]);

    const demoLoadIds: string[] = [];
    let loads = 0;
    for (const row of (loadsResult.data as { id: string; load_number: string | null }[] | null) ?? []) {
        if (isDemoLoadNumber(row.load_number)) {
            loads += 1;
            demoLoadIds.push(row.id);
        }
    }

    let fuelPurchases = 0;
    for (const row of (fuelResult.data as { receipt_number: string | null; vendor: string | null }[] | null) ?? []) {
        if (isDemoFuelReceipt(row.receipt_number, row.vendor)) {
            fuelPurchases += 1;
        }
    }

    const demoContactIds: string[] = [];
    let contacts = 0;
    for (const row of (contactsResult.data as { id: string; full_name: string; company: string | null }[] | null) ?? []) {
        if (isDemoContactRow(row.full_name, row.company)) {
            contacts += 1;
            demoContactIds.push(row.id);
        }
    }

    let contactNotes = 0;
    let contactConversations = 0;
    if (demoContactIds.length > 0) {
        const [notes, conversations] = await Promise.all([
            supabase.from('contact_notes').select('id, body').eq('tenant_id', tenantId).in('contact_id', demoContactIds),
            supabase.from('contact_conversations').select('id, subject').eq('tenant_id', tenantId).in('contact_id', demoContactIds),
        ]);
        contactNotes = countRows(((notes.data as { body: string }[] | null) ?? []).filter((row) => isDemoTaggedText(row.body)));
        contactConversations = countRows(((conversations.data as { subject: string }[] | null) ?? []).filter((row) => isDemoTaggedText(row.subject)));
    }

    let loadDocuments = 0;
    if (demoLoadIds.length > 0) {
        const { data: docs } = await supabase.from('load_documents').select('id, file_name, load_id').eq('tenant_id', tenantId).in('load_id', demoLoadIds);
        loadDocuments = countRows(((docs as { file_name: string }[] | null) ?? []).filter((row) => isDemoDocumentFileName(row.file_name)));
    }

    let operatorCertifications = 0;
    if (operatorIds.length > 0) {
        const { data: certs } = await supabase.from('operator_certifications').select('id, name').in('operator_id', operatorIds);
        operatorCertifications = countRows(((certs as { name: string }[] | null) ?? []).filter((row) => isDemoTaggedText(row.name)));
    }

    const truckUnit = (truckResult.data as { truck_unit_number?: string | null } | null)?.truck_unit_number ?? null;
    const truckSetupTagged = isDemoTruckUnitNumber(truckUnit) ? 1 : 0;

    if (loadsResult.error && fuelResult.error && contactsResult.error) {
        return { ...EMPTY_COUNTS };
    }

    return {
        loads,
        fuelPurchases,
        contacts,
        contactNotes,
        contactConversations,
        loadDocuments,
        operatorCertifications,
        truckSetupTagged,
        equipmentUnits: countRows(equipmentUnitsResult.data as { id: string }[] | null),
        equipmentLogs: countRows(equipmentLogsResult.data as { id: string }[] | null),
        equipmentPmSchedules: countRows(equipmentPmResult.data as { id: string }[] | null),
        equipmentDvirs: countRows(equipmentDvirResult.data as { id: string }[] | null),
    };
}

export function demoCountsTotal(counts: DemoDataCounts): number {
    return (
        counts.loads +
        counts.fuelPurchases +
        counts.contacts +
        counts.contactNotes +
        counts.contactConversations +
        counts.loadDocuments +
        counts.operatorCertifications +
        counts.truckSetupTagged +
        counts.equipmentUnits +
        counts.equipmentLogs +
        counts.equipmentPmSchedules +
        counts.equipmentDvirs
    );
}

export type DemoSeedResultCounts = DemoDataCounts & { contactLoads: number };

export function emptySeedCounts(): DemoSeedResultCounts {
    return { ...EMPTY_COUNTS, contactLoads: 0 };
}