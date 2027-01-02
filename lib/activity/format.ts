export function staffShortName(fullName: string): string {
    const parts = fullName.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) {
        return 'Support';
    }
    if (parts.length === 1) {
        return parts[0];
    }
    return `${parts[0]} ${parts[parts.length - 1][0]?.toUpperCase() ?? ''}.`;
}

export function activityRoleLabel(actorType: string, actorRole: string): string {
    if (actorType === 'system') {
        return 'System';
    }
    if (actorType === 'api_key') {
        return 'API key';
    }
    if (actorRole === 'tenant_owner') {
        return 'Account Owner';
    }
    if (actorRole === 'dispatcher') {
        return 'Office admin';
    }
    if (actorRole === 'driver') {
        return 'Driver';
    }
    return actorRole;
}

export function tenantActorLabel(actorType: string, actorName: string, actorRole: string): string {
    if (actorType === 'staff') {
        return `Tevu Support · ${staffShortName(actorName)}`;
    }
    if (actorType === 'system') {
        return actorName || 'System';
    }
    if (actorType === 'api_key') {
        return actorName || 'API key';
    }
    return `${actorName} · ${activityRoleLabel(actorType, actorRole)}`;
}

export function activityActionLabel(action: string): string {
    const tail = action.split('.').pop() ?? action;
    if (tail === 'created' || tail.endsWith('created')) return 'Created';
    if (tail === 'updated' || tail.includes('update') || tail.includes('changed') || tail.includes('status')) return 'Updated';
    if (tail === 'viewed' || tail.includes('view')) return 'Viewed';
    if (tail.includes('deactivat')) return 'Deactivated';
    if (tail.includes('export')) return 'Exported';
    return tail.replace(/_/g, ' ').replace(/^\w/, (letter) => letter.toUpperCase());
}

export function activityDiffRows(before: unknown, after: unknown): Array<{ field: string; before: string; after: string }> {
    const left = before && typeof before === 'object' ? (before as Record<string, unknown>) : {};
    const right = after && typeof after === 'object' ? (after as Record<string, unknown>) : {};
    const keys = Array.from(new Set([...Object.keys(left), ...Object.keys(right)]));
    return keys.map((field) => ({
        field: field.replace(/_/g, ' ').replace(/^\w/, (letter) => letter.toUpperCase()),
        before: formatDiffValue(left[field]),
        after: formatDiffValue(right[field]),
    }));
}

function formatDiffValue(value: unknown): string {
    if (value == null || value === '') {
        return '—';
    }
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        return String(value);
    }
    return JSON.stringify(value);
}

export const DEFAULT_TENANT_TIMEZONE = 'America/New_York';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string | null | undefined): boolean {
    return Boolean(value && UUID_PATTERN.test(value.trim()));
}

export function resolveTimeZone(value: string | null | undefined, fallback = DEFAULT_TENANT_TIMEZONE): string {
    const zone = value?.trim();
    if (!zone) {
        return fallback;
    }
    try {
        new Intl.DateTimeFormat('en-US', { timeZone: zone }).format(new Date());
        return zone;
    } catch {
        return fallback;
    }
}

export function formatActivityTimestamp(value: string, timeZone?: string): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        return value;
    }
    return new Intl.DateTimeFormat('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        timeZone: timeZone ? resolveTimeZone(timeZone) : undefined,
        timeZoneName: 'short',
    }).format(date);
}

export function formatActivityTimestampUtc(value: string): string {
    return formatActivityTimestamp(value, 'UTC');
}

export function formatActivityDay(value: string, timeZone: string): { day: string; time: string } {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        return { day: value, time: '' };
    }
    const zone = resolveTimeZone(timeZone);
    return {
        day: new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: zone }).format(date),
        time: new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: zone, timeZoneName: 'short' }).format(date),
    };
}
