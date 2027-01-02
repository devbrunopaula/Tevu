export function formatMoney(cents: number): string {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format((cents || 0) / 100);
}

export function formatDate(value: string | null | undefined): string {
    if (!value) {
        return '—';
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        return '—';
    }
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatRelative(value: string | null | undefined): string {
    if (!value) {
        return 'Never';
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        return 'Never';
    }
    const delta = Date.now() - date.getTime();
    const minutes = Math.round(delta / 60000);
    if (minutes < 1) {
        return 'Just now';
    }
    if (minutes < 60) {
        return `${minutes} min ago`;
    }
    const hours = Math.round(minutes / 60);
    if (hours < 24) {
        return `${hours} hour${hours === 1 ? '' : 's'} ago`;
    }
    const days = Math.round(hours / 24);
    if (days === 1) {
        return 'Yesterday';
    }
    if (days < 14) {
        return `${days} days ago`;
    }
    return formatDate(value);
}

export function planLabel(plan: string | null | undefined): string {
    if (plan === 'fleet') {
        return 'Fleet';
    }
    if (plan === 'enterprise') {
        return 'Enterprise';
    }
    return 'Solo';
}

export function statusLabel(status: string | null | undefined): string {
    switch (status) {
        case 'trialing':
            return 'Trial';
        case 'active':
            return 'Active';
        case 'past_due':
            return 'Past due';
        case 'deactivated':
        case 'suspended':
            return 'Deactivated';
        case 'canceled':
            return 'Canceled';
        case 'pending':
            return 'Pending approval';
        default:
            return status || 'Unknown';
    }
}

export function sourceLabel(source: string | null | undefined): string {
    return source === 'admin_invite' ? 'Admin invite' : 'Self-serve';
}

export function csvEscape(value: unknown): string {
    const text = value == null ? '' : String(value);
    if (/[",\n]/.test(text)) {
        return `"${text.replace(/"/g, '""')}"`;
    }
    return text;
}

export function toCsv(headers: string[], rows: Array<Array<unknown>>): string {
    return [headers.map(csvEscape).join(','), ...rows.map((row) => row.map(csvEscape).join(','))].join('\n');
}
