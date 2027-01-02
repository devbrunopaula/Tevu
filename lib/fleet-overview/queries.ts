import { communicationDisplayName } from '@/lib/communication/display-name';
import { signedAvatarUrls } from '@/lib/communication/avatars';
import {
    buildExpenseByRange,
    buildFleetOverviewMetrics,
    buildRevenueByRange,
    type ComplianceSource,
    type FleetMemberLookup,
    type FleetOverviewMetrics,
} from '@/lib/fleet-overview/metrics';
import { DEFAULT_WEEK_DEFINITION, type WeekDefinition } from '@/lib/account/week-definition';
import { getTenantTimezone } from '@/lib/account/tenant-timezone';
import { getTenantWeekDefinition, listTenantLoads } from '@/lib/loads/queries';
import { calculateCostProfileMetrics } from '@/lib/cost-profile/calculations';
import { getTenantCostProfile } from '@/lib/cost-profile/queries';
import { getNationalDieselBenchmark } from '@/lib/fuel/national-diesel';
import { listTenantFuelPurchases } from '@/lib/fuel/queries';
import { buildFuelMpgSnapshot } from '@/lib/fuel/snapshot';
import { createClient } from '@/lib/supabase/server';

type OperatorRow = {
    id: string;
    user_id: string;
    medical_card_expires_on: string | null;
};

type CertificationRow = {
    id: string;
    name: string;
    expires_on: string | null;
    operator_id: string;
};

type MemberRow = {
    user_id: string;
    full_name: string | null;
    email: string | null;
    avatar_path: string | null;
};

type TruckSetupRow = {
    truck_unit_number: string | null;
};

const UNAVAILABLE = 'Saved loads are not available yet. Apply the latest migration to this dev database.';

export type FleetOverviewPayload = {
    metrics: FleetOverviewMetrics;
    weekDefinition: WeekDefinition;
    error: string | null;
    hasTenant: boolean;
};

function memberLookup(members: MemberRow[], avatars: ReadonlyMap<string, string>): FleetMemberLookup {
    const map: FleetMemberLookup = new Map();
    for (const member of members) {
        const email = member.email?.trim() ?? '';
        const name = communicationDisplayName(null, member.full_name, email || null);
        map.set(member.user_id, {
            userId: member.user_id,
            name,
            avatarUrl: avatars.get(member.user_id) ?? null,
        });
    }
    return map;
}

function pickDotInspectionDate(certifications: readonly CertificationRow[]): string | null {
    const dot = certifications
        .filter((row) => row.expires_on && /dot|annual|inspection/i.test(row.name))
        .sort((left, right) => (left.expires_on ?? '').localeCompare(right.expires_on ?? ''))[0];
    return dot?.expires_on ?? null;
}

function pickPmService(certifications: readonly CertificationRow[]): { dueOn: string | null; label: string | null } {
    const pm = certifications
        .filter((row) => row.expires_on && /oil|pm|preventive|service/i.test(row.name))
        .sort((left, right) => (left.expires_on ?? '').localeCompare(right.expires_on ?? ''))[0];
    return { dueOn: pm?.expires_on ?? null, label: pm?.name?.trim() ?? null };
}

export async function loadFleetOverview(tenantId: string, now = new Date()): Promise<FleetOverviewPayload> {
    const [listed, weekDefinition, timeZone, truckSetup, directory, operators, certifications] = await Promise.all([
        listTenantLoads(tenantId),
        getTenantWeekDefinition(tenantId),
        getTenantTimezone(tenantId),
        readTruckSetup(tenantId),
        readTenantMembers(tenantId),
        readOperators(),
        readOperatorCertifications(),
    ]);

    if (listed.error) {
        return {
            metrics: emptyMetrics(now, weekDefinition),
            weekDefinition,
            error: listed.error,
            hasTenant: true,
        };
    }

    const avatars = await signedAvatarUrls(
        directory.map((member) => ({
            userId: member.user_id,
            avatarPath: member.avatar_path,
        })),
    );

    const members = memberLookup(directory, avatars);
    const memberIds = new Set(directory.map((member) => member.user_id));
    const fleetOperators = operators.filter((operator) => memberIds.has(operator.user_id));

    const operatorAlerts = fleetOperators.map((operator) => {
        const profile = members.get(operator.user_id);
        return {
            id: operator.id,
            userId: operator.user_id,
            displayName: profile?.name ?? 'Driver',
            medicalExpiresOn: operator.medical_card_expires_on,
            avatarUrl: profile?.avatarUrl ?? null,
        };
    });

    const truckUnitLabel = truckSetup?.truck_unit_number?.trim() || null;
    const fleetTruckCount = truckUnitLabel ? 1 : 0;
    const fleetCertifications = certifications.filter((row) => fleetOperators.some((operator) => operator.id === row.operator_id));
    const pmService = pickPmService(fleetCertifications);
    const compliance: ComplianceSource = {
        truckUnitLabel,
        dotInspectionDueOn: pickDotInspectionDate(fleetCertifications),
        pmServiceDueOn: pmService.dueOn,
        pmServiceLabel: pmService.label,
        operators: operatorAlerts,
    };

    const [fuelPurchases, nationalBenchmark, costProfile] = await Promise.all([
        listTenantFuelPurchases(tenantId),
        getNationalDieselBenchmark(now),
        getTenantCostProfile(tenantId),
    ]);
    const costProfileMetrics = calculateCostProfileMetrics(costProfile);
    const fuelMonthlyDollars = Math.max(0, Math.round(costProfile.fuelMonthly));
    const fixedMonthlyDollars = Math.max(0, Math.round(costProfileMetrics.totalFixedMonthly));
    const variableMonthlyDollars = Math.max(0, Math.round(costProfileMetrics.totalVariableMonthly - costProfile.fuelMonthly));
    const totalMonthlyDollars = fixedMonthlyDollars + variableMonthlyDollars + fuelMonthlyDollars;

    const built = buildFleetOverviewMetrics({
        loads: listed.loads,
        fleetTruckCount,
        truckUnitLabel,
        members,
        compliance,
        now,
        weekDefinition,
        fuelPurchases,
        timeZone,
    });

    const expenseByRange = buildExpenseByRange({
        now,
        timeZone,
        weekDef: weekDefinition,
        fuelPurchases,
        fixedMonthlyDollars,
        variableMonthlyDollars,
        profileFuelMonthlyDollars: fuelMonthlyDollars,
    });
    const monthExpenses = expenseByRange.month;
    const revenueByRange = buildRevenueByRange({
        loads: listed.loads,
        now,
        timeZone,
        weekDef: weekDefinition,
        fuelPurchases,
        expenseByRange,
        weeklyDaysThisWeek: built.profitability.weeklyDaysByRange.this_week,
    });

    const metrics = {
        ...built,
        expenseByRange,
        revenueByRange,
        fuelMpgSnapshot: buildFuelMpgSnapshot({
            loads: listed.loads,
            purchases: fuelPurchases,
            benchmark: nationalBenchmark,
            now,
            weekDefinition,
            timeZone,
        }),
        costBreakdown: {
            fixedMonthlyDollars,
            variableMonthlyDollars,
            fuelMonthlyDollars: monthExpenses.fuelDollars > 0 ? monthExpenses.fuelDollars : fuelMonthlyDollars,
            totalMonthlyDollars: monthExpenses.totalDollars > 0 ? monthExpenses.totalDollars : totalMonthlyDollars,
        },
    };

    return {
        metrics,
        weekDefinition,
        error: null,
        hasTenant: true,
    };
}

function emptyMetrics(now: Date, weekDefinition: WeekDefinition): FleetOverviewMetrics {
    return buildFleetOverviewMetrics({
        loads: [],
        fleetTruckCount: 0,
        truckUnitLabel: null,
        members: new Map(),
        compliance: { truckUnitLabel: null, dotInspectionDueOn: null, pmServiceDueOn: null, pmServiceLabel: null, operators: [] },
        now,
        weekDefinition,
    });
}

async function readTruckSetup(tenantId: string): Promise<TruckSetupRow | null> {
    try {
        const supabase = createClient();
        const { data, error } = await supabase.from('tenant_truck_setup').select('truck_unit_number').eq('tenant_id', tenantId).maybeSingle();
        if (error) {
            return null;
        }
        return (data as TruckSetupRow | null) ?? null;
    } catch {
        return null;
    }
}

async function readTenantMembers(tenantId: string): Promise<MemberRow[]> {
    try {
        const supabase = createClient();
        const { data, error } = await supabase.rpc('list_tenant_members', { p_tenant_id: tenantId });
        if (error) {
            return [];
        }
        return ((data as MemberRow[] | null) ?? []).filter((row) => row.user_id);
    } catch {
        return [];
    }
}

async function readOperators(): Promise<OperatorRow[]> {
    try {
        const supabase = createClient();
        const { data, error } = await supabase.from('operators').select('id, user_id, medical_card_expires_on');
        if (error) {
            return [];
        }
        return (data as OperatorRow[] | null) ?? [];
    } catch {
        return [];
    }
}

async function readOperatorCertifications(): Promise<CertificationRow[]> {
    try {
        const supabase = createClient();
        const { data, error } = await supabase.from('operator_certifications').select('id, name, expires_on, operator_id');
        if (error) {
            return [];
        }
        return (data as CertificationRow[] | null) ?? [];
    } catch {
        return [];
    }
}

export function fleetOverviewUnavailableMessage(): string {
    return UNAVAILABLE;
}