import type { AppRole } from '@/lib/auth/access';
import { isOwnAuthority, type OperatingMode } from '@/lib/integrations/operating-mode';

export const INTEGRATION_CATEGORIES = ['eld_telematics', 'fuel_cards', 'accounting', 'load_boards'] as const;

export type IntegrationCategory = (typeof INTEGRATION_CATEGORIES)[number];

export type IntegrationAvailability = 'available' | 'coming_soon';

export type IntegrationDefinition = {
    slug: string;
    name: string;
    category: IntegrationCategory;
    categoryLabel: string;
    description: string;
    letter: string;
    badgeClass: string;
    availability: IntegrationAvailability;
    eldGated: boolean;
};

export const INTEGRATION_REGISTRY: readonly IntegrationDefinition[] = [
    {
        slug: 'motive',
        name: 'Motive',
        category: 'eld_telematics',
        categoryLabel: 'ELD & Telematics',
        description: 'Vehicles, GPS, IFTA mileage & fuel sync via OAuth 2.0',
        letter: 'M',
        badgeClass: 'bg-[#001c56]',
        availability: 'available',
        eldGated: true,
    },
    {
        slug: 'samsara',
        name: 'Samsara',
        category: 'eld_telematics',
        categoryLabel: 'ELD & Telematics',
        description: 'ELD, GPS tracking, and vehicle diagnostics for fleets',
        letter: 'S',
        badgeClass: 'bg-[#0b3b2e]',
        availability: 'coming_soon',
        eldGated: true,
    },
    {
        slug: 'quickbooks',
        name: 'QuickBooks Online',
        category: 'accounting',
        categoryLabel: 'Accounting',
        description: 'Sync invoices, expenses, and settlements to accounting',
        letter: 'Q',
        badgeClass: 'bg-[#2ca01c]',
        availability: 'coming_soon',
        eldGated: false,
    },
    {
        slug: 'comdata',
        name: 'Comdata',
        category: 'fuel_cards',
        categoryLabel: 'Fuel Cards',
        description: 'Import fuel card transactions, gallons, and receipts',
        letter: 'C',
        badgeClass: 'bg-[#e87722]',
        availability: 'coming_soon',
        eldGated: false,
    },
    {
        slug: 'efs-wex',
        name: 'EFS / WEX',
        category: 'fuel_cards',
        categoryLabel: 'Fuel Cards',
        description: 'Fuel purchases, discounts, and card transaction logs',
        letter: 'E',
        badgeClass: 'bg-[#c8102e]',
        availability: 'coming_soon',
        eldGated: false,
    },
    {
        slug: 'dat-one',
        name: 'DAT One',
        category: 'load_boards',
        categoryLabel: 'Load Boards',
        description: 'Load board search, lane rates, and posted freight',
        letter: 'D',
        badgeClass: 'bg-[#0a2540]',
        availability: 'coming_soon',
        eldGated: false,
    },
] as const;

export const MARKETPLACE_CATEGORY_TABS = [
    { id: 'all', label: 'All', mobileLabel: 'All' },
    { id: 'eld_telematics', label: 'ELD & Telematics', mobileLabel: 'ELD' },
    { id: 'fuel_cards', label: 'Fuel Cards', mobileLabel: 'Fuel Cards' },
    { id: 'accounting', label: 'Accounting', mobileLabel: 'Accounting' },
    { id: 'load_boards', label: 'Load Boards', mobileLabel: 'Load Boards' },
    { id: 'connected', label: 'Connected', mobileLabel: 'Connected' },
] as const;

export type MarketplaceTabId = (typeof MARKETPLACE_CATEGORY_TABS)[number]['id'];

export function canSeeMarketplace(role: AppRole | null | undefined): boolean {
    return role === 'tenant_owner' || role === 'dispatcher' || role === 'platform_super_admin';
}

export function canManageIntegrations(role: AppRole | null | undefined): boolean {
    return role === 'tenant_owner' || role === 'platform_super_admin';
}

export function canViewIntegrationStatus(role: AppRole | null | undefined): boolean {
    return canSeeMarketplace(role);
}

export function integrationBySlug(slug: string): IntegrationDefinition | undefined {
    return INTEGRATION_REGISTRY.find((item) => item.slug === slug);
}

export function visibleIntegrations(input: {
    role: AppRole | null | undefined;
    operatingMode: OperatingMode | null | undefined;
}): IntegrationDefinition[] {
    if (!canSeeMarketplace(input.role)) {
        return [];
    }
    return INTEGRATION_REGISTRY.filter((item) => {
        if (!item.eldGated) {
            return true;
        }
        return isOwnAuthority(input.operatingMode);
    });
}

export function canOpenIntegration(input: {
    slug: string;
    role: AppRole | null | undefined;
    operatingMode: OperatingMode | null | undefined;
}): boolean {
    const item = integrationBySlug(input.slug);
    if (!item) {
        return false;
    }
    return visibleIntegrations(input).some((entry) => entry.slug === item.slug);
}

export function filterMarketplaceCards(input: {
    items: readonly IntegrationDefinition[];
    query: string;
    tab: MarketplaceTabId;
    connectedSlugs: ReadonlySet<string>;
}): IntegrationDefinition[] {
    const needle = input.query.trim().toLowerCase();
    return input.items.filter((item) => {
        if (input.tab === 'connected' && !input.connectedSlugs.has(item.slug)) {
            return false;
        }
        if (input.tab !== 'all' && input.tab !== 'connected' && item.category !== input.tab) {
            return false;
        }
        if (!needle) {
            return true;
        }
        return `${item.name} ${item.categoryLabel} ${item.description}`.toLowerCase().includes(needle);
    });
}
