import type { ApiKeyRecord, ApiScope, LoadRecord, PlanTier } from '@/lib/api/v1/types';

export type PermissionBadge = {
    label: string;
    tone: 'read' | 'write' | 'muted';
};

export type ApiKeyStatus = 'active' | 'revoked' | 'expired';

const PLAN_LABEL: Record<PlanTier, string> = {
    solo: 'Solo ($9.99/mo)',
    fleet: 'Fleet ($39.99/mo)',
    enterprise: 'Enterprise ($99/mo)',
};

export function planLabel(tier: PlanTier): string {
    return PLAN_LABEL[tier];
}

export function planBadge(tier: PlanTier): string {
    if (tier === 'enterprise') {
        return 'Enterprise';
    }
    if (tier === 'fleet') {
        return 'Fleet';
    }
    return 'Solo';
}

export function permissionBadges(scopes: readonly ApiScope[], muted: boolean): PermissionBadge[] {
    const tone = (kind: 'read' | 'write'): PermissionBadge['tone'] => (muted ? 'muted' : kind);
    const badges: PermissionBadge[] = [];
    const loadsRead = scopes.includes('loads:read');
    const loadsWrite = scopes.includes('loads:write');
    const docsRead = scopes.includes('documents:read');
    const docsWrite = scopes.includes('documents:write');
    const costsRead = scopes.includes('costs:read');
    const costsWrite = scopes.includes('costs:write');
    const settlementsRead = scopes.includes('settlements:read');
    const settlementsWrite = scopes.includes('settlements:write');
    const equipmentRead = scopes.includes('equipment:read');
    const equipmentWrite = scopes.includes('equipment:write');
    const iftaRead = scopes.includes('ifta:read');
    const telematicsWrite = scopes.includes('telematics:write');
    const reportsRead = scopes.includes('reports:read');
    const auditRead = scopes.includes('audit:read');
    if (loadsRead || loadsWrite) {
        badges.push({
            label: loadsRead && loadsWrite ? 'Loads: Read & Write' : loadsWrite ? 'Loads: Write' : 'Loads: Read',
            tone: tone(loadsWrite ? 'write' : 'read'),
        });
    }
    if (docsRead || docsWrite) {
        badges.push({
            label: docsRead && docsWrite ? 'Documents: Read & Write' : docsWrite ? 'Documents: Write' : 'Documents: Read',
            tone: tone(docsWrite ? 'write' : 'read'),
        });
    }
    if (costsRead || costsWrite) {
        badges.push({
            label: costsRead && costsWrite ? 'Cost Per Mile: Read & Write' : costsWrite ? 'Cost Per Mile: Write' : 'Cost Per Mile: Read',
            tone: tone(costsWrite ? 'write' : 'read'),
        });
    }
    if (settlementsRead || settlementsWrite) {
        badges.push({
            label: settlementsRead && settlementsWrite ? 'Settlements: Read & Write' : settlementsWrite ? 'Settlements: Write' : 'Settlements: Read',
            tone: tone(settlementsWrite ? 'write' : 'read'),
        });
    }
    if (equipmentRead || equipmentWrite) {
        badges.push({
            label: equipmentRead && equipmentWrite ? 'Equipment: Read & Write' : equipmentWrite ? 'Equipment: Write' : 'Equipment: Read',
            tone: tone(equipmentWrite ? 'write' : 'read'),
        });
    }
    if (iftaRead) {
        badges.push({ label: 'IFTA: Read', tone: tone('read') });
    }
    if (telematicsWrite) {
        badges.push({ label: 'Telematics: Write', tone: tone('write') });
    }
    if (reportsRead) {
        badges.push({ label: 'Reports: Read', tone: tone('read') });
    }
    if (auditRead) {
        badges.push({ label: 'Audit Log: Read', tone: tone('read') });
    }
    return badges;
}

export function keyStatus(record: Pick<ApiKeyRecord, 'revokedAt' | 'expiresAt'>, now: Date): ApiKeyStatus {
    if (record.revokedAt) {
        return 'revoked';
    }
    if (record.expiresAt && new Date(record.expiresAt).getTime() <= now.getTime()) {
        return 'expired';
    }
    return 'active';
}

export function formatLastUsed(value: string | null, now: Date): string {
    if (!value) {
        return 'Never';
    }
    const then = new Date(value).getTime();
    if (Number.isNaN(then)) {
        return 'Never';
    }
    const delta = Math.max(0, now.getTime() - then);
    const minutes = Math.round(delta / 60000);
    if (minutes < 1) {
        return 'Just now';
    }
    if (minutes < 60) {
        return minutes === 1 ? '1 min ago' : `${minutes} mins ago`;
    }
    const hours = Math.round(minutes / 60);
    if (hours < 24) {
        return hours === 1 ? '1 hour ago' : `${hours} hours ago`;
    }
    const days = Math.round(hours / 24);
    if (days < 7) {
        return days === 1 ? '1 day ago' : `${days} days ago`;
    }
    return formatDay(value);
}

export function formatExpiry(record: Pick<ApiKeyRecord, 'expiresAt' | 'revokedAt'>, now: Date): string {
    if (keyStatus(record, now) === 'revoked') {
        return '—';
    }
    if (!record.expiresAt) {
        return 'Never';
    }
    return formatDay(record.expiresAt);
}

export function formatDay(value: string): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        return '—';
    }
    return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(date);
}

export function formatCount(value: number): string {
    return new Intl.NumberFormat('en-US').format(value);
}

export function formatErrorRate(errors: number, total: number): string {
    if (total <= 0) {
        return '0%';
    }
    const percent = (errors / total) * 100;
    const rounded = percent >= 10 ? Math.round(percent) : Math.round(percent * 10) / 10;
    return `${rounded}%`;
}

export function formatRateLimit(value: number | null, enabled: boolean): string {
    if (!enabled || value == null) {
        return '—';
    }
    return `${formatCount(value)} req / min`;
}

export function formatKeyLimit(value: number | null, enabled: boolean): string {
    if (!enabled) {
        return '—';
    }
    if (value == null) {
        return 'Unlimited keys';
    }
    return value === 1 ? 'Up to 1 key' : `Up to ${formatCount(value)} keys`;
}

export function toPublicLoad(record: LoadRecord) {
    return {
        id: record.id,
        load_number: record.loadNumber,
        status: record.status,
        origin_city: record.originCity,
        origin_state: record.originState,
        destination_city: record.destinationCity,
        destination_state: record.destinationState,
        pickup_date: record.pickupDate,
        delivery_date: record.deliveryDate,
        broker_or_agent: record.brokerOrAgent,
        loaded_miles: record.loadedMiles,
        linehaul_cents: record.linehaulCents,
        fsc_cents: record.fscCents,
        accessorials_cents: record.accessorialsCents,
        bco_share_percent: record.bcoSharePercent,
        bco_gross_cents: record.bcoGrossCents,
        rpm: record.rpm,
        created_at: record.createdAt,
        updated_at: record.updatedAt,
    };
}

export function displayPrefix(record: Pick<ApiKeyRecord, 'keyPrefix'>): string {
    return `${record.keyPrefix}••••`;
}
