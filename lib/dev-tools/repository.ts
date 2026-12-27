import { DEMO_TRUCK_UNIT, isDemoContactRow, isDemoDocumentFileName, isDemoFuelReceipt, isDemoLoadNumber, isDemoTaggedText, isDemoTruckUnitNumber } from '@/lib/dev-tools/tagging';
import {
    buildDemoCertifications,
    buildDemoContacts,
    buildDemoFuelPurchases,
    buildDemoLoads,
} from '@/lib/dev-tools/generator';
import { countDemoDataForTenant, emptySeedCounts, type DemoSeedResultCounts } from '@/lib/dev-tools/counts';
import type { SupabaseClient } from '@supabase/supabase-js';

async function assertTenantOwnerOrAdmin(supabase: SupabaseClient, tenantId: string): Promise<boolean> {
    const [owner, admin] = await Promise.all([
        supabase.rpc('has_tenant_role', { p_tenant_id: tenantId, p_roles: ['tenant_owner'] }),
        supabase.rpc('is_platform_super_admin'),
    ]);
    return (!owner.error && owner.data === true) || (!admin.error && admin.data === true);
}

async function currentOperatorId(supabase: SupabaseClient, userId: string): Promise<string | null> {
    const { data, error } = await supabase.from('operators').select('id').eq('user_id', userId).maybeSingle();
    if (error || !data) {
        return null;
    }
    return (data as { id: string }).id;
}

export async function seedDemoDataForTenant(
    supabase: SupabaseClient,
    tenantId: string,
    userId: string,
    now = new Date(),
): Promise<{ counts: DemoSeedResultCounts; error: string | null }> {
    if (!(await assertTenantOwnerOrAdmin(supabase, tenantId))) {
        return { counts: emptySeedCounts(), error: 'Forbidden' };
    }

    const counts = emptySeedCounts();
    const loads = buildDemoLoads(now);
    const fuel = buildDemoFuelPurchases(now);
    const contacts = buildDemoContacts();
    const certifications = buildDemoCertifications(now);

    const loadRows = loads.map((load) => ({
        tenant_id: tenantId,
        created_by: userId,
        ...load,
    }));

    const { data: insertedLoads, error: loadError } = await supabase.from('loads').insert(loadRows).select('id, load_number, status');
    if (loadError) {
        return { counts, error: loadError.message };
    }
    counts.loads = insertedLoads?.length ?? 0;

    const loadIdByNumber = new Map<string, string>();
    for (const row of (insertedLoads as { id: string; load_number: string; status: string }[] | null) ?? []) {
        loadIdByNumber.set(row.load_number, row.id);
    }

    const docRows: Array<Record<string, unknown>> = [];
    for (const load of (insertedLoads as { id: string; load_number: string; status: string }[] | null) ?? []) {
        if (load.status === 'booked') {
            continue;
        }
        const base = load.load_number.replace(/\//g, '-');
        docRows.push({
            tenant_id: tenantId,
            load_id: load.id,
            doc_type: 'rate_confirmation',
            storage_path: `${tenantId}/demo-seed/${load.id}-rc.pdf`,
            file_name: `${base} [DEMO] RateCon.pdf`,
            mime_type: 'application/pdf',
            file_size_bytes: 2048,
            uploaded_by: userId,
        });
        if (load.status === 'delivered' || load.status === 'settled') {
            docRows.push({
                tenant_id: tenantId,
                load_id: load.id,
                doc_type: 'pod',
                storage_path: `${tenantId}/demo-seed/${load.id}-pod.pdf`,
                file_name: `${base} [DEMO] POD.pdf`,
                mime_type: 'application/pdf',
                file_size_bytes: 1536,
                uploaded_by: userId,
            });
        }
    }
    if (docRows.length > 0) {
        const { data: docs, error: docError } = await supabase.from('load_documents').insert(docRows).select('id');
        if (docError) {
            return { counts, error: docError.message };
        }
        counts.loadDocuments = docs?.length ?? 0;
    }

    const fuelRows = fuel.map((row) => ({ tenant_id: tenantId, fuel_type: 'diesel', ...row }));
    const { data: fuelData, error: fuelError } = await supabase.from('fuel_purchases').insert(fuelRows).select('id');
    if (fuelError) {
        return { counts, error: fuelError.message };
    }
    counts.fuelPurchases = fuelData?.length ?? 0;

    const contactRows = contacts.map((contact) => ({
        tenant_id: tenantId,
        created_by: userId,
        ...contact,
    }));
    const { data: contactData, error: contactError } = await supabase.from('contacts').insert(contactRows).select('id, full_name');
    if (contactError) {
        return { counts, error: contactError.message };
    }
    counts.contacts = contactData?.length ?? 0;

    const contactIds = ((contactData as { id: string }[] | null) ?? []).map((row) => row.id);
    const brokerContactId = contactIds[0];
    const noteRows = contactIds.map((contactId, index) => ({
        tenant_id: tenantId,
        contact_id: contactId,
        body: `[DEMO] Sample note ${index + 1} for dashboard contacts.`,
        created_by: userId,
    }));
    const { data: notes, error: notesError } = await supabase.from('contact_notes').insert(noteRows).select('id');
    if (notesError) {
        return { counts, error: notesError.message };
    }
    counts.contactNotes = notes?.length ?? 0;

    const channels = ['email', 'call', 'message'] as const;
    const conversationRows = contactIds.slice(0, 3).map((contactId, index) => ({
        tenant_id: tenantId,
        contact_id: contactId,
        channel: channels[index % channels.length]!,
        subject: `[DEMO] Follow-up on lane coverage ${index + 1}`,
        summary: 'Seeded conversation for the contacts directory.',
        occurred_at: new Date(now.getTime() - (index + 2) * 86_400_000).toISOString(),
        created_by: userId,
    }));
    const { data: conversations, error: conversationError } = await supabase.from('contact_conversations').insert(conversationRows).select('id');
    if (conversationError) {
        return { counts, error: conversationError.message };
    }
    counts.contactConversations = conversations?.length ?? 0;

    const demoLoadIds = Array.from(loadIdByNumber.values()).slice(0, 8);
    if (brokerContactId && demoLoadIds.length > 0) {
        const links = demoLoadIds.map((loadId) => ({ tenant_id: tenantId, contact_id: brokerContactId, load_id: loadId }));
        const { data: linked, error: linkError } = await supabase.from('contact_loads').insert(links).select('id');
        if (linkError) {
            return { counts, error: linkError.message };
        }
        counts.contactLoads = linked?.length ?? 0;
    }

    const operatorId = await currentOperatorId(supabase, userId);
    if (operatorId) {
        const certRows = certifications.map((cert) => ({ operator_id: operatorId, ...cert }));
        const { data: certs, error: certError } = await supabase.from('operator_certifications').insert(certRows).select('id');
        if (!certError) {
            counts.operatorCertifications = certs?.length ?? 0;
        }
    }

    const { data: truckRow } = await supabase.from('tenant_truck_setup').select('truck_unit_number').eq('tenant_id', tenantId).maybeSingle();
    const unit = (truckRow as { truck_unit_number?: string | null } | null)?.truck_unit_number?.trim() ?? '';
    if (!unit) {
        const { error: truckError } = await supabase.from('tenant_truck_setup').upsert(
            { tenant_id: tenantId, truck_unit_number: DEMO_TRUCK_UNIT },
            { onConflict: 'tenant_id' },
        );
        if (!truckError) {
            counts.truckSetupTagged = 1;
        }
    }

    const { data: existingDemoUnits } = await supabase.from('equipment_units').select('id').eq('tenant_id', tenantId).eq('is_demo', true);
    if ((existingDemoUnits?.length ?? 0) > 0) {
        counts.equipmentUnits = existingDemoUnits?.length ?? 0;
        return { counts, error: null };
    }

    const unitRows = [
        { tenant_id: tenantId, created_by: userId, unit_number: '101', unit_type: 'tractor', make: 'Freightliner', model: 'Cascadia', model_year: 2022, vin: '1FUJHHDR8NLAA1101', current_odometer: 412880, status: 'active', is_demo: true },
        { tenant_id: tenantId, created_by: userId, unit_number: '108', unit_type: 'tractor', make: 'Kenworth', model: 'T680', model_year: 2021, vin: '1XKYDP9X8MJ21108', current_odometer: 388210, status: 'in_shop', is_demo: true },
        { tenant_id: tenantId, created_by: userId, unit_number: '114', unit_type: 'tractor', make: 'Peterbilt', model: '579', model_year: 2023, vin: '1XPBD49X4PD31114', current_odometer: 198440, status: 'pm_due_soon', is_demo: true },
        { tenant_id: tenantId, created_by: userId, unit_number: 'T-201', unit_type: 'trailer_dry_van', make: 'Utility', model: '4000D-X', model_year: 2020, current_odometer: 0, status: 'active', is_demo: true },
        { tenant_id: tenantId, created_by: userId, unit_number: 'T-208', unit_type: 'trailer_reefer', make: 'Great Dane', model: 'Everest', model_year: 2022, current_odometer: 0, status: 'active', is_demo: true },
    ];
    const { data: insertedUnits, error: unitError } = await supabase.from('equipment_units').insert(unitRows).select('id, unit_number, current_odometer');
    if (unitError) {
        return { counts, error: unitError.message };
    }
    counts.equipmentUnits = insertedUnits?.length ?? 0;
    const unitId = (number: string) => ((insertedUnits as { id: string; unit_number: string }[] | null) ?? []).find((row) => row.unit_number === number)?.id;
    const today = now.toISOString().slice(0, 10);
    const logRows = [
        { tenant_id: tenantId, created_by: userId, unit_id: unitId('108'), service_date: today, category: 'brakes', title: 'Steer axle brake job', vendor_name: 'Lone Star Truck Care', odometer_at_service: 388210, cost_cents: 186000, status: 'in_shop', is_demo: true },
        { tenant_id: tenantId, created_by: userId, unit_id: unitId('101'), service_date: '2026-11-14', category: 'preventive_maintenance', title: 'PM-A Oil & Filters', vendor_name: 'FleetPride', odometer_at_service: 398400, cost_cents: 64200, status: 'completed', is_demo: true },
        { tenant_id: tenantId, created_by: userId, unit_id: unitId('114'), service_date: '2026-08-03', category: 'tires', title: 'Drive tire replacement', vendor_name: 'Southern Tire Mart', odometer_at_service: 176200, cost_cents: 214800, status: 'completed', is_demo: true },
        { tenant_id: tenantId, created_by: userId, unit_id: unitId('T-208'), service_date: '2026-12-10', category: 'reefer', title: 'Reefer PM', vendor_name: 'Thermo King Dallas', cost_cents: 89000, status: 'completed', is_demo: true },
        { tenant_id: tenantId, created_by: userId, unit_id: unitId('101'), service_date: '2026-04-18', category: 'dot_inspection', title: 'Annual DOT Inspection', vendor_name: 'TA Truck Service', odometer_at_service: 361020, cost_cents: 1288000, status: 'completed', is_demo: true },
    ].filter((row) => row.unit_id);
    if (logRows.length > 0) {
        const { data: logs, error: logError } = await supabase.from('equipment_maintenance_logs').insert(logRows).select('id');
        if (logError) {
            return { counts, error: logError.message };
        }
        counts.equipmentLogs = logs?.length ?? 0;
    }
    const pmRows = [
        { tenant_id: tenantId, unit_id: unitId('101'), service_name: 'PM-A Oil & Filters', interval_miles: 25000, last_performed_odometer: 398400, last_performed_on: '2026-11-14', next_due_odometer: 423400, is_demo: true },
        { tenant_id: tenantId, unit_id: unitId('114'), service_name: 'PM-A Oil & Filters', interval_miles: 25000, last_performed_odometer: 175000, last_performed_on: '2026-07-02', next_due_odometer: 200000, is_demo: true },
        { tenant_id: tenantId, unit_id: unitId('T-201'), service_name: 'Annual DOT Inspection', interval_days: 365, last_performed_on: '2026-01-20', next_due_on: '2027-01-20', is_demo: true },
        { tenant_id: tenantId, unit_id: unitId('T-208'), service_name: 'Reefer PM', interval_days: 90, last_performed_on: '2026-12-10', next_due_on: '2027-03-10', is_demo: true },
    ].filter((row) => row.unit_id);
    if (pmRows.length > 0) {
        const { data: pms, error: pmError } = await supabase.from('equipment_pm_schedules').insert(pmRows).select('id');
        if (pmError) {
            return { counts, error: pmError.message };
        }
        counts.equipmentPmSchedules = pms?.length ?? 0;
    }
    const dvirRows = [
        { tenant_id: tenantId, unit_id: unitId('101'), driver_user_id: userId, inspection_type: 'pre_trip', odometer: 412880, status: 'pass', defects: [], is_demo: true },
        { tenant_id: tenantId, unit_id: unitId('108'), driver_user_id: userId, inspection_type: 'post_trip', odometer: 388210, status: 'defects_found', defects: [{ id: 'brakes', label: 'Brakes', checked: true, notes: 'Soft pedal' }], is_demo: true },
    ].filter((row) => row.unit_id);
    if (dvirRows.length > 0) {
        const { data: dvirs, error: dvirError } = await supabase.from('equipment_dvirs').insert(dvirRows).select('id');
        if (dvirError) {
            return { counts, error: dvirError.message };
        }
        counts.equipmentDvirs = dvirs?.length ?? 0;
    }

    return { counts, error: null };
}

export async function clearDemoDataForTenant(supabase: SupabaseClient, tenantId: string): Promise<{ counts: DemoSeedResultCounts; error: string | null }> {
    if (!(await assertTenantOwnerOrAdmin(supabase, tenantId))) {
        return { counts: emptySeedCounts(), error: 'Forbidden' };
    }

    const before = await countDemoDataForTenant(supabase, tenantId);
    const counts = emptySeedCounts();

    const { data: loadRows } = await supabase.from('loads').select('id, load_number').eq('tenant_id', tenantId);
    const demoLoadIds =
        ((loadRows as { id: string; load_number: string | null }[] | null) ?? []).filter((row) => isDemoLoadNumber(row.load_number)).map((row) => row.id) ?? [];

    const { data: contactRows } = await supabase.from('contacts').select('id, full_name, company').eq('tenant_id', tenantId);
    const demoContactIds =
        ((contactRows as { id: string; full_name: string; company: string | null }[] | null) ?? [])
            .filter((row) => isDemoContactRow(row.full_name, row.company))
            .map((row) => row.id) ?? [];

    if (demoContactIds.length > 0) {
        await supabase.from('contact_loads').delete().eq('tenant_id', tenantId).in('contact_id', demoContactIds);
    }
    if (demoLoadIds.length > 0) {
        await supabase.from('contact_loads').delete().eq('tenant_id', tenantId).in('load_id', demoLoadIds);
    }

    if (demoContactIds.length > 0) {
        const { count: notesDeleted } = await supabase.from('contact_notes').delete({ count: 'exact' }).eq('tenant_id', tenantId).in('contact_id', demoContactIds);
        counts.contactNotes = notesDeleted ?? 0;
        const { count: convDeleted } = await supabase
            .from('contact_conversations')
            .delete({ count: 'exact' })
            .eq('tenant_id', tenantId)
            .in('contact_id', demoContactIds);
        counts.contactConversations = convDeleted ?? 0;
        const { count: contactsDeleted } = await supabase.from('contacts').delete({ count: 'exact' }).eq('tenant_id', tenantId).in('id', demoContactIds);
        counts.contacts = contactsDeleted ?? 0;
    }

    if (demoLoadIds.length > 0) {
        const { count: docsDeleted } = await supabase.from('load_documents').delete({ count: 'exact' }).eq('tenant_id', tenantId).in('load_id', demoLoadIds);
        counts.loadDocuments = docsDeleted ?? 0;
        const { count: loadsDeleted } = await supabase.from('loads').delete({ count: 'exact' }).eq('tenant_id', tenantId).in('id', demoLoadIds);
        counts.loads = loadsDeleted ?? 0;
    }

    const { data: fuelRows } = await supabase.from('fuel_purchases').select('id, receipt_number, vendor').eq('tenant_id', tenantId);
    const fuelIds =
        ((fuelRows as { id: string; receipt_number: string | null; vendor: string | null }[] | null) ?? [])
            .filter((row) => isDemoFuelReceipt(row.receipt_number, row.vendor))
            .map((row) => row.id) ?? [];
    if (fuelIds.length > 0) {
        const { count: fuelDeleted } = await supabase.from('fuel_purchases').delete({ count: 'exact' }).eq('tenant_id', tenantId).in('id', fuelIds);
        counts.fuelPurchases = fuelDeleted ?? 0;
    }

    const { data: members } = await supabase.rpc('list_tenant_members', { p_tenant_id: tenantId });
    const userIds = ((members as { user_id?: string }[] | null) ?? []).map((row) => row.user_id).filter((id): id is string => Boolean(id));
    if (userIds.length > 0) {
        const { data: operators } = await supabase.from('operators').select('id').in('user_id', userIds);
        const operatorIds = ((operators as { id: string }[] | null) ?? []).map((row) => row.id);
        if (operatorIds.length > 0) {
            const { data: certRows } = await supabase.from('operator_certifications').select('id, name').in('operator_id', operatorIds);
            const certIds =
                ((certRows as { id: string; name: string }[] | null) ?? []).filter((row) => isDemoTaggedText(row.name)).map((row) => row.id) ?? [];
            if (certIds.length > 0) {
                const { count: certDeleted } = await supabase.from('operator_certifications').delete({ count: 'exact' }).in('id', certIds);
                counts.operatorCertifications = certDeleted ?? 0;
            }
        }
    }

    const { data: truckRow } = await supabase.from('tenant_truck_setup').select('truck_unit_number').eq('tenant_id', tenantId).maybeSingle();
    const truckUnit = (truckRow as { truck_unit_number?: string | null } | null)?.truck_unit_number ?? null;
    if (isDemoTruckUnitNumber(truckUnit)) {
        const { error: truckError } = await supabase.from('tenant_truck_setup').update({ truck_unit_number: null }).eq('tenant_id', tenantId);
        if (!truckError) {
            counts.truckSetupTagged = 1;
        }
    }

    const { count: dvirDeleted } = await supabase.from('equipment_dvirs').delete({ count: 'exact' }).eq('tenant_id', tenantId).eq('is_demo', true);
    counts.equipmentDvirs = dvirDeleted ?? 0;
    const { count: pmDeleted } = await supabase.from('equipment_pm_schedules').delete({ count: 'exact' }).eq('tenant_id', tenantId).eq('is_demo', true);
    counts.equipmentPmSchedules = pmDeleted ?? 0;
    const { count: logsDeleted } = await supabase.from('equipment_maintenance_logs').delete({ count: 'exact' }).eq('tenant_id', tenantId).eq('is_demo', true);
    counts.equipmentLogs = logsDeleted ?? 0;
    const { count: unitsDeleted } = await supabase.from('equipment_units').delete({ count: 'exact' }).eq('tenant_id', tenantId).eq('is_demo', true);
    counts.equipmentUnits = unitsDeleted ?? 0;

    void before;
    return { counts, error: null };
}