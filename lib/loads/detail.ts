import type { AppRole } from '@/lib/auth/access';
import { cityState, type LoadStatus } from '@/lib/loads/dispatch';
import { formatCents } from '@/lib/ratecon-parser';

/**
 * Roles that may see rate confirmations and billing amounts.
 * Company owner is tenant_owner. Dispatcher covers office staff.
 * There is no separate fleet-manager role in the app role list.
 * Platform super admin keeps the same access for support.
 */
export const LOAD_FINANCIAL_ROLES = ['platform_super_admin', 'tenant_owner', 'dispatcher'] as const;

export type LoadFinancialRole = (typeof LOAD_FINANCIAL_ROLES)[number];

export const DETAIL_STEPPER = [
    { id: 'booked', label: 'Booked' },
    { id: 'picked_up', label: 'Picked Up' },
    { id: 'in_route', label: 'En Route' },
    { id: 'delivered', label: 'Delivered' },
] as const;

export type DetailStepId = (typeof DETAIL_STEPPER)[number]['id'];
export type DetailStepPhase = 'complete' | 'current' | 'upcoming';

export type DetailStep = {
    id: DetailStepId;
    label: string;
    number: number;
    phase: DetailStepPhase;
    halo: boolean;
};

export type DetailPillTone = 'amber' | 'blue' | 'green' | 'muted' | 'red';

export type DetailDocumentKind = 'rate_confirmation' | 'bol' | 'pod';

export type LoadDetailDocument = {
    id: string;
    docType: string;
    fileName: string;
    createdAt?: string | null;
};

export type LoadDetailInput = {
    id: string;
    loadNumber: string | null;
    status: string;
    agentCode: string | null;
    brokerOrAgent: string | null;
    driverName: string | null;
    truckNumber: string | null;
    originCity: string | null;
    originState: string | null;
    destinationCity: string | null;
    destinationState: string | null;
    pickedUpAt: string | null;
    deliveredAt: string | null;
    loadedMiles: number | null;
    deadheadMiles?: number | null;
    hazmat?: boolean;
    linehaulCents: number | null;
    fscCents: number | null;
    accessorialsCents: number | null;
    bcoSharePercent: number | null;
    bcoGrossCents: number | null;
    rpm: number | null;
    documents: LoadDetailDocument[];
};

export type LoadDetailDocumentRow = {
    kind: DetailDocumentKind;
    name: string;
    documentId: string | null;
    fileName: string | null;
    pill: { label: string; tone: DetailPillTone } | null;
};

export type LoadDetailView = {
    id: string;
    loadNumber: string;
    status: string;
    settled: boolean;
    showFinancials: boolean;
    showDriverActions: boolean;
    showOfficeProgressActions: boolean;
    showStatusSelect: boolean;
    showSettledPill: boolean;
    statusPill: { label: string; tone: DetailPillTone };
    steps: DetailStep[];
    agent: string;
    driver: string;
    truck: string;
    origin: string;
    destination: string;
    pickedUpAt: string | null;
    deliveredAt: string | null;
    stops: { kind: 'pickup' | 'delivery'; label: string; place: string; at: string | null }[];
    documents: LoadDetailDocumentRow[];
    rateConfirmation: { documentId: string; fileName: string; subtitle: string } | null;
    financials: {
        linehaul: string;
        fuelSurcharge: string;
        accessorials: string;
        totalRevenue: string;
        ratePerMile: string;
        deadheadMiles: string;
    } | null;
    hazmat: boolean;
    truckPosition?: string | null;
    driverHos?: string | null;
    loadStateMiles?: string | null;
    eldMiles?: string | null;
};

export function canViewLoadFinancials(role: AppRole | string | null | undefined): boolean {
    return role === 'platform_super_admin' || role === 'tenant_owner' || role === 'dispatcher';
}

/** Roles that may use one-tap pickup / delivery on Load Detail (in addition to tenant checks). */
export function canMarkLoadProgress(role: AppRole | string | null | undefined): boolean {
    return role === 'platform_super_admin' || role === 'tenant_owner' || role === 'dispatcher' || role === 'driver';
}

/** Roles that may set any workflow status from Load Detail (dispatchers / owners / support). */
export function canUpdateLoadStatus(role: AppRole | string | null | undefined): boolean {
    return role === 'platform_super_admin' || role === 'tenant_owner' || role === 'dispatcher';
}

export function assertLoadStatusMutationAllowed(
    actor: { role: AppRole | string | null; tenantId: string | null },
    loadTenantId: string | null,
    mode: 'progress' | 'workflow',
): boolean {
    if (!loadVisibleToActor({ role: actor.role as AppRole | null, tenantId: actor.tenantId }, loadTenantId)) {
        return false;
    }
    if (mode === 'progress') {
        return canMarkLoadProgress(actor.role);
    }
    return canUpdateLoadStatus(actor.role);
}

export function loadVisibleToActor(actor: { role: AppRole | null; tenantId: string | null }, loadTenantId: string | null): boolean {
    if (!loadTenantId) {
        return false;
    }
    if (actor.role === 'platform_super_admin') {
        return true;
    }
    return actor.tenantId != null && actor.tenantId === loadTenantId;
}

export function canSignLoadDocument(role: AppRole | string | null | undefined, docType: string): boolean {
    if (role == null || role === 'unassigned') {
        return false;
    }
    if (docType === 'rate_confirmation') {
        return canViewLoadFinancials(role);
    }
    return docType === 'bol' || docType === 'pod' || docType === 'other';
}

export function driverStatusAction(status: string): 'mark-picked-up' | 'mark-delivered' | 'delivered-banner' | 'none' {
    if (status === 'booked') {
        return 'mark-picked-up';
    }
    if (status === 'in_route') {
        return 'mark-delivered';
    }
    if (status === 'delivered' || status === 'settled') {
        return 'delivered-banner';
    }
    return 'none';
}

export function applyMarkPickedUp(status: string): { ok: true; status: 'in_route' } | { ok: false; error: string } {
    if (status !== 'booked') {
        return { ok: false, error: 'Pickup can only be marked while the load is booked.' };
    }
    return { ok: true, status: 'in_route' };
}

export function applyMarkDelivered(status: string): { ok: true; status: 'delivered' } | { ok: false; error: string } {
    if (status !== 'in_route') {
        return { ok: false, error: 'Delivery can only be marked while the load is en route.' };
    }
    return { ok: true, status: 'delivered' };
}

export type RecordedInstantRow = {
    status: string;
    picked_up_at: string | null;
    delivered_at: string | null;
};

/** Fills recorded instants when office staff change workflow status manually. */
export function workflowStatusTimestampPatch(row: RecordedInstantRow, nextStatus: LoadStatus, nowIso: string): { picked_up_at?: string; delivered_at?: string } {
    const patch: { picked_up_at?: string; delivered_at?: string } = {};
    if ((nextStatus === 'picked_up' || nextStatus === 'in_route') && row.picked_up_at == null) {
        patch.picked_up_at = nowIso;
    }
    if ((nextStatus === 'delivered' || nextStatus === 'settled') && row.delivered_at == null) {
        patch.delivered_at = nowIso;
    }
    return patch;
}

export function mergeWorkflowUpdate(
    row: RecordedInstantRow,
    nextStatus: LoadStatus,
    nowIso: string,
): { status: LoadStatus; picked_up_at?: string; delivered_at?: string } {
    return { status: nextStatus, ...workflowStatusTimestampPatch(row, nextStatus, nowIso) };
}

export function formatDetailTimestamp(value: string, timeZone?: string): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        return value;
    }
    const datePart = new Intl.DateTimeFormat('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone,
    }).format(date);
    const timePart = new Intl.DateTimeFormat('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        timeZone,
    }).format(date);
    return `${datePart} · ${timePart}`;
}

export function totalRevenueCents(input: { linehaulCents: number | null; fscCents: number | null; accessorialsCents: number | null }): number | null {
    if (input.linehaulCents == null && input.fscCents == null && input.accessorialsCents == null) {
        return null;
    }
    return (input.linehaulCents ?? 0) + (input.fscCents ?? 0) + (input.accessorialsCents ?? 0);
}

export function revenuePerMile(totalCents: number | null, miles: number | null): number | null {
    if (totalCents == null || miles == null || !Number.isFinite(miles) || miles <= 0) {
        return null;
    }
    return Math.round((totalCents / 100 / miles) * 100) / 100;
}

export function stepperForStatus(status: string): DetailStep[] {
    const finished = status === 'delivered' || status === 'settled';
    const operational = finished ? 'delivered' : status;
    const currentIndex = DETAIL_STEPPER.findIndex((step) => step.id === operational);
    const activeIndex = currentIndex === -1 ? 0 : currentIndex;
    return DETAIL_STEPPER.map((step, index) => {
        let phase: DetailStepPhase;
        if (finished || index < activeIndex) {
            phase = 'complete';
        } else if (index === activeIndex) {
            phase = 'current';
        } else {
            phase = 'upcoming';
        }
        return {
            id: step.id,
            label: step.label,
            number: index + 1,
            phase,
            halo: phase === 'current' || (finished && index === DETAIL_STEPPER.length - 1),
        };
    });
}

export function statusPillFor(status: string): { label: string; tone: DetailPillTone } {
    if (status === 'booked') {
        return { label: 'Booked', tone: 'amber' };
    }
    if (status === 'picked_up') {
        return { label: 'Picked Up', tone: 'blue' };
    }
    if (status === 'in_route') {
        return { label: 'En Route', tone: 'blue' };
    }
    return { label: 'Delivered', tone: 'green' };
}

function displayName(value: string | null | undefined, fallback: string): string {
    const trimmed = value?.trim() ?? '';
    return trimmed || fallback;
}

function findDocument(documents: readonly LoadDetailDocument[], docType: string): LoadDetailDocument | null {
    return documents.find((document) => document.docType === docType) ?? null;
}

function podPill(status: string, hasPod: boolean): { label: string; tone: DetailPillTone } {
    if (hasPod) {
        return { label: 'POD Uploaded', tone: 'green' };
    }
    if (status === 'delivered' || status === 'settled') {
        return { label: 'POD Missing', tone: 'red' };
    }
    return { label: 'POD Pending', tone: 'amber' };
}

export function presentLoadDetail(input: LoadDetailInput, role: AppRole | string | null): LoadDetailView {
    const showFinancials = canViewLoadFinancials(role);
    const rateDocument = showFinancials ? findDocument(input.documents, 'rate_confirmation') : null;
    const bol = findDocument(input.documents, 'bol');
    const pod = findDocument(input.documents, 'pod');
    const settled = input.status === 'settled';
    const total = showFinancials ? totalRevenueCents(input) : null;
    const perMile = showFinancials ? revenuePerMile(total, input.loadedMiles) : null;
    const documents: LoadDetailDocumentRow[] = [];
    const progressAction = driverStatusAction(input.status);
    const showOfficeProgressActions =
        showFinancials && canMarkLoadProgress(role) && (progressAction === 'mark-picked-up' || progressAction === 'mark-delivered');

    if (showFinancials) {
        documents.push({
            kind: 'rate_confirmation',
            name: 'Rate Confirmation',
            documentId: rateDocument?.id ?? null,
            fileName: rateDocument?.fileName ?? null,
            pill: rateDocument ? { label: 'Reviewed', tone: 'green' } : null,
        });
    }
    documents.push({
        kind: 'bol',
        name: 'BOL',
        documentId: bol?.id ?? null,
        fileName: bol?.fileName ?? null,
        pill: bol ? { label: 'Uploaded', tone: 'green' } : null,
    });
    documents.push({
        kind: 'pod',
        name: 'POD',
        documentId: pod?.id ?? null,
        fileName: pod?.fileName ?? null,
        pill: podPill(input.status, pod != null),
    });

    return {
        id: input.id,
        loadNumber: displayName(input.loadNumber, '—'),
        status: input.status,
        settled,
        showFinancials,
        showDriverActions: role === 'driver',
        showOfficeProgressActions,
        showStatusSelect: showFinancials && canUpdateLoadStatus(role),
        showSettledPill: settled && showFinancials,
        hazmat: input.hazmat === true,
        truckPosition: null,
        driverHos: null,
        loadStateMiles: null,
        eldMiles: null,
        statusPill: statusPillFor(input.status),
        steps: stepperForStatus(input.status),
        agent: displayName(input.agentCode, displayName(input.brokerOrAgent, '—')),
        driver: displayName(input.driverName, 'Unassigned'),
        truck: displayName(input.truckNumber, '—'),
        origin: cityState(input.originCity, input.originState),
        destination: cityState(input.destinationCity, input.destinationState),
        pickedUpAt: input.pickedUpAt,
        deliveredAt: input.deliveredAt,
        stops: [
            {
                kind: 'pickup',
                label: 'Pickup · Shipper',
                place: cityState(input.originCity, input.originState),
                at: input.pickedUpAt,
            },
            {
                kind: 'delivery',
                label: 'Delivery · Consignee',
                place: cityState(input.destinationCity, input.destinationState),
                at: input.deliveredAt,
            },
        ],
        documents,
        rateConfirmation: rateDocument
            ? {
                  documentId: rateDocument.id,
                  fileName: rateDocument.fileName,
                  subtitle: 'PDF · attached from import',
              }
            : null,
        financials: showFinancials
            ? {
                  linehaul: formatCents(input.linehaulCents),
                  fuelSurcharge: formatCents(input.fscCents),
                  accessorials: formatCents(input.accessorialsCents),
                totalRevenue: formatCents(total),
                ratePerMile: perMile == null ? '—' : formatCents(Math.round(perMile * 100)),
                deadheadMiles: input.deadheadMiles == null ? '—' : `${input.deadheadMiles.toLocaleString('en-US')} mi`,
              }
            : null,
    };
}

/** True when a driver-shaped view still carries billing data or a named secret. */
export function driverPayloadExposesSecrets(view: LoadDetailView, secrets: readonly string[]): boolean {
    if (view.showFinancials || view.financials != null || view.rateConfirmation != null) {
        return true;
    }
    if (view.documents.some((document) => document.kind === 'rate_confirmation')) {
        return true;
    }
    const serialized = JSON.stringify(view);
    return secrets.some((secret) => secret.length > 0 && serialized.includes(secret));
}
