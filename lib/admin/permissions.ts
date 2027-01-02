/**
 * TypeScript mirror of public.platform_has_permission.
 * The database function is the source of truth for enforcement.
 * The UI uses this matrix to hide or disable actions.
 */

export const PLATFORM_STAFF_ROLES = ['owner', 'manager', 'support', 'billing', 'readonly'] as const;

export type PlatformStaffRole = (typeof PLATFORM_STAFF_ROLES)[number];

export const PLATFORM_PERMISSIONS = [
    'accounts.view',
    'accounts.create',
    'accounts.deactivate',
    'accounts.reactivate',
    'accounts.change_plan',
    'accounts.extend_trial',
    'accounts.edit',
    'accounts.notes',
    'accounts.view_as',
    'accounts.resend_invite',
    'accounts.anonymize',
    'billing.view',
    'billing.edit',
    'billing.refund',
    'audit.view',
    'activity.view',
    'errors.view',
    'errors.stack',
    'errors.resolve',
    'staff.view',
    'staff.manage',
    'settings.manage',
] as const;

export type PlatformPermission = (typeof PLATFORM_PERMISSIONS)[number];

const ROLE_PERMISSIONS: Record<PlatformStaffRole, readonly PlatformPermission[] | 'all'> = {
    owner: 'all',
    manager: [
        'accounts.view',
        'accounts.create',
        'accounts.deactivate',
        'accounts.reactivate',
        'accounts.change_plan',
        'accounts.extend_trial',
        'accounts.edit',
        'accounts.notes',
        'accounts.view_as',
        'accounts.resend_invite',
        'billing.view',
        'billing.edit',
        'audit.view',
        'activity.view',
        'errors.view',
        'errors.stack',
        'errors.resolve',
        'staff.view',
    ],
    support: ['accounts.view', 'accounts.notes', 'accounts.view_as', 'accounts.resend_invite', 'audit.view', 'activity.view', 'errors.view', 'staff.view', 'billing.view'],
    billing: ['accounts.view', 'accounts.change_plan', 'accounts.extend_trial', 'billing.view', 'billing.edit', 'billing.refund', 'audit.view', 'activity.view', 'errors.view', 'staff.view'],
    readonly: ['accounts.view', 'audit.view', 'activity.view', 'errors.view', 'staff.view', 'billing.view'],
};

export function isPlatformStaffRole(value: string | null | undefined): value is PlatformStaffRole {
    return Boolean(value && (PLATFORM_STAFF_ROLES as readonly string[]).includes(value));
}

export function platformHasPermission(role: PlatformStaffRole | null | undefined, permission: PlatformPermission): boolean {
    if (!role) {
        return false;
    }
    const granted = ROLE_PERMISSIONS[role];
    if (granted === 'all') {
        return true;
    }
    return granted.includes(permission);
}

export function staffRoleLabel(role: PlatformStaffRole): string {
    switch (role) {
        case 'owner':
            return 'Owner';
        case 'manager':
            return 'Manager';
        case 'support':
            return 'Support';
        case 'billing':
            return 'Billing';
        case 'readonly':
            return 'Read only';
        default: {
            const exhaustive: never = role;
            return exhaustive;
        }
    }
}

export const PERMISSION_MATRIX_ROWS: Array<{ permission: PlatformPermission; label: string }> = [
    { permission: 'accounts.view', label: 'View accounts' },
    { permission: 'accounts.create', label: 'Create account' },
    { permission: 'accounts.deactivate', label: 'Deactivate account' },
    { permission: 'accounts.reactivate', label: 'Reactivate account' },
    { permission: 'accounts.change_plan', label: 'Change plan' },
    { permission: 'accounts.extend_trial', label: 'Extend trial' },
    { permission: 'accounts.edit', label: 'Edit account details' },
    { permission: 'accounts.notes', label: 'Add notes' },
    { permission: 'accounts.view_as', label: 'Read-only view-as' },
    { permission: 'accounts.resend_invite', label: 'Resend owner invite' },
    { permission: 'billing.view', label: 'View billing' },
    { permission: 'billing.edit', label: 'Edit billing' },
    { permission: 'billing.refund', label: 'Refund or credit' },
    { permission: 'errors.view', label: 'View error log' },
    { permission: 'errors.stack', label: 'View error stacks' },
    { permission: 'errors.resolve', label: 'Resolve or ignore errors' },
    { permission: 'staff.manage', label: 'Manage staff' },
    { permission: 'settings.manage', label: 'Platform settings' },
    { permission: 'accounts.anonymize', label: 'Anonymize account' },
];
