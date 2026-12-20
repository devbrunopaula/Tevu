/**
 * Workspace URL slug rules for onboarding (client-safe).
 */

export const RESERVED_WORKSPACE_SLUGS = new Set([
    'admin',
    'api',
    'app',
    'auth',
    'billing',
    'dev',
    'mail',
    'support',
    'tevu',
    'www',
]);

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function slugifyWorkspaceInput(value: string): string {
    return value
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 48);
}

export function isValidWorkspaceSlug(slug: string): boolean {
    if (!slug || slug.length < 2 || slug.length > 48) {
        return false;
    }
    if (!SLUG_PATTERN.test(slug)) {
        return false;
    }
    if (RESERVED_WORKSPACE_SLUGS.has(slug)) {
        return false;
    }
    return true;
}

export function isReservedWorkspaceSlug(slug: string): boolean {
    return RESERVED_WORKSPACE_SLUGS.has(slug);
}

export function workspaceSlugAvailabilityMessage(slug: string): string | null {
    if (!slug) {
        return 'Enter a workspace URL.';
    }
    if (slug.length < 2) {
        return 'Use at least 2 characters.';
    }
    if (RESERVED_WORKSPACE_SLUGS.has(slug)) {
        return 'That URL is reserved.';
    }
    if (!SLUG_PATTERN.test(slug)) {
        return 'Use lowercase letters, numbers, and single hyphens only.';
    }
    return null;
}