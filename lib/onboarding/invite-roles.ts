export const INVITE_UI_ROLES = ['admin', 'dispatch', 'accounting', 'driver'] as const;

export type InviteUiRole = (typeof INVITE_UI_ROLES)[number];

export function inviteUiRoleLabel(role: InviteUiRole): string {
    switch (role) {
        case 'admin':
            return 'Admin';
        case 'dispatch':
            return 'Dispatch';
        case 'accounting':
            return 'Accounting';
        case 'driver':
            return 'Driver';
        default: {
            const exhaustive: never = role;
            return exhaustive;
        }
    }
}

/** Maps invite-chip role to tenant_memberships.role stored in the database. */
export function inviteRoleToMembershipRole(role: InviteUiRole): 'tenant_owner' | 'dispatcher' | 'driver' {
    if (role === 'driver') {
        return 'driver';
    }
    if (role === 'admin') {
        return 'dispatcher';
    }
    return 'dispatcher';
}

export function inviteRoleChipClass(role: InviteUiRole): string {
    if (role === 'driver') {
        return 'border-warning/40 bg-warning/10 text-warning';
    }
    return 'border-primary/30 bg-primary/5 text-primary';
}